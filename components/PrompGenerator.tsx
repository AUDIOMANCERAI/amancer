import React, { useState } from 'react';
import { genres } from '../data/genres';
import { moods } from '../data/moods';
import { instruments } from '../data/instruments';
import { synths } from '../data/synths';
import { enhancePrompt } from '../services/geminiService';

type Step = 'genre' | 'subgenre' | 'mood' | 'instrument' | 'synth' | 'result';

interface PromptGeneratorProps {
  onPromptGenerated: (prompt: string) => void;
}

const LoadingSpinner: React.FC = () => (
    <div className="w-5 h-5 border-2 border-bunker-500 border-t-fuchsia-400 rounded-full animate-spin"></div>
);

const ChevronRightIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" {...props}>
    <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
  </svg>
);

const SparkleIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path fillRule="evenodd" d="M9 4.5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5a.75.75 0 01.75-.75zm6.75 3.75a.75.75 0 000-1.5h-3.5a.75.75 0 000 1.5h3.5zm-3.75 9a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5a.75.75 0 01.75-.75zM15 12.75a.75.75 0 000-1.5h-3.5a.75.75 0 000 1.5h3.5zM12 1.5a.75.75 0 01.75.75v.01a.75.75 0 01-1.5 0V2.25A.75.75 0 0112 1.5zM5.636 5.636a.75.75 0 011.06 0l.01.01a.75.75 0 01-1.06 1.06l-.01-.01a.75.75 0 010-1.06zm12.728 0a.75.75 0 010 1.06l-.01.01a.75.75 0 11-1.06-1.06l.01-.01a.75.75 0 011.06 0zM1.5 12a.75.75 0 01.75-.75h.01a.75.75 0 010 1.5H2.25A.75.75 0 011.5 12zm20.25 0a.75.75 0 01.75-.75h.01a.75.75 0 010 1.5H22.5a.75.75 0 01-.75-.75zM5.636 18.364a.75.75 0 010-1.06l.01-.01a.75.75 0 011.06 1.06l-.01.01a.75.75 0 01-1.06 0zm12.728 0a.75.75 0 01-1.06 0l-.01.01a.75.75 0 11-1.06-1.06l.01-.01a.75.75 0 011.06 1.06zM12 21.75a.75.75 0 01-.75.75v.01a.75.75 0 011.5 0V22.5a.75.75 0 01-.75-.75z" clipRule="evenodd" />
    </svg>
);


const PromptGenerator: React.FC<PromptGeneratorProps> = ({ onPromptGenerated }) => {
  const [step, setStep] = useState<Step>('genre');
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [selectedSubgenre, setSelectedSubgenre] = useState<string | null>(null);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [selectedInstruments, setSelectedInstruments] = useState<string[]>([]);
  const [selectedSynths, setSelectedSynths] = useState<string[]>([]);

  const [enhancedPrompt, setEnhancedPrompt] = useState<string>('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhancementError, setEnhancementError] = useState<string | null>(null);

  const handleStartOver = () => {
    setStep('genre');
    setSelectedGenre(null);
    setSelectedSubgenre(null);
    setSelectedMoods([]);
    setSelectedInstruments([]);
    setSelectedSynths([]);
    setEnhancedPrompt('');
    setEnhancementError(null);
  };

  const handleSelectGenre = (genre: string) => {
    setSelectedGenre(genre);
    setStep('subgenre');
  };

  const handleSelectSubgenre = (subgenre: string) => {
    setSelectedSubgenre(subgenre);
    setStep('mood');
  };
  
  const handleSelectMood = (mood: string) => {
    setSelectedMoods(prev => {
      if (prev.includes(mood)) return prev.filter(m => m !== mood);
      if (prev.length < 3) return [...prev, mood];
      return prev;
    });
  };
  
  const handleSelectInstrument = (instrument: string) => {
    setSelectedInstruments(prev => {
        if (prev.includes(instrument)) return prev.filter(i => i !== instrument);
        if (prev.length < 3) return [...prev, instrument];
        return prev;
    });
  };

  const handleSelectSynth = (synth: string) => {
    setSelectedSynths(prev => {
        if (prev.includes(synth)) return prev.filter(s => s !== synth);
        if (prev.length < 2) return [...prev, synth];
        return prev;
    });
  };
  
  const renderFinalPrompt = () => {
    let parts = [];
    if (selectedMoods.length > 0) parts.push(selectedMoods.join(', '));
    if (selectedSubgenre) parts.push(selectedSubgenre);

    let prompt = `A ${parts.join(' ')} track`;
    
    const instrumentsAndSynths = [...selectedInstruments, ...selectedSynths];
    if (instrumentsAndSynths.length > 0) {
      prompt += ` featuring ${instrumentsAndSynths.join(', ')}`;
    }
    prompt += '.';
    return prompt;
  };

  const generateAndEnhancePrompt = async () => {
      setIsEnhancing(true);
      setEnhancementError(null);
      setStep('result');
      try {
          const simplePrompt = renderFinalPrompt();
          const result = await enhancePrompt(simplePrompt);
          setEnhancedPrompt(result);
      } catch (e: unknown) {
          setEnhancementError(e instanceof Error ? e.message : 'An unknown error occurred.');
      } finally {
          setIsEnhancing(false);
      }
  };


  const handleNext = () => {
    switch (step) {
      case 'mood':
        if (selectedMoods.length > 0) setStep('instrument');
        break;
      case 'instrument':
        setStep('synth');
        break;
      case 'synth':
        generateAndEnhancePrompt();
        break;
    }
  };
  
  const handleBack = () => {
    switch (step) {
      case 'subgenre':
        setStep('genre');
        setSelectedGenre(null);
        break;
      case 'mood':
        setStep('subgenre');
        setSelectedSubgenre(null);
        break;
      case 'instrument':
        setStep('mood');
        break;
      case 'synth':
        setStep('instrument');
        break;
    }
  };

  const mainGenres = Object.keys(genres);

  const renderBreadcrumbs = () => {
    const crumbs = [];
    if (selectedGenre) crumbs.push(selectedGenre);
    if (selectedSubgenre) crumbs.push(selectedSubgenre);
    if (selectedMoods.length > 0) crumbs.push(selectedMoods.join(', '));
    if (selectedInstruments.length > 0) crumbs.push(selectedInstruments.join(', '));
    if (selectedSynths.length > 0) crumbs.push(selectedSynths.join(', '));

    return (
        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-fuchsia-400 mb-4 text-sm">
            <button onClick={handleBack} className="font-semibold p-1 hover:bg-bunker-700 rounded-md text-fuchsia-400">Back</button>
            {crumbs.map((crumb, index) => (
                <React.Fragment key={index}>
                    <ChevronRightIcon className="w-4 h-4" />
                    <span className={index === crumbs.length -1 ? 'text-fuchsia-300 font-semibold drop-shadow-[0_0_4px_rgba(217,70,239,0.3)]' : 'font-medium'}>{crumb}</span>
                </React.Fragment>
            ))}
        </div>
    );
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <h2 className="text-xl font-bold text-fuchsia-400 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)]">Prompt Generator</h2>
        <p className="text-fuchsia-400 mt-1">
            Follow the steps to create a descriptive prompt for the Midi Generator.
        </p>
      </div>
      
      <div className="bg-bunker-950/50 rounded-lg border border-bunker-800 p-6 min-h-[400px] flex flex-col">
        {step !== 'result' ? (
          <>
          {step === 'genre' && (
            <div className="animate-fade-in">
              <h3 className="font-semibold text-lg text-fuchsia-300 mb-4">Step 1: Choose a Core Genre</h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {mainGenres.map(genre => (
                  <button key={genre} onClick={() => handleSelectGenre(genre)} className="p-3 bg-bunker-800/60 rounded-md text-fuchsia-300 hover:bg-fuchsia-500/20 hover:text-fuchsia-300 hover:shadow-lg hover:shadow-fuchsia-500/20 transition-all duration-200 text-center font-medium">
                    {genre}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'subgenre' && selectedGenre && (
            <div className="animate-fade-in">
              {renderBreadcrumbs()}
              <h3 className="font-semibold text-lg text-fuchsia-300 mb-4">Step 2: Select a Specific Style</h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
                {genres[selectedGenre].map(subgenre => (
                  <button key={subgenre} onClick={() => handleSelectSubgenre(subgenre)} className="p-2 text-sm bg-bunker-800/60 rounded-md text-fuchsia-400 hover:bg-fuchsia-500/20 hover:text-fuchsia-300 hover:shadow-lg hover:shadow-fuchsia-500/20 transition-all duration-200 text-center font-medium">
                    {subgenre}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'mood' && selectedSubgenre && (
              <div className="animate-fade-in flex-grow flex flex-col">
                  {renderBreadcrumbs()}
                  <div className="flex justify-between items-center mb-4">
                      <h3 className="font-semibold text-lg text-fuchsia-300">Step 3: Add up to 3 Moods</h3>
                      <span className="text-sm text-fuchsia-400">{selectedMoods.length} / 3 selected</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 text-center text-sm">
                      {moods.map(mood => (
                          <button key={mood} onClick={() => handleSelectMood(mood)} className={`p-2 rounded-md transition-all duration-200 font-medium ${selectedMoods.includes(mood) ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-400 shadow-md shadow-fuchsia-500/20' : 'bg-bunker-800 text-fuchsia-400 hover:bg-bunker-700/60'}`}>
                              {mood}
                          </button>
                      ))}
                  </div>
                  <div className="mt-auto pt-4 flex justify-center">
                      <button onClick={handleNext} disabled={selectedMoods.length === 0} className="px-8 py-2 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-600 disabled:cursor-not-allowed transition-colors shadow-lg shadow-fuchsia-500/30 hover:shadow-fuchsia-400/40">
                          Next
                      </button>
                  </div>
              </div>
          )}

          {step === 'instrument' && (
              <div className="animate-fade-in flex-grow flex flex-col">
                  {renderBreadcrumbs()}
                  <div className="flex justify-between items-center mb-4">
                      <h3 className="font-semibold text-lg text-fuchsia-300">Step 4: Add up to 3 Instruments</h3>
                      <span className="text-sm text-fuchsia-400">{selectedInstruments.length} / 3 selected</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 text-center text-sm">
                      {instruments.map(instrument => (
                          <button key={instrument} onClick={() => handleSelectInstrument(instrument)} className={`p-2 rounded-md transition-all duration-200 font-medium ${selectedInstruments.includes(instrument) ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-400 shadow-md shadow-fuchsia-500/20' : 'bg-bunker-800 text-fuchsia-400 hover:bg-bunker-700/60'}`}>
                              {instrument}
                          </button>
                      ))}
                  </div>
                  <div className="mt-auto pt-4 flex justify-center">
                      <button onClick={handleNext} className="px-8 py-2 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 transition-colors shadow-lg shadow-fuchsia-500/30 hover:shadow-fuchsia-400/40">
                          Next
                      </button>
                  </div>
              </div>
          )}

          {step === 'synth' && (
              <div className="animate-fade-in flex-grow flex flex-col">
                  {renderBreadcrumbs()}
                  <div className="flex justify-between items-center mb-4">
                      <h3 className="font-semibold text-lg text-fuchsia-300">Step 5: Add up to 2 Synths</h3>
                      <span className="text-sm text-fuchsia-400">{selectedSynths.length} / 2 selected</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 text-center text-sm">
                      {synths.map(synth => (
                          <button key={synth} onClick={() => handleSelectSynth(synth)} className={`p-2 rounded-md transition-all duration-200 font-medium ${selectedSynths.includes(synth) ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-fuchsia-400 shadow-md shadow-fuchsia-500/20' : 'bg-bunker-800 text-fuchsia-400 hover:bg-bunker-700/60'}`}>
                              {synth}
                          </button>
                      ))}
                  </div>
                  <div className="mt-auto pt-4 flex justify-center">
                      <button onClick={handleNext} className="w-full md:w-auto px-10 py-3 bg-gradient-to-r from-fuchsia-500 to-cyan-500 text-white font-bold rounded-md hover:from-fuchsia-400 hover:to-cyan-400 transition-all flex items-center justify-center gap-3 text-lg shadow-lg shadow-cyan-500/30 hover:shadow-cyan-400/40 transform hover:scale-105">
                          <SparkleIcon className="w-6 h-6" /> Generate Prompt
                      </button>
                  </div>
              </div>
          )}
          </>
        ) : (
          <div className="animate-fade-in text-center flex flex-col items-center justify-center flex-grow">
            <h3 className="text-xl font-bold text-fuchsia-400 mb-4">Your Generated Prompt</h3>
            {isEnhancing && (
              <div className="my-8">
                <LoadingSpinner />
                <p className="mt-2 text-fuchsia-400">Enhancing your prompt...</p>
              </div>
            )}
            {enhancementError && (
              <div className="text-red-400 bg-red-900/30 p-3 rounded-md mb-4">{enhancementError}</div>
            )}
            {enhancedPrompt && (
              <div className="bg-bunker-950 p-4 rounded-md ring-1 ring-bunker-800">
                <p className="text-fuchsia-400 font-mono text-left">{enhancedPrompt}</p>
              </div>
            )}
             <div className="mt-8 flex flex-col sm:flex-row gap-4">
                <button onClick={handleStartOver} className="px-6 py-2 bg-bunker-800/60 text-fuchsia-300 rounded-md hover:bg-bunker-700/80 transition-colors">
                    Start Over
                </button>
                <button onClick={() => onPromptGenerated(enhancedPrompt)} disabled={!enhancedPrompt} className="px-8 py-2 bg-fuchsia-500 text-fuchsia-950 font-bold rounded-md hover:bg-fuchsia-400 disabled:bg-bunker-600 disabled:cursor-not-allowed transition-colors">
                    Use in Midi Generator
                </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PromptGenerator;