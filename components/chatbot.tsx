import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage, GroundingSource } from '../types';
import { sendMessage, startChat, generateSpeech } from '../services/geminiService';
import { decode, decodeAudioData } from '../utils/audioUtils';
import { GenerateContentResponse } from '@google/genai';

// --- THEMATIC UI COMPONENTS ---

const WizardAvatar: React.FC = () => (
    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-fuchsia-600 to-cyan-500 flex-shrink-0 shadow-lg shadow-fuchsia-500/30 flex items-center justify-center ring-2 ring-fuchsia-400/50">
        <div className="w-3 h-3 rounded-full bg-white animate-pulse"></div>
    </div>
);

const UserAvatar: React.FC = () => (
    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-bunker-700 to-bunker-800 flex-shrink-0 ring-1 ring-bunker-600 flex items-center justify-center">
        <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-fuchsia-400" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" /></svg>
    </div>
);

const ArcaneLoader: React.FC = () => (
    <div className="p-4 rounded-lg bg-bunker-800/50 flex items-center justify-center space-x-3">
        <div className="w-6 h-6 animate-spin">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-fuchsia-400">
                <path d="M12 2L8 8L2 12L8 16L12 22L16 16L22 12L16 8L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M12 2L8 8L2 12L8 16L12 22L16 16L22 12L16 8L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-50" />
            </svg>
        </div>
        <span className="text-fuchsia-400 text-sm">The Wizard is thinking...</span>
    </div>
);

const SpeakerWaveIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
    </svg>
);

const LinkIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
    </svg>
);

const SendIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
    </svg>
);


// --- MAIN CHATBOT COMPONENT ---

const Chatbot: React.FC = () => {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
    const [useSearch, setUseSearch] = useState(false);
    const [autoSpeak, setAutoSpeak] = useState(true);

    const audioContextRef = useRef<AudioContext | null>(null);
    const messagesEndRef = useRef<HTMLDivElement | null>(null);
    const isInitialMount = useRef(true);

    useEffect(() => {
        // This effect handles the initialization and re-initialization of the chat service.
        // It runs on the initial mount and whenever the `useSearch` dependency changes.
        startChat(useSearch);

        if (isInitialMount.current) {
            // On the very first render, set the initial welcome message and do nothing else.
            isInitialMount.current = false;
            setMessages([
                { id: 'initial', role: 'model', parts: [{ text: `Hello! I am the Audiomancer's Wizard. How can I assist you in your musical quest today?` }] }
            ]);
        } else {
            // On subsequent renders (i.e., when `useSearch` is toggled by the user),
            // add a status update to the chat to inform the user of the change.
            const statusMessage: ChatMessage = {
                id: `status-${Date.now()}`,
                role: 'model',
                parts: [{ text: `My connection to the wider world has been ${useSearch ? 'opened' : 'closed'}. Web search is now ${useSearch ? 'enabled' : 'disabled'}.` }]
            };
            setMessages(prev => [...prev, statusMessage]);
        }

        // Initialize AudioContext if it doesn't exist. This is for Text-to-Speech.
        if (!audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        }
    }, [useSearch]);


    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        const userMessage: ChatMessage = { id: Date.now().toString(), role: 'user', parts: [{ text: input }] };
        setMessages(prev => [...prev, userMessage]);
        setInput('');
        setIsLoading(true);
        setError(null);

        const modelResponseId = (Date.now() + 1).toString();
        const newModelMessage: ChatMessage = { id: modelResponseId, role: 'model', parts: [{ text: '' }] };
        setMessages(prev => [...prev, newModelMessage]);

        try {
            let fullResponseText = '';
            let finalChunk: GenerateContentResponse | null = null;
            const stream = await sendMessage(input);

            for await (const chunk of stream) {
                fullResponseText += chunk.text;
                finalChunk = chunk; // Keep overwriting, the last one will have the final data
                setMessages(prev => prev.map(msg =>
                    msg.id === modelResponseId ? { ...msg, parts: [{ text: fullResponseText }] } : msg
                ));
            }

            if (finalChunk) {
                const groundingMetadata = finalChunk.candidates?.[0]?.groundingMetadata;
                if (groundingMetadata?.groundingChunks?.length) {
                    const sources: GroundingSource[] = groundingMetadata.groundingChunks
                        .map(chunk => chunk.web)
                        .filter((web): web is { uri: string, title: string } => !!web && !!web.uri && !!web.title)
                        .map(({ uri, title }) => ({ uri, title }));

                    if (sources.length > 0) {
                        setMessages(prev => prev.map(msg =>
                            msg.id === modelResponseId ? { ...msg, sources } : msg
                        ));
                    }
                }
            }

            if (autoSpeak && fullResponseText) {
                await handleSpeak({
                    id: modelResponseId,
                    role: 'model',
                    parts: [{ text: fullResponseText }],
                });
            }

        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'An unknown error occurred.');
            setMessages(prev => prev.filter(msg => msg.id !== modelResponseId));
        } finally {
            setIsLoading(false);
        }
    };

    const handleSpeak = async (message: ChatMessage) => {
        if (!audioContextRef.current || speakingMessageId) return;
        const textToSpeak = message.parts[0].text;
        if (!textToSpeak) return;

        setSpeakingMessageId(message.id);
        try {
            if (audioContextRef.current.state === 'suspended') {
                await audioContextRef.current.resume();
            }
            const audioData = await generateSpeech(textToSpeak);
            const decodedBytes = decode(audioData);
            const audioBuffer = await decodeAudioData(decodedBytes, audioContextRef.current, 24000, 1);

            const source = audioContextRef.current.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(audioContextRef.current.destination);
            source.start();
            source.onended = () => {
                setSpeakingMessageId(null);
            };
        } catch (e) {
            console.error('TTS Error:', e);
            setError("Sorry, I couldn't generate audio for that message.");
            setSpeakingMessageId(null);
        }
    };

    return (
        <div className="p-4 md:p-6 h-full flex flex-col">
            <h3 className="text-xl font-bold text-fuchsia-400 mb-4 text-center flex-shrink-0 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)]">
                Wizard
            </h3>
            <div className="flex-1 overflow-y-auto pr-2 space-y-6 rounded-lg bg-bunker-950/40 p-4 border border-bunker-800 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(217,70,239,0.15),rgba(255,255,255,0))]">
                {messages.map((msg) => (
                    <div key={msg.id} className={`flex items-start gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                        {msg.role === 'model' ? <WizardAvatar /> : <UserAvatar />}
                        <div className={`flex flex-col w-full max-w-md ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            <div className={`p-3 rounded-lg shadow-md ${msg.role === 'user' ? 'bg-cyan-900/50 text-fuchsia-300 rounded-br-none' : 'bg-bunker-900/60 text-fuchsia-300 rounded-bl-none ring-1 ring-fuchsia-500/30'} whitespace-pre-wrap`}>
                                {msg.parts[0].text}
                                {msg.role === 'model' && msg.parts[0].text && (
                                    <button onClick={() => handleSpeak(msg)} disabled={!!speakingMessageId} className="ml-2 inline-block text-fuchsia-400/70 hover:text-cyan-400 disabled:text-fuchsia-700 disabled:cursor-wait transition-colors">
                                        <SpeakerWaveIcon className={`w-4 h-4 ${speakingMessageId === msg.id ? 'animate-pulse text-cyan-400' : ''}`} />
                                    </button>
                                )}
                            </div>
                            {msg.sources && msg.sources.length > 0 && (
                                <div className="mt-2">
                                    <h4 className="text-xs font-bold text-fuchsia-400/80 mb-1">Sources:</h4>
                                    <div className="flex flex-wrap gap-2">
                                        {msg.sources.map((source, index) => (
                                            <a
                                                href={source.uri}
                                                key={index}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-1.5 text-xs bg-bunker-800 text-fuchsia-400 hover:bg-bunker-700/80 hover:text-fuchsia-300 rounded-full px-3 py-1 transition-colors"
                                            >
                                                <LinkIcon className="w-3 h-3" />
                                                <span>{source.title || new URL(source.uri).hostname}</span>
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
                {isLoading && messages[messages.length - 1].role === 'model' && (
                    <div className="flex justify-start gap-3">
                        <WizardAvatar />
                        <ArcaneLoader />
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            {error && <div className="text-red-400 p-2 text-sm text-center">{error}</div>}

            <div className="mt-auto pt-4 border-t border-bunker-800 flex-shrink-0">
                <div className="flex items-center justify-center gap-6 mb-4">
                    <label htmlFor="search-toggle" className="flex items-center cursor-pointer group">
                        <span className="mr-3 text-sm font-medium text-fuchsia-400 group-hover:text-fuchsia-300 transition-colors">Search the Web</span>
                        <div className="relative">
                            <input type="checkbox" id="search-toggle" className="sr-only" checked={useSearch} onChange={() => setUseSearch(!useSearch)} disabled={isLoading} />
                            <div className={`block w-10 h-6 rounded-full transition ${useSearch ? 'bg-cyan-500' : 'bg-bunker-700'}`}></div>
                            <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition ${useSearch ? 'transform translate-x-full' : ''}`}></div>
                        </div>
                    </label>
                    <label htmlFor="autospeak-toggle" className="flex items-center cursor-pointer group">
                        <span className="mr-3 text-sm font-medium text-fuchsia-400 group-hover:text-fuchsia-300 transition-colors">Auto-Speak</span>
                        <div className="relative">
                            <input type="checkbox" id="autospeak-toggle" className="sr-only" checked={autoSpeak} onChange={() => setAutoSpeak(!autoSpeak)} disabled={isLoading || !!speakingMessageId} />
                            <div className={`block w-10 h-6 rounded-full transition ${autoSpeak ? 'bg-cyan-500' : 'bg-bunker-700'}`}></div>
                            <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition ${autoSpeak ? 'transform translate-x-full' : ''}`}></div>
                        </div>
                    </label>
                </div>
                <div className="flex gap-2 items-center bg-bunker-900/50 rounded-lg p-2 ring-1 ring-bunker-800 shadow-inner">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                        placeholder="Ask the wizard a question..."
                        className="flex-grow p-2 bg-transparent focus:outline-none transition text-fuchsia-300 placeholder:text-fuchsia-800"
                        disabled={isLoading}
                    />
                    <button
                        onClick={handleSend}
                        disabled={isLoading || !input.trim()}
                        className="p-2 bg-fuchsia-500 text-white rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-700 disabled:text-fuchsia-400/50 disabled:cursor-not-allowed transition-all transform hover:scale-110 shadow-lg shadow-fuchsia-500/30 hover:shadow-fuchsia-400/40"
                    >
                        <SendIcon className="w-5 h-5" />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default Chatbot;