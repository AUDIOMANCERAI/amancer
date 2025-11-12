import React from 'react';
import { ActiveTab } from '../types';

interface TabsProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
}

const Tabs: React.FC<TabsProps> = ({ activeTab, setActiveTab }) => {
  const tabs: { id: ActiveTab; label: string }[] = [
    { id: 'chatbot', label: 'Wizard' },
    { id: 'promptGenerator', label: 'Prompt Generator' },
    { id: 'midi', label: "MIDI Generator" },
    { id: 'fileWizard', label: 'File Wizard' },
  ];

  return (
    <div className="flex justify-center border-b border-bunker-800">
      <div className="flex space-x-2 md:space-x-4 overflow-x-auto p-1" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-3 text-xs md:text-sm font-bold tracking-wide transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bunker-950 focus-visible:ring-fuchsia-400 whitespace-nowrap ${
              activeTab === tab.id
                ? 'border-b-2 border-fuchsia-400 text-fuchsia-400 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)]'
                : 'text-fuchsia-400/70 hover:text-fuchsia-400'
            }`}
            role="tab"
            aria-selected={activeTab === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default Tabs;