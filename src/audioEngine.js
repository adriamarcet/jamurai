const MIN_CHUNK_DURATION_SECONDS = 5;

export class AudioEngine {
  constructor() {
    this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    this.cachedFile = null;
    this.cachedAudioBuffer = null;
  }

  async getAudioBuffer(file) {
    if (this.cachedFile === file && this.cachedAudioBuffer) {
      return this.cachedAudioBuffer;
    }

    const arrayBuffer = await file.arrayBuffer();
    this.cachedAudioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
    this.cachedFile = file;

    return this.cachedAudioBuffer;
  }

  async detectSilences(file, threshold = -20, minDuration = 1.0) {
    const audioBuffer = await this.getAudioBuffer(file);
    const channelData = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const thresholdLinear = Math.pow(10, threshold / 20);
    const minSilenceSamples = Math.floor(Math.max(0, minDuration) * sampleRate);
    const silences = [];

    let isSilent = false;
    let silenceStart = 0;

    for (let i = 0; i < channelData.length; i += 1) {
      if (Math.abs(channelData[i]) < thresholdLinear) {
        if (!isSilent) {
          isSilent = true;
          silenceStart = i;
        }
      } else {
        if (isSilent && i - silenceStart >= minSilenceSamples) {
          silences.push({ start: silenceStart, end: i });
        }
        isSilent = false;
      }
    }

    if (isSilent && channelData.length - silenceStart >= minSilenceSamples) {
      silences.push({ start: silenceStart, end: channelData.length });
    }

    const cutSamples = [0, ...silences.map(silence => silence.end)];
    if (cutSamples[cutSamples.length - 1] < channelData.length) {
      cutSamples.push(channelData.length);
    }

    const cuts = [];
    for (let i = 0; i < cutSamples.length - 1; i += 1) {
      const startSample = cutSamples[i];
      const endSample = cutSamples[i + 1];
      const duration = (endSample - startSample) / sampleRate;

      if (duration < MIN_CHUNK_DURATION_SECONDS) {
        continue;
      }

      cuts.push({
        start: startSample / sampleRate,
        end: endSample / sampleRate
      });
    }

    return cuts;
  }

  async extractChunk(file, start, end, index, originalName) {
    const audioBuffer = await this.getAudioBuffer(file);
    const sampleRate = audioBuffer.sampleRate;
    const startSample = Math.max(0, Math.round(Number(start) * sampleRate));
    const endSample = Math.min(audioBuffer.length, Math.round(Number(end) * sampleRate));
    const length = endSample - startSample;

    if (!Number.isFinite(startSample) || !Number.isFinite(endSample) || length <= 0) {
      throw new Error(`Invalid chunk range: ${start} - ${end}`);
    }

    const chunkBuffer = this.audioContext.createBuffer(
      audioBuffer.numberOfChannels,
      length,
      sampleRate
    );

    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
      chunkBuffer.copyToChannel(
        audioBuffer.getChannelData(channel).slice(startSample, endSample),
        channel
      );
    }

    const blob = this.exportBufferToWav(chunkBuffer);

    const dotIndex = originalName.lastIndexOf('.');
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const baseName = dotIndex >= 0 ? originalName.slice(0, dotIndex) : originalName;
    const finalName = `${date}_${baseName}_cut${String(index + 1).padStart(2, '0')}.wav`;

    return {
      blob,
      name: finalName
    };
  }

  exportBufferToWav(buffer) {
    const numberOfChannels = buffer.numberOfChannels;
    const length = buffer.length * numberOfChannels * 2 + 44;
    const arrayBuffer = new ArrayBuffer(length);
    const view = new DataView(arrayBuffer);
    const channels = [];
    const sampleRate = buffer.sampleRate;
    let offset = 0;

    const writeString = (value) => {
      for (let i = 0; i < value.length; i += 1) {
        view.setUint8(offset + i, value.charCodeAt(i));
      }
      offset += value.length;
    };

    writeString('RIFF');
    view.setUint32(offset, length - 8, true);
    offset += 4;
    writeString('WAVE');
    writeString('fmt ');
    view.setUint32(offset, 16, true);
    offset += 4;
    view.setUint16(offset, 1, true);
    offset += 2;
    view.setUint16(offset, numberOfChannels, true);
    offset += 2;
    view.setUint32(offset, sampleRate, true);
    offset += 4;
    view.setUint32(offset, sampleRate * numberOfChannels * 2, true);
    offset += 4;
    view.setUint16(offset, numberOfChannels * 2, true);
    offset += 2;
    view.setUint16(offset, 16, true);
    offset += 2;
    writeString('data');
    view.setUint32(offset, length - offset - 4, true);
    offset += 4;

    for (let channel = 0; channel < numberOfChannels; channel += 1) {
      channels.push(buffer.getChannelData(channel));
    }

    for (let sampleIndex = 0; sampleIndex < buffer.length; sampleIndex += 1) {
      for (let channel = 0; channel < numberOfChannels; channel += 1) {
        const sample = Math.max(-1, Math.min(1, channels[channel][sampleIndex]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }
}
