import { synth } from '../test/synth';
import { analyzeFile } from './analyzeFile';
import { encodeWav } from './wavWriter';

describe('analyzeFile (WAV)', () => {
  it('reads a WAV in blocks and reports progress up to 100 %', async () => {
    const audio = synth(
      [
        [30, 0.8],
        [3, 0],
        [30, 0.8],
      ],
      44100,
    );
    const file = new Blob([encodeWav(audio, { sampleRate: 44100, bitDepth: 24 })]);
    const progress: number[] = [];
    const { info, envelope } = await analyzeFile(file, (r) => progress.push(r));
    expect(info).toMatchObject({ container: 'wav', bitDepth: 24, channels: 2, sampleRate: 44100 });
    expect(info.durationSec).toBeCloseTo(63, 3);
    expect(envelope.rmsDb.length).toBe(Math.ceil(63 / 0.05));
    expect(progress.length).toBeGreaterThan(1);
    expect(progress.at(-1)).toBe(1);
    expect([...progress]).toEqual([...progress].sort((a, b) => a - b));
  });
});
