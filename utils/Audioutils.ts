declare const lamejs: any;

// Decodes a base64 string into a Uint8Array.
export function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Decodes raw PCM audio data into an AudioBuffer.
export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

// Converts an AudioBuffer to a WAV file Blob.
export const bufferToWave = (buffer: AudioBuffer): Blob => {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const bufferArray = new ArrayBuffer(length);
  const view = new DataView(bufferArray);
  const channels = [];
  let i;
  let sample;
  let offset = 0;
  let pos = 0;

  // write WAVE header
  setUint32(0x46464952); // "RIFF"
  setUint32(length - 8); // file length - 8
  setUint32(0x45564157); // "WAVE"

  setUint32(0x20746d66); // "fmt " chunk
  setUint32(16); // length = 16
  setUint16(1); // PCM (uncompressed)
  setUint16(numOfChan);
  setUint32(buffer.sampleRate);
  setUint32(buffer.sampleRate * 2 * numOfChan); // avg. bytes/sec
  setUint16(numOfChan * 2); // block-align
  setUint16(16); // 16-bit
  
  setUint32(0x61746164); // "data" - chunk
  setUint32(length - pos - 4); // chunk length

  // write interleaved data
  for (i = 0; i < buffer.numberOfChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  while (pos < length) {
    for (i = 0; i < numOfChan; i++) {
      // interleave channels
      sample = Math.max(-1, Math.min(1, channels[i][offset])); // clamp
      sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0; // scale to 16-bit signed int
      view.setInt16(pos, sample, true); // write 16-bit sample
      pos += 2;
    }
    offset++; // next source sample
  }

  // create Blob
  return new Blob([view], { type: "audio/wav" });

  function setUint16(data: number) {
    view.setUint16(pos, data, true);
    pos += 2;
  }

  function setUint32(data: number) {
    view.setUint32(pos, data, true);
    pos += 4;
  }
};

// Converts an audio file to an AudioBuffer
export const convertAudioToBuffer = (audioFile: File): Promise<AudioBuffer> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const buffer = await audioCtx.decodeAudioData(e.target!.result as ArrayBuffer);
        await audioCtx.close();
        resolve(buffer);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (e) => reject(new Error("Error reading audio file."));
    reader.readAsArrayBuffer(audioFile);
  });
};

// Extracts audio from a video file and returns it as an AudioBuffer.
// Uses a ScriptProcessorNode for wide compatibility, though it is a deprecated API.
export const extractAudioFromVideo = (videoFile: File): Promise<AudioBuffer> => {
    return new Promise((resolve, reject) => {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const video = document.createElement('video');
        video.muted = true;
        video.src = URL.createObjectURL(videoFile);

        const cleanup = () => {
            if (source) source.disconnect();
            if (scriptProcessor) scriptProcessor.disconnect();
            if (audioCtx.state !== 'closed') audioCtx.close();
            URL.revokeObjectURL(video.src);
        };
        
        let source: MediaElementAudioSourceNode;
        let scriptProcessor: ScriptProcessorNode;

        video.onloadedmetadata = () => {
            // FIX: Cast video to `any` to access `audioTracks` and prevent TypeScript error.
            const hasAudio = (video as any).mozHasAudio || Boolean((video as any).webkitHasAudio) || Boolean((video as any).audioTracks?.length);
            if (!hasAudio) {
                cleanup();
                reject(new Error("Video file does not contain an audio track."));
                return;
            }

            source = audioCtx.createMediaElementSource(video);
            // Use a buffer size of 4096, with the same number of input/output channels as the source.
            scriptProcessor = audioCtx.createScriptProcessor(4096, source.channelCount, source.channelCount);
            
            const buffers: Float32Array[][] = Array.from({ length: source.channelCount }, () => []);
            let totalFrames = 0;

            scriptProcessor.onaudioprocess = (e) => {
                if (video.paused) return;
                for (let i = 0; i < e.inputBuffer.numberOfChannels; i++) {
                    const channelData = e.inputBuffer.getChannelData(i);
                    buffers[i].push(new Float32Array(channelData));
                }
                totalFrames += e.inputBuffer.length;
            };

            video.onended = () => {
                const finalBuffer = audioCtx.createBuffer(source.channelCount, totalFrames, audioCtx.sampleRate);
                for (let i = 0; i < source.channelCount; i++) {
                    const channelData = finalBuffer.getChannelData(i);
                    let offset = 0;
                    for (const chunk of buffers[i]) {
                        channelData.set(chunk, offset);
                        offset += chunk.length;
                    }
                }
                cleanup();
                resolve(finalBuffer);
            };
            
            source.connect(scriptProcessor);
            scriptProcessor.connect(audioCtx.destination); 

            video.play().catch(e => {
                cleanup();
                reject(e);
            });
        };
        
        video.onerror = (e) => {
            URL.revokeObjectURL(video.src);
            reject(new Error("Failed to load or play video file for audio extraction."));
        };
    });
};

// Helper function to convert and interleave AudioBuffer channels for MP3 encoding.
const convertAndInterleaveForMp3 = (audioBuffer: AudioBuffer, numChannels: number): Int16Array => {
    const length = audioBuffer.length;
    const result = new Int16Array(length * numChannels);

    if (numChannels === 1) {
        const channelData = audioBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            result[i] = Math.max(-1, Math.min(1, channelData[i])) * 32767;
        }
        return result;
    } else { // Stereo
        const left = audioBuffer.getChannelData(0);
        const right = audioBuffer.getChannelData(1);
        let index = 0;
        for (let i = 0; i < length; i++) {
            result[index++] = Math.max(-1, Math.min(1, left[i])) * 32767;
            result[index++] = Math.max(-1, Math.min(1, right[i])) * 32767;
        }
        return result;
    }
};

// Encodes an AudioBuffer to an MP3 file Blob using lamejs.
export const bufferToMp3 = (buffer: AudioBuffer): Blob => {
    // LameJS supports mono and stereo, so we cap at 2 channels.
    const numChannels = Math.min(buffer.numberOfChannels, 2);
    // Standard MP3 bitrate
    const kbps = 128; 
    const mp3encoder = new lamejs.Mp3Encoder(numChannels, buffer.sampleRate, kbps);
    const samples = convertAndInterleaveForMp3(buffer, numChannels);

    const mp3Data = [];
    const sampleBlockSize = 1152; // Constant for lamejs
    for (let i = 0; i < samples.length; i += sampleBlockSize * numChannels) {
        // lamejs expects stereo buffers to be interleaved
        const sampleChunk = samples.subarray(i, i + sampleBlockSize * numChannels);
        const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
        if (mp3buf.length > 0) {
            mp3Data.push(new Int8Array(mp3buf));
        }
    }
    const mp3buf = mp3encoder.flush();
    if (mp3buf.length > 0) {
        mp3Data.push(new Int8Array(mp3buf));
    }

    return new Blob(mp3Data, { type: 'audio/mpeg' });