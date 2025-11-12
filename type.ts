export interface MidiNote {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
}

export type ActiveTab = 'midi' | 'fileWizard' | 'promptGenerator' | 'chatbot';

export interface GroundingSource {
  uri: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  parts: { text: string }[];
  sources?: GroundingSource[];
}