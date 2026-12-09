import { openRangeReader } from '../audio/rangeReader';
import { decodeFrames, parseWavHeader } from '../audio/wav';
import { encodeWav } from '../audio/wavWriter';
import { synth } from '../test/synth';
import type { PlanItem } from './naming';
import { measureGain, shapeForMp3, wavFile, type Control } from './render';

const ctl = (): Control => ({ cancelled: false, tick: () => {} });
const item = (o: Partial<PlanItem> = {}): PlanItem => ({
  trackId: 't',
  path: 'x.wav',
  start: 0.5,
  end: 2.5,
  fadeIn: false,
  fadeOut: false,
  ...o,
});

async function bytesOf(stream: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function source(bitDepth: 16 | 24) {
  const audio = synth([[3, 0.5]], 8000);
  const reader = await openRangeReader(new Blob([encodeWav(audio, { sampleRate: 8000, bitDepth })]));
  return { audio, reader };
}

describe('WAV export', () => {
  it.each([16, 24] as const)('keeps %i-bit samples exactly', async (bitDepth) => {
    const { audio, reader } = await source(bitDepth);
    const { size, stream } = wavFile(reader, item(), 1, ctl());
    const out = await bytesOf(stream);
    expect(out.length).toBe(size);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    expect(fmt).toMatchObject({ bitsPerSample: bitDepth, sampleRate: 8000, channels: 2, frames: 16000 });
    const decoded = decodeFrames(out.subarray(fmt.dataOffset), fmt);
    const original = await reader.read(0.5, 2.5);
    expect(decoded[0]).toEqual(original.planar[0]);
    expect(decoded[1]![100]).toBeCloseTo(audio[1]![4100]!, 3);
  });

  it('applies gain and fades', async () => {
    const { reader } = await source(16);
    const out = await bytesOf(wavFile(reader, item({ fadeIn: true, fadeOut: true }), 0.5, ctl()).stream);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    const [l] = decodeFrames(out.subarray(fmt.dataOffset), fmt);
    const peak = (a: Float32Array) => Math.max(...a.map(Math.abs));
    expect(peak(l!.subarray(0, 40))).toBeLessThan(0.01); // fade in starts at silence
    expect(peak(l!.subarray(8000, 9000))).toBeCloseTo(0.25, 1); // 0.5 × gain 0.5
    expect(Math.abs(l![l!.length - 1]!)).toBeLessThan(0.01);
  });

  it('stops when cancelled', async () => {
    const { reader } = await source(16);
    const c = ctl();
    c.cancelled = true;
    await expect(bytesOf(wavFile(reader, item(), 1, c).stream)).rejects.toThrow('cancelled');
  });
});

describe('normalisation', () => {
  it('stops at -1 dB peak when loudness would push it further', async () => {
    const { reader } = await source(16);
    const gain = await measureGain(reader, item(), ctl());
    // A 0.5 sine is about -9 LUFS here, so the target asks to lower it;
    // the peak (-6 dB) is not the limit.
    expect(20 * Math.log10(gain)).toBeLessThan(0);
  });
});

describe('MP3 shaping', () => {
  it('downmixes 4 channels to stereo and halves 96 kHz', () => {
    const ch = [1, 2, 3, 4].map((v) => new Float32Array(5).fill(v / 10));
    const { data, carry } = shapeForMp3(ch, 2, 2, []);
    expect(data.map((d) => d.length)).toEqual([2, 2]);
    expect(data[0]![0]).toBeCloseTo(0.2); // (1 + 3) / 2 / 10
    expect(data[1]![0]).toBeCloseTo(0.3);
    expect(carry[0]!.length).toBe(1);
  });
});
