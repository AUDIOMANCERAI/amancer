 import React, { useState, useRef, useCallback, useEffect } from 'react';
import { analyzeAudioStyle } from '../services/geminiService';
import { bufferToWave, convertAudioToBuffer, extractAudioFromVideo, bufferToMp3 } from '../utils/audioUtils';

const LoadingSpinner: React.FC = () => (
    <div className="w-5 h-5 border-2 border-bunker-500 border-t-fuchsia-400 rounded-full animate-spin"></div>
);

const UploadIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg className="w-10 h-10 mb-4 text-fuchsia-400 group-hover:text-fuchsia-300 transition-colors" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 20 16" {...props}><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 13h3a3 3 0 0 0 0-6h-.025A5.56 5.56 0 0 0 16 6.5 5.5 5.5 0 0 0 5.207 5.021C5.137 5.017 5.071 5 5 5a4 4 0 0 0 0 8h2.167M10 15V6m0 0L8 8m2-2 2 2"/></svg>
);

const MicIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zM17.3 11c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.49 6-3.31 6-6.72h-1.7z" />
    </svg>
);


const FileWizard: React.FC = () => {
    const [file, setFile] = useState<File | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [analysisResult, setAnalysisResult] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [isRecording, setIsRecording] = useState(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);

    const [isConverting, setIsConverting] = useState(false);
    const [conversionError, setConversionError] = useState<string | null>(null);
    const [convertedFileUrl, setConvertedFileUrl] = useState<string | null>(null);
    const [convertedFileName, setConvertedFileName] = useState<string | null>(null);
    const [outputFormat, setOutputFormat] = useState<'wav' | 'mp3'>('wav');

    useEffect(() => {
      // Clean up the object URL when the component unmounts or when a new one is created
      return () => {
        if (convertedFileUrl) {
          URL.revokeObjectURL(convertedFileUrl);
        }
      };
    }, [convertedFileUrl]);

    const handleReset = (fullReset = false) => {
        if (fullReset) setFile(null);
        setError(null);
        setAnalysisResult(null);
        setConversionError(null);
        if (convertedFileUrl) URL.revokeObjectURL(convertedFileUrl);
        setConvertedFileUrl(null);
        setConvertedFileName(null);
    };

    const handleFileChange = (selectedFile: File | null) => {
        handleReset(true);
        if (selectedFile) {
            setFile(selectedFile);
        }
    };
    
    const startRecording = async () => {
        handleReset(true);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorderRef.current = new MediaRecorder(stream);
            audioChunksRef.current = [];
            
            mediaRecorderRef.current.ondataavailable = event => {
                audioChunksRef.current.push(event.data);
            };
            
            mediaRecorderRef.current.onstop = () => {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
                const audioFile = new File([audioBlob], `recording-${Date.now()}.wav`, { type: 'audio/wav' });
                setFile(audioFile);
                stream.getTracks().forEach(track => track.stop());
            };
            
            mediaRecorderRef.current.start();
            setIsRecording(true);
        } catch (err) {
            console.error("Error accessing microphone:", err);
            setError("Could not access the microphone. Please check your browser permissions.");
        }
    };

    const stopRecording = useCallback(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
        }
    }, []);
    
    const handleRecordClick = () => {
        isRecording ? stopRecording() : startRecording();
    };

    const handleAnalyze = async () => {
        if (!file) return;
        handleReset();
        setIsAnalyzing(true);
        try {
            const result = await analyzeAudioStyle(file);
            setAnalysisResult(result);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'An unknown error occurred during analysis.');
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handleConvert = async () => {
        if (!file) return;
        handleReset();
        setIsConverting(true);

        try {
            let audioBuffer: AudioBuffer;
            if (file.type.startsWith('audio/')) {
                audioBuffer = await convertAudioToBuffer(file);
            } else if (file.type.startsWith('video/')) {
                audioBuffer = await extractAudioFromVideo(file);
            } else {
                throw new Error(`Unsupported file type for conversion: ${file.type}`);
            }
            
            let convertedBlob: Blob;
            let fileExtension: string;

            if (outputFormat === 'mp3') {
                convertedBlob = bufferToMp3(audioBuffer);
                fileExtension = 'mp3';
            } else { // default to wav
                convertedBlob = bufferToWave(audioBuffer);
                fileExtension = 'wav';
            }

            const url = URL.createObjectURL(convertedBlob);
            setConvertedFileUrl(url);

            const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
            setConvertedFileName(`${baseName}.${fileExtension}`);

        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : 'An unknown error occurred during conversion.';
            setConversionError(message);
            console.error(e);
        } finally {
            setIsConverting(false);
        }
    };


    return (
        <div className="p-6 md:p-8 space-y-8">
            <div>
                <h2 className="text-xl font-bold text-fuchsia-400 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)]">File Wizard</h2>
                <p className="text-fuchsia-400 mt-1">
                    Analyze, convert, or extract audio from files.
                </p>
            </div>
            
            {!file && (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-center animate-fade-in">
                    <div className="md:col-span-3 w-full group">
                        <label htmlFor="audio-upload" className="flex flex-col items-center justify-center w-full h-48 border-2 border-bunker-700 border-dashed rounded-lg cursor-pointer bg-bunker-900/50 hover:bg-bunker-800/50 hover:border-fuchsia-400 transition-colors">
                            <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                <UploadIcon />
                                <p className="mb-2 text-sm text-fuchsia-300"><span className="font-semibold">Click to upload</span> or drag and drop</p>
                                <p className="text-xs text-fuchsia-400/80">MP4, MP3, WAV, OGG, FLAC...</p>
                            </div>
                            <input id="audio-upload" type="file" className="hidden" accept="audio/*,video/*" onChange={(e) => handleFileChange(e.target.files ? e.target.files[0] : null)} />
                        </label>
                    </div> 
                    <div className="text-center text-fuchsia-400 font-bold">OR</div>
                    <div className="md:col-span-1 flex flex-col items-center justify-center">
                        <button onClick={handleRecordClick} className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 ${isRecording ? 'bg-red-500/50 shadow-red-500/30' : 'bg-fuchsia-500/30 hover:bg-fuchsia-500/50 shadow-fuchsia-500/30'}`}>
                            <MicIcon className={`w-10 h-10 transition-colors ${isRecording ? 'text-red-300 animate-pulse' : 'text-fuchsia-300'}`} />
                        </button>
                        <span className="mt-3 text-sm font-semibold text-fuchsia-400">{isRecording ? 'Recording...' : 'Record Audio'}</span>
                    </div>
                </div>
            )}

            {file && (
                <div className="w-full bg-bunker-900/50 rounded-lg p-6 border border-bunker-700 animate-fade-in">
                    <div className="flex justify-between items-start">
                        <h3 className="font-semibold text-lg text-fuchsia-300 mb-4">
                            Selected File: <span className="text-fuchsia-400 font-mono break-all">{file.name}</span>
                        </h3>
                        <button onClick={() => handleReset(true)} className="text-sm text-fuchsia-400 hover:text-fuchsia-300">Change File</button>
                    </div>

                    <div className="space-y-4">
                        <div className="p-4 rounded-lg bg-bunker-950/40 flex flex-col md:flex-row items-center justify-between gap-4">
                            <p className="text-fuchsia-400 text-center md:text-left">Generate a musical prompt from this file's style.</p>
                            <button onClick={handleAnalyze} disabled={isAnalyzing || isConverting || isRecording} className="px-6 py-2 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-600 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 flex-shrink-0">
                                {isAnalyzing ? <><LoadingSpinner/>Analyzing...</> : 'Analyze Style'}
                            </button>
                        </div>
                        
                        <div className="p-4 rounded-lg bg-bunker-950/40 flex flex-col md:flex-row items-center justify-between gap-4">
                            <div className="text-center md:text-left">
                                <p className="text-fuchsia-400">
                                    {file.type.startsWith('video/') ? 'Extract audio and convert.' : 'Convert audio file.'}
                                </p>
                                <div className="mt-2 flex justify-center md:justify-start gap-2 items-center">
                                    <span className="text-sm self-center text-fuchsia-400 mr-2">To:</span>
                                    <button onClick={() => setOutputFormat('wav')} disabled={isConverting || isAnalyzing} className={`px-3 py-1 text-xs font-semibold rounded-md transition disabled:cursor-not-allowed ${outputFormat === 'wav' ? 'bg-fuchsia-500 text-white ring-1 ring-fuchsia-300' : 'bg-bunker-800 text-fuchsia-300 hover:bg-bunker-700'}`}>
                                        WAV
                                    </button>
                                    <button onClick={() => setOutputFormat('mp3')} disabled={isConverting || isAnalyzing} className={`px-3 py-1 text-xs font-semibold rounded-md transition disabled:cursor-not-allowed ${outputFormat === 'mp3' ? 'bg-fuchsia-500 text-white ring-1 ring-fuchsia-300' : 'bg-bunker-800 text-fuchsia-300 hover:bg-bunker-700'}`}>
                                        MP3
                                    </button>
                                </div>
                            </div>
                            <button onClick={handleConvert} disabled={isConverting || isAnalyzing || isRecording} className="px-6 py-2 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-600 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 flex-shrink-0 w-44">
                                {isConverting ? <><LoadingSpinner/>Converting...</> : `Convert to .${outputFormat.toUpperCase()}`}
                            </button>
                        </div>
                    </div>
                </div>
            )}


            <div className="animate-fade-in space-y-4">
                {error && <div className="text-red-400 bg-red-900/30 p-3 rounded-md text-center">{error}</div>}
                {conversionError && <div className="text-red-400 bg-red-900/30 p-3 rounded-md text-center">{conversionError}</div>}
                
                {analysisResult && (
                    <div>
                        <h3 className="text-lg font-semibold text-fuchsia-400">Analysis Result</h3>
                        <div className="mt-2 bg-bunker-950 p-4 rounded-md ring-1 ring-bunker-800">
                            <p className="text-fuchsia-400 font-mono text-center">{analysisResult}</p>
                        </div>
                    </div>
                )}

                {convertedFileUrl && (
                    <div>
                        <h3 className="text-lg font-semibold text-fuchsia-400">Conversion Complete</h3>
                        <div className="mt-2 bg-bunker-950 p-4 rounded-md ring-1 ring-bunker-800 text-center">
                            <a 
                                href={convertedFileUrl} 
                                download={convertedFileName ?? 'download.wav'} 
                                className="inline-block px-6 py-2 bg-bunker-800 text-fuchsia-300 rounded-md hover:bg-bunker-700 transition-colors font-semibold"
                            >
                                Download {convertedFileName}
                            </a>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default FileWizard;