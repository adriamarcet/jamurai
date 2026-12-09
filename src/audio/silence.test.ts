import { synth } from '../test/synth';
import { EnvelopeBuilder } from './envelope';
import { buildTracks, DEFAULT_SETTINGS, detectSilences, detectTracks, sanitizeSetting } from './silence';

function envelopeOf(planar: Float32Array[], sampleRate = 8000, blockSize = 777) {
  const b = new EnvelopeBuilder(sampleRate, planar.length);
  for (let i = 0; i < planar[0]!.length; i += blockSize) b.push(planar.map((ch) => ch.subarray(i, i + blockSize)));
  return b.finish();
}

describe('silence detection', () => {
  it('splits three songs separated by silences', () => {
    const env = envelopeOf(
      synth([
        [15, 0.8],
        [3, 0],
        [20, 0.8],
        [2, 0],
        [12, 0.8],
      ]),
    );
    const tracks = detectTracks(env, DEFAULT_SETTINGS);
    expect(tracks).toHaveLength(3);
    expect(tracks.map((t) => [t.start, t.end].map((x) => Math.round(x * 10) / 10))).toEqual([
      [0, 15.5],
      [17.5, 38.5],
      [39.5, 52],
    ]);
    expect(tracks.every((t) => !t.short)).toBe(true);
  });

  it('ignores silences shorter than the minimum', () => {
    const env = envelopeOf(
      synth([
        [15, 0.8],
        [0.6, 0],
        [15, 0.8],
      ]),
    );
    expect(detectTracks(env, DEFAULT_SETTINGS)).toHaveLength(1);
  });

  it('does not let a single click break a silence (RMS per window)', () => {
    const audio = synth([
      [12, 0.8],
      [3, 0],
      [12, 0.8],
    ]);
    audio.forEach((ch) => (ch[Math.round(13.5 * 8000)] = 0.9)); // one loud sample mid-silence
    expect(detectTracks(envelopeOf(audio), DEFAULT_SETTINGS)).toHaveLength(2);
  });

  it('only counts silence when every channel is quiet', () => {
    const left = synth(
      [
        [12, 0.8],
        [3, 0],
        [12, 0.8],
      ],
      8000,
      1,
    )[0]!;
    const right = synth([[27, 0.8]], 8000, 1)[0]!; // the right channel never stops
    expect(detectTracks(envelopeOf([left, right]), DEFAULT_SETTINGS)).toHaveLength(1);
  });

  it('uses the threshold in dB', () => {
    // 0.03 amplitude ≈ -33 dBFS RMS: silence at -20 dB, sound at -40 dB.
    const env = envelopeOf(
      synth([
        [12, 0.8],
        [3, 0.03],
        [12, 0.8],
      ]),
    );
    expect(detectTracks(env, { ...DEFAULT_SETTINGS, thresholdDb: -20 })).toHaveLength(2);
    expect(detectTracks(env, { ...DEFAULT_SETTINGS, thresholdDb: -40 })).toHaveLength(1);
  });

  it('flags short fragments instead of dropping them', () => {
    const env = envelopeOf(
      synth([
        [15, 0.8],
        [2, 0],
        [4, 0.8],
        [2, 0],
        [15, 0.8],
      ]),
    );
    const tracks = detectTracks(env, DEFAULT_SETTINGS);
    expect(tracks.map((t) => t.short)).toEqual([false, true, false]);
  });

  it('gives short tracks a real duration (no 0:00)', () => {
    const env = envelopeOf(
      synth([
        [15, 0.8],
        [2, 0],
        [5, 0.8],
        [2, 0],
        [15, 0.8],
      ]),
    );
    const short = detectTracks(env, DEFAULT_SETTINGS)[1]!;
    expect(short.end - short.start).toBeCloseTo(6, 1);
  });

  it('trims silence at the start and the end of the recording', () => {
    const env = envelopeOf(
      synth([
        [4, 0],
        [12, 0.8],
        [5, 0],
      ]),
    );
    const [t] = detectTracks(env, DEFAULT_SETTINGS);
    expect(t!.start).toBeCloseTo(3.5, 1);
    expect(t!.end).toBeCloseTo(16.5, 1);
  });

  it('returns one track when there is no silence and none when all is silence', () => {
    expect(detectTracks(envelopeOf(synth([[20, 0.8]])), DEFAULT_SETTINGS)).toHaveLength(1);
    expect(detectTracks(envelopeOf(synth([[20, 0]])), DEFAULT_SETTINGS)).toHaveLength(0);
  });

  it('never overlaps tracks around a short silence', () => {
    const tracks = buildTracks([{ start: 10, end: 10.4 }], 20, 1);
    expect(tracks[0]!.end).toBeLessThanOrEqual(tracks[1]!.start);
  });

  it('closes a silence that reaches the end', () => {
    expect(detectSilences(Float32Array.from([0, -90, -90]), 1, -20, 1)).toEqual([{ start: 1, end: 3 }]);
  });
});

describe('sanitizeSetting (bug: empty field gave NaN)', () => {
  it('keeps the previous value for empty or invalid input', () => {
    expect(sanitizeSetting('minSilenceSec', '', 2)).toBe(2);
    expect(sanitizeSetting('minSilenceSec', null, 2)).toBe(2);
    expect(sanitizeSetting('minSilenceSec', 'abc', 2)).toBe(2);
    expect(sanitizeSetting('minSilenceSec', Number.NaN, 2)).toBe(2);
  });

  it('clamps to the allowed range and accepts a decimal comma', () => {
    expect(sanitizeSetting('minSilenceSec', 50, 1)).toBe(10);
    expect(sanitizeSetting('thresholdDb', -100, -20)).toBe(-60);
    expect(sanitizeSetting('minSilenceSec', '1,5', 1)).toBe(1.5);
  });
});
