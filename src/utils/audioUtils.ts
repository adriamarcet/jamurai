export const exportBufferToWav = async (buffer: AudioBuffer): Promise<Blob> => {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const bufferArray = new ArrayBuffer(length);
  const view = new DataView(bufferArray);
  const channels: Float32Array[] = [];
  const sampleRate = buffer.sampleRate;

  let offset = 0;
  const writeString = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
    offset += s.length;
  };

  // Write WAV header
  writeString('RIFF');
  view.setUint32(offset, length - 8, true);
  offset += 4;
  writeString('WAVE');
  writeString('fmt ');
  view.setUint32(offset, 16, true);
  offset += 4;
  view.setUint16(offset, 1, true);
  offset += 2;
  view.setUint16(offset, numOfChan, true);
  offset += 2;
  view.setUint32(offset, sampleRate, true);
  offset += 4;
  view.setUint32(offset, sampleRate * numOfChan * 2, true);
  offset += 4;
  view.setUint16(offset, numOfChan * 2, true);
  offset += 2;
  view.setUint16(offset, 16, true);
  offset += 2;
  writeString('data');
  view.setUint32(offset, length - offset - 4, true);
  offset += 4;

  // Write interleaved PCM samples
  for (let i = 0; i < numOfChan; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let sample = 0;
  while (sample < buffer.length) {
    for (let ch = 0; ch < numOfChan; ch++) {
      let s = Math.max(-1, Math.min(1, channels[ch][sample]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    sample++;
  }

  return new Blob([bufferArray], { type: 'audio/wav' });
};

export const detectSilences = (
  channelData: Float32Array,
  sampleRate: number,
  thresholdDb: number,
  minSilenceDuration: number
): { start: number; end: number }[] => {
  const thresholdLinear = Math.pow(10, thresholdDb / 20);
  const minSilenceSamples = Math.floor((minSilenceDuration / 1000) * sampleRate);
  const silences: { start: number; end: number }[] = [];
  
  let isSilent = false;
  let silenceStart = 0;

  for (let i = 0; i < channelData.length; i++) {
    if (Math.abs(channelData[i]) < thresholdLinear) {
      if (!isSilent) {
        isSilent = true;
        silenceStart = i;
      }
    } else {
      if (isSilent) {
        if (i - silenceStart >= minSilenceSamples) {
          silences.push({ start: silenceStart, end: i });
        }
        isSilent = false;
      }
    }
  }

  // Handle if file ends in silence
  if (isSilent && (channelData.length - silenceStart >= minSilenceSamples)) {
    silences.push({ start: silenceStart, end: channelData.length });
  }

  return silences;
}; 