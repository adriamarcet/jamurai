import { LoudnessMeter, normalizationGain } from './loudness';

function sine(sr: number, sec: number, amp: number, freq = 1000) {
  const x = new Float32Array(sr * sec);
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return x;
}

describe('loudness meter', () => {
  it('reads a 0 dBFS 1 kHz sine in one channel as -3.01 LUFS (BS.1770 calibration)', () => {
    for (const sr of [44100, 48000]) {
      const m = new LoudnessMeter(sr, 1);
      m.push([sine(sr, 5, 1)]);
      expect(m.integrated()).toBeCloseTo(-3.01, 1);
    }
  });

  it('reads a stereo -20 dBFS sine as -20 LUFS, in chunks of any size', () => {
    const sr = 48000;
    const x = sine(sr, 6, 0.1);
    const m = new LoudnessMeter(sr, 2);
    for (let i = 0; i < x.length; i += 1234) m.push([x.subarray(i, i + 1234), x.subarray(i, i + 1234)]);
    expect(m.integrated()).toBeCloseTo(-20, 1);
    expect(m.peakDb()).toBeCloseTo(-20, 1);
  });

  it('ignores silence thanks to the gates', () => {
    const sr = 48000;
    const m = new LoudnessMeter(sr, 2);
    const x = sine(sr, 5, 0.1);
    const z = new Float32Array(sr * 20);
    m.push([z, z]);
    m.push([x, x]);
    expect(m.integrated()).toBeCloseTo(-20, 0);
  });

  it('caps the gain so the peak stays at -1 dB', () => {
    expect(normalizationGain(-20, -10)).toBe(4);
    expect(normalizationGain(-30, -3)).toBe(2);
    expect(normalizationGain(-Infinity, -Infinity)).toBe(0);
  });
});
