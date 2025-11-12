import React, { useCallback, useRef, useEffect, useState } from 'react';
import { generateMidiPattern, convertAudioToMidi } from '../services/geminiService';
import { MidiNote } from '../types';
import PianoRoll from './PianoRoll';
import { createMidiFile } from '../utils/midiUtils';
import { bufferToWave } from '../utils/audioUtils';

const LoadingSpinner: React.FC = () => (
    <div className="w-5 h-5 border-2 border-bunker-500 border-t-fuchsia-400 rounded-full animate-spin"></div>
);

const PlayIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d="M8 5v14l11-7z" />
    </svg>
);

const StopIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d="M6 6h12v12H6z" />
    </svg>
);

const UploadIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg className="w-10 h-10 mb-4 text-fuchsia-400 group-hover:text-fuchsia-300 transition-colors" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 20 16" {...props}><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 13h3a3 3 0 0 0 0-6h-.025A5.56 5.56 0 0 0 16 6.5 5.5 5.5 0 0 0 5.207 5.021C5.137 5.017 5.071 5 5 5a4 4 0 0 0 0 8h2.167M10 15V6m0 0L8 8m2-2 2 2"/></svg>
);

interface MidiGeneratorProps {
  initialPrompt?: string;
}

const MidiGenerator: React.FC<MidiGeneratorProps> = ({ initialPrompt = '' }) => {
    const [mode, setMode] = useState<'text' | 'audio'>('text');
    const [prompt, setPrompt] = useState(initialPrompt || 'An emotional piano melody in C major, simple and slow');
    const [audioFile, setAudioFile] = useState<File | null>(null);

    const [patternType, setPatternType] = React.useState('melody');
    const [duration, setDuration] = React.useState(4);
    const [bpm, setBpm] = React.useState(120);
    const [notes, setNotes] = React.useState<MidiNote[]>([]);
    const [isLoading, setIsLoading] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [midiUrl, setMidiUrl] = React.useState<string | null>(null);
    const [wavUrl, setWavUrl] = React.useState<string | null>(null);
    const [isRenderingWav, setIsRenderingWav] = React.useState(false);
    const [generatedDuration, setGeneratedDuration] = React.useState(4);
    
    const [isPlaying, setIsPlaying] = React.useState(false);
    const audioContextRef = useRef<AudioContext | null>(null);
    const scheduledSourcesRef = useRef<AudioNode[]>([]);
    const playbackTimeoutRef = useRef<number | null>(null);
    
    useEffect(() => {
        if (initialPrompt) {
            setPrompt(initialPrompt);
            setMode('text');
        }
    }, [initialPrompt]);

    useEffect(() => {
        return () => { if (midiUrl) URL.revokeObjectURL(midiUrl); };
    }, [midiUrl]);

    useEffect(() => {
        return () => { if (wavUrl) URL.revokeObjectURL(wavUrl); };
    }, [wavUrl]);

    useEffect(() => {
        return () => {
            handleStop();
            if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
                audioContextRef.current.close();
            }
        };
    }, []);

    const handleFileChange = (selectedFile: File | null) => {
        setError(null);
        if (selectedFile) {
            setAudioFile(selectedFile);
        }
    };

    const handleStop = useCallback(() => {
        if (playbackTimeoutRef.current) {
            clearTimeout(playbackTimeoutRef.current);
            playbackTimeoutRef.current = null;
        }
        scheduledSourcesRef.current.forEach(source => {
            if (source instanceof OscillatorNode) {
                try {
                    source.stop();
                } catch (e) { /* Ignore if already stopped */ }
            }
            source.disconnect();
        });
        scheduledSourcesRef.current = [];
        setIsPlaying(false);
    }, []);

    const handlePlay = () => {
        if (!audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        const audioContext = audioContextRef.current;
        if (audioContext.state === 'suspended') {
            audioContext.resume();
        }

        if (notes.length === 0) return;

        handleStop();

        const now = audioContext.currentTime;
        const secondsPerBeat = 60.0 / bpm;
        const sources: AudioNode[] = [];
        let maxEndTime = 0;

        notes.forEach(note => {
            const osc = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            const startTime = now + note.start * secondsPerBeat;
            const endTime = startTime + note.duration * secondsPerBeat;
            if (endTime > maxEndTime) maxEndTime = endTime;

            const frequency = 440 * Math.pow(2, (note.pitch - 69) / 12);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(frequency, startTime);

            // Simple ADSR-like envelope
            const attackTime = 0.01;
            const peakGain = (note.velocity / 127) * 0.3; // Lower gain to prevent clipping
            gainNode.connect(audioContext.destination);
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(peakGain, startTime + attackTime);
            gainNode.gain.linearRampToValueAtTime(0, endTime);

            osc.connect(gainNode);
            osc.start(startTime);
            osc.stop(endTime);

            sources.push(osc, gainNode);
        });

        scheduledSourcesRef.current = sources;
        setIsPlaying(true);

        const totalDurationMs = (maxEndTime - now) * 1000;
        playbackTimeoutRef.current = window.setTimeout(() => {
            setIsPlaying(false);
            scheduledSourcesRef.current = [];
        }, totalDurationMs);
    };

    const renderWav = async (notesToRender: MidiNote[], tempo: number): Promise<Blob> => {
        const totalDuration = notesToRender.reduce((max, note) => Math.max(max, note.start + note.duration), 0);
        const secondsPerBeat = 60.0 / tempo;
        const totalDurationInSeconds = totalDuration * secondsPerBeat + 0.5; // Add a small buffer for release tails

        const offlineCtx = new OfflineAudioContext({
            numberOfChannels: 1,
            length: 44100 * totalDurationInSeconds,
            sampleRate: 44100,
        });
        
        notesToRender.forEach(note => {
            const osc = offlineCtx.createOscillator();
            const gainNode = offlineCtx.createGain();

            const startTime = note.start * secondsPerBeat;
            const endTime = startTime + note.duration * secondsPerBeat;
            
            const frequency = 440 * Math.pow(2, (note.pitch - 69) / 12);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(frequency, startTime);

            const attackTime = 0.01;
            const peakGain = (note.velocity / 127) * 0.3;
            gainNode.connect(offlineCtx.destination);
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(peakGain, startTime + attackTime);
            gainNode.gain.linearRampToValueAtTime(0, endTime);

            osc.connect(gainNode);
            osc.start(startTime);
            osc.stop(endTime);
        });

        const renderedBuffer = await offlineCtx.startRendering();
        return bufferToWave(renderedBuffer);
    };

    const handleGenerate = async () => {
        handleStop();
        setIsLoading(true);
        setError(null);
        setNotes([]);
        if (midiUrl) URL.revokeObjectURL(midiUrl);
        setMidiUrl(null);
        if (wavUrl) URL.revokeObjectURL(wavUrl);
        setWavUrl(null);
        setIsRenderingWav(false);

        try {
            let generatedNotes: MidiNote[];

            if (mode === 'text') {
                if (!prompt.trim()) {
                    setError('Please provide a prompt for the MIDI pattern.');
                    setIsLoading(false);
                    return;
                }
                generatedNotes = await generateMidiPattern(prompt, patternType, duration, bpm);
                setGeneratedDuration(duration);
            } else { // Audio mode
                if (!audioFile) {
                    setError('Please upload an audio file to convert.');
                    setIsLoading(false);
                    return;
                }
                generatedNotes = await convertAudioToMidi(audioFile);
                const maxEndTime = generatedNotes.reduce((max, note) => Math.max(max, note.start + note.duration), 0);
                const bars = Math.ceil(maxEndTime / 4); // Assume 4/4 time
                setGeneratedDuration(bars > 0 ? bars : 4);
            }
            
            setNotes(generatedNotes);

            if (generatedNotes.length > 0) {
                const midiBlob = createMidiFile(generatedNotes);
                setMidiUrl(URL.createObjectURL(midiBlob));

                setIsRenderingWav(true);
                renderWav(generatedNotes, bpm)
                    .then(wavBlob => {
                        setWavUrl(URL.createObjectURL(wavBlob));
                    })
                    .catch(err => {
                        console.error("Failed to render WAV file:", err);
                    })
                    .finally(() => {
                        setIsRenderingWav(false);
                    });
            }
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };
    
    return (
        <div className="p-6 md:p-8 space-y-6">
             <div>
                <h2 className="text-xl font-bold text-fuchsia-400 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)]">Midi Generator</h2>
                <p className="text-fuchsia-400 mt-1">
                    Transmute text or audio into a MIDI pattern.
                </p>
            </div>
            
            <div className="flex justify-center border-b border-bunker-800">
                <div className="flex space-x-1" role="tablist">
                    <button onClick={() => setMode('text')} className={`px-4 py-2 text-sm font-medium transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bunker-950 focus-visible:ring-fuchsia-400 ${ mode === 'text' ? 'border-b-2 border-fuchsia-400 text-fuchsia-400' : 'text-fuchsia-400/70 hover:text-fuchsia-400' }`} role="tab" aria-selected={mode === 'text'}>
                        From Text
                    </button>
                    <button onClick={() => setMode('audio')} className={`px-4 py-2 text-sm font-medium transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bunker-950 focus-visible:ring-fuchsia-400 ${ mode === 'audio' ? 'border-b-2 border-fuchsia-400 text-fuchsia-400' : 'text-fuchsia-400/70 hover:text-fuchsia-400' }`} role="tab" aria-selected={mode === 'audio'}>
                        From Audio
                    </button>
                </div>
            </div>

            {mode === 'text' && (
                <div className="space-y-4 animate-fade-in">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <label htmlFor="pattern-type" className="block text-sm font-medium text-fuchsia-400 mb-1">Pattern Type</label>
                            <select id="pattern-type" value={patternType} onChange={e => setPatternType(e.target.value)} disabled={isLoading} className="w-full p-2 bg-bunker-900 border border-bunker-700 rounded-md focus:ring-2 focus:ring-fuchsia-400 focus:outline-none text-fuchsia-300">
                                <option>melody</option>
                                <option>bassline</option>
                                <option>chords</option>
                                <option>drums</option>
                                <option>harmony</option>
                            </select>
                        </div>
                        <div>
                            <label htmlFor="duration-select" className="block text-sm font-medium text-fuchsia-400 mb-1">Duration (Bars)</label>
                            <select id="duration-select" value={duration} onChange={e => setDuration(Number(e.target.value))} disabled={isLoading} className="w-full p-2 bg-bunker-900 border border-bunker-700 rounded-md focus:ring-2 focus:ring-fuchsia-400 focus:outline-none text-fuchsia-300">
                                <option value="4">4</option>
                                <option value="8">8</option>
                                <option value="16">16</option>
                            </select>
                        </div>
                        <div>
                            <label htmlFor="bpm-input" className="block text-sm font-medium text-fuchsia-400 mb-1">Tempo (BPM)</label>
                            <input id="bpm-input" type="number" value={bpm} onChange={e => setBpm(Math.max(30, Math.min(300, Number(e.target.value))))} disabled={isLoading} className="w-full p-2 bg-bunker-900 border border-bunker-700 rounded-md focus:ring-2 focus:ring-fuchsia-400 focus:outline-none text-fuchsia-300"/>
                        </div>
                    </div>
                    <div>
                        <label htmlFor="prompt-textarea" className="block text-sm font-medium text-fuchsia-400 mb-1">Prompt</label>
                        <textarea id="prompt-textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g., A funky house bassline in E minor with slides" className="w-full p-3 bg-bunker-900 border border-bunker-700 rounded-md focus:ring-2 focus:ring-fuchsia-400 focus:outline-none resize-none h-24 text-fuchsia-300 placeholder:text-fuchsia-900" disabled={isLoading}/>
                    </div>
                </div>
            )}
            
            {mode === 'audio' && (
                <div className="space-y-4 animate-fade-in">
                    {!audioFile ? (
                        <div className="w-full group">
                            <label htmlFor="midi-audio-upload" className="flex flex-col items-center justify-center w-full h-48 border-2 border-bunker-700 border-dashed rounded-lg cursor-pointer bg-bunker-900/50 hover:bg-bunker-800/50 hover:border-fuchsia-400 transition-colors">
                                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                    <UploadIcon />
                                    <p className="mb-2 text-sm text-fuchsia-300"><span className="font-semibold">Click to upload</span> or drag and drop</p>
                                    <p className="text-xs text-fuchsia-400/80">MP3, WAV, OGG, FLAC...</p>
                                </div>
                                <input id="midi-audio-upload" type="file" className="hidden" accept="audio/*" onChange={(e) => handleFileChange(e.target.files ? e.target.files[0] : null)} />
                            </label>
                        </div>
                    ) : (
                        <div className="w-full bg-bunker-900/50 rounded-lg p-4 border border-bunker-700">
                             <div className="flex justify-between items-center">
                                <h3 className="font-semibold text-fuchsia-300">
                                    Selected File: <span className="text-fuchsia-400 font-mono break-all">{audioFile.name}</span>
                                </h3>
                                <button onClick={() => setAudioFile(null)} className="text-sm text-fuchsia-400 hover:text-fuchsia-300">Change File</button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {error && <div className="text-red-400 bg-red-900/30 p-3 rounded-md">{error}</div>}

            <div className="flex justify-center">
                <button onClick={handleGenerate} disabled={isLoading || (mode === 'audio' && !audioFile)} className="px-8 py-3 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-600 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2">
                    {isLoading ? <LoadingSpinner /> : 'Generate'}
                </button>
            </div>
            
            <div className="pt-4 space-y-4">
                 <h3 className="text-lg font-semibold text-fuchsia-400">Result</h3>
                <PianoRoll notes={notes} durationInBars={generatedDuration} />
                <div className="flex flex-wrap justify-center items-center gap-4 mt-2">
                    {notes.length > 0 && (
                        <button onClick={isPlaying ? handleStop : handlePlay} className="flex items-center gap-2 px-4 py-2 bg-bunker-800 text-fuchsia-300 rounded-md hover:bg-bunker-700 transition-colors">
                            {isPlaying ? <StopIcon className="w-5 h-5" /> : <PlayIcon className="w-5 h-5" />}
                            <span>{isPlaying ? 'Stop' : 'Play'}</span>
                        </button>
                    )}
                    {midiUrl && (
                        <a href={midiUrl} download={`audiomancer-pattern-${Date.now()}.mid`} className="inline-block px-4 py-2 bg-bunker-800 text-fuchsia-300 rounded-md hover:bg-bunker-700 transition-colors">
                            Download .mid
                        </a>
                    )}
                    {isRenderingWav && (
                         <div className="inline-flex items-center px-4 py-2 bg-bunker-700 text-fuchsia-400 rounded-md cursor-wait">
                            <LoadingSpinner />
                            <span className="ml-2">Rendering .wav...</span>
                        </div>
                    )}
                    {wavUrl && !isRenderingWav && (
                         <a href={wavUrl} download={`audiomancer-pattern-${Date.now()}.wav`} className="inline-block px-4 py-2 bg-bunker-800 text-fuchsia-300 rounded-md hover:bg-bunker-700 transition-colors">
                            Download .wav
                        </a>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MidiGenerator;