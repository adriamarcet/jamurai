import { synth } from '../test/synth';
import { openRangeReader } from './rangeReader';
import { encodeWav } from './wavWriter';

it('reads an exact time range from a WAV', async () => {
  const audio = synth(
    [
      [2, 0.5],
      [1, 0],
      [2, 0.5],
    ],
    8000,
  );
  const reader = await openRangeReader(new Blob([encodeWav(audio, { sampleRate: 8000, bitDepth: 16 })]));
  const r = await reader.read(1.5, 2.5);
  expect(r.planar[0]!.length).toBe(8000);
  expect(r.start).toBe(1.5);
  expect(r.planar[0]![0]).toBeCloseTo(audio[0]![12000]!, 3);
  expect(Math.max(...r.planar[1]!.subarray(5000))).toBe(0); // 2.125 s onwards is silence
});
