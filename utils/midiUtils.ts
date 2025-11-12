
import { MidiNote } from '../types';

// Function to write a variable-length quantity (VLQ)
const writeVLQ = (value: number): number[] => {
  if (value === 0) return [0x00];
  const bytes = [];
  let v = value;
  while (v > 0) {
    let byte = v & 0x7F;
    v >>= 7;
    if (bytes.length > 0) {
      byte |= 0x80;
    }
    bytes.push(byte);
  }
  return bytes.reverse();
};

const writeString = (str: string): number[] => str.split('').map(c => c.charCodeAt(0));
const writeUint16 = (v: number): number[] => [(v >> 8) & 0xFF, v & 0xFF];
const writeUint32 = (v: number): number[] => [(v >> 24) & 0xFF, (v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF];

const TPQN = 480; // Ticks per quarter note

export const createMidiFile = (notes: MidiNote[]): Blob => {
    // 1. Create MIDI events from notes
    type MidiEvent = { tick: number; type: number; pitch: number; velocity: number };
    const events: MidiEvent[] = [];
    notes.forEach(note => {
        // Note On event
        events.push({
            tick: Math.round(note.start * TPQN),
            type: 0x90, // Note On, channel 0
            pitch: note.pitch,
            velocity: note.velocity,
        });
        // Note Off event
        events.push({
            tick: Math.round((note.start + note.duration) * TPQN),
            type: 0x80, // Note Off, channel 0
            pitch: note.pitch,
            velocity: 0, 
        });
    });

    // 2. Sort events by tick, then by type (Note Off before Note On at same tick)
    events.sort((a, b) => {
        if (a.tick === b.tick) {
            return a.type - b.type;
        }
        return a.tick - b.tick;
    });

    // 3. Build track chunk data
    let trackData: number[] = [];
    let lastTick = 0;

    events.forEach(event => {
        const delta = event.tick - lastTick;
        trackData.push(...writeVLQ(delta));
        trackData.push(event.type, event.pitch, event.velocity);
        lastTick = event.tick;
    });

    // Add End of Track meta-event (delta-time 0)
    trackData.push(0x00, 0xFF, 0x2F, 0x00);

    // 4. Create Header Chunk
    const headerChunk = [
        ...writeString('MThd'),
        ...writeUint32(6),      // chunk length (always 6)
        ...writeUint16(1),      // format 1 (multi-track)
        ...writeUint16(1),      // number of tracks
        ...writeUint16(TPQN),   // division (ticks per quarter note)
    ];

    // 5. Create Track Chunk
    const trackChunk = [
        ...writeString('MTrk'),
        ...writeUint32(trackData.length),
        ...trackData,
    ];

    // 6. Combine chunks and create Blob
    const midiBytes = new Uint8Array([...headerChunk, ...trackChunk]);
    return new Blob([midiBytes], { type: 'audio/midi' });
};
