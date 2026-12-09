import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AudioEngine } from './audioEngine';

function createMockAudioBuffer({ sampleRate, dataByChannel }) {
  const channels = dataByChannel.map(data => Float32Array.from(data));
  const buffer = {
    sampleRate,
    length: channels[0].length,
    duration: channels[0].length / sampleRate,
    numberOfChannels: channels.length,
    getChannelData: vi.fn(channel => channels[channel]),
    copyToChannel: vi.fn((data, channel) => {
      channels[channel].set(data);
    })
  };

  return buffer;
}

function createMockAudioContext() {
  return {
    decodeAudioData: vi.fn(),
    createBuffer: vi.fn((numberOfChannels, length, sampleRate) => (
      createMockAudioBuffer({
        sampleRate,
        dataByChannel: Array.from(
          { length: numberOfChannels },
          () => new Float32Array(length)
        )
      })
    ))
  };
}

global.window = {
  AudioContext: class {
    constructor() {
      return createMockAudioContext();
    }
  },
  webkitAudioContext: vi.fn()
};

describe('AudioEngine.detectSilences', () => {
  let engine;

  beforeEach(() => {
    engine = new AudioEngine();
    engine.audioContext = createMockAudioContext();
  });

  it('returns a single chunk for 5s of non-silent audio', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 5).fill(0.5);
    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);

    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };
    const result = await engine.detectSilences(file, -20, 1.0);

    expect(result).toEqual([{ start: 0, end: 5 }]);
  });

  it('splits at the end of detected silence like the old app', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 14);
    data.fill(0.5, 0, 6 * sampleRate);
    data.fill(0.001, 6 * sampleRate, 8 * sampleRate);
    data.fill(0.5, 8 * sampleRate, 14 * sampleRate);

    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);

    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };
    const result = await engine.detectSilences(file, -20, 1.0);

    expect(result).toEqual([
      { start: 0, end: 8 },
      { start: 8, end: 14 }
    ]);
  });

  it('respects the dB threshold setting', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 12);
    data.fill(0.5, 0, 5 * sampleRate);
    data.fill(0.015, 5 * sampleRate, 7 * sampleRate);
    data.fill(0.5, 7 * sampleRate, 12 * sampleRate);

    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);

    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };

    const resultSilence = await engine.detectSilences(file, -30, 1.0);
    expect(resultSilence).toEqual([
      { start: 0, end: 7 },
      { start: 7, end: 12 }
    ]);

    const resultSound = await engine.detectSilences(file, -45, 1.0);
    expect(resultSound).toEqual([{ start: 0, end: 12 }]);
  });

  it('respects the minimum silence duration setting', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 12).fill(0.5);
    data.fill(0, 5 * sampleRate, 5.5 * sampleRate);

    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);
    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };

    const resultIgnore = await engine.detectSilences(file, -20, 1.0);
    expect(resultIgnore).toEqual([{ start: 0, end: 12 }]);

    const resultSplit = await engine.detectSilences(file, -20, 0.3);
    expect(resultSplit).toEqual([
      { start: 0, end: 5.5 },
      { start: 5.5, end: 12 }
    ]);
  });

  it('keeps trailing silence shorter than the minimum silence duration', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 6).fill(0.5);
    data.fill(0, 5.7 * sampleRate, 6 * sampleRate);

    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);
    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };

    const result = await engine.detectSilences(file, -20, 1.0);

    expect(result).toEqual([{ start: 0, end: 6 }]);
  });

  it('skips chunks shorter than 5 seconds', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 11);
    data.fill(0.5, 0, 2 * sampleRate);
    data.fill(0, 2 * sampleRate, 3 * sampleRate);
    data.fill(0.5, 3 * sampleRate, 11 * sampleRate);

    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);
    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };

    const result = await engine.detectSilences(file, -20, 1.0);

    expect(result).toEqual([{ start: 3, end: 11 }]);
  });
});

describe('AudioEngine.extractChunk', () => {
  let engine;

  beforeEach(() => {
    engine = new AudioEngine();
    engine.audioContext = createMockAudioContext();
  });

  it('exports an exact decoded-buffer WAV chunk', async () => {
    const sampleRate = 1000;
    const data = new Float32Array(sampleRate * 10).fill(0.5);
    const mockAudioBuffer = createMockAudioBuffer({
      sampleRate,
      dataByChannel: [data]
    });
    engine.audioContext.decodeAudioData.mockResolvedValue(mockAudioBuffer);
    const file = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) };

    const result = await engine.extractChunk(file, 2.5, 5, 2, 'session.take.mp3');

    expect(engine.audioContext.createBuffer).toHaveBeenCalledWith(1, 2500, 1000);
    expect(result.blob.type).toBe('audio/wav');
    expect(result.blob.size).toBe(44 + 2500 * 2);
    expect(result.name).toMatch(/^\d{8}_session\.take_cut03\.wav$/);
  });
});
