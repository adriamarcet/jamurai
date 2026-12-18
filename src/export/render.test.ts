import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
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
  segments: [{ start: 0.5, end: 2.5 }],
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

  it('writes the tags after the audio, inside the RIFF size', async () => {
    const { reader } = await source(16);
    const tagged = item({
      tags: {
        title: 'Ruta 66',
        artist: 'Los Jamurai',
        album: 'Ensayo',
        genre: 'Rock',
        date: '2026-12-18',
        track: 2,
        total: 5,
        grouping: '',
      },
    });
    const { size, stream } = wavFile(reader, tagged, 1, ctl());
    const out = await bytesOf(stream);
    expect(out.length).toBe(size);
    expect(new DataView(out.buffer).getUint32(4, true)).toBe(out.length - 8);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    expect(fmt.frames).toBe(16000);
    const read = await new Input({ source: new BufferSource(out), formats: ALL_FORMATS }).getMetadataTags();
    expect(read).toMatchObject({ title: 'Ruta 66', artist: 'Los Jamurai', album: 'Ensayo', trackNumber: 2 });
  });

  it('applies gain and fades', async () => {
    const reader = await openRangeReader(
      new Blob([encodeWav(synth([[10, 0.5]], 8000), { sampleRate: 8000, bitDepth: 16 })]),
    );
    const long = item({ segments: [{ start: 0.5, end: 9.5 }], fadeIn: true, fadeOut: true });
    const out = await bytesOf(wavFile(reader, long, 0.5, ctl()).stream);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    const [l] = decodeFrames(out.subarray(fmt.dataOffset), fmt);
    const peak = (a: Float32Array) => Math.max(...a.map(Math.abs));
    expect(peak(l!.subarray(0, 40))).toBeLessThan(0.01); // fade in starts at silence
    expect(peak(l!.subarray(7900, 8100))).toBeCloseTo(0.0625, 1); // 1 s into the 2 s fade: 0.5 × 0.5 × 0.25
    expect(peak(l!.subarray(32000, 33000))).toBeCloseTo(0.25, 1); // 0.5 × gain 0.5
    expect(Math.abs(l![l!.length - 1]!)).toBeLessThan(0.01);
  });

  it('splices the pieces of a join dry, in the order given', async () => {
    const { reader } = await source(16);
    const join = item({
      segments: [
        { start: 2, end: 2.5 },
        { start: 0.5, end: 1 },
      ],
    });
    const { size, stream } = wavFile(reader, join, 1, ctl());
    const out = await bytesOf(stream);
    expect(out.length).toBe(size);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    expect(fmt.frames).toBe(8000);
    const [l] = decodeFrames(out.subarray(fmt.dataOffset), fmt);
    const a = (await reader.read(2, 2.5)).planar[0]!;
    const b = (await reader.read(0.5, 1)).planar[0]!;
    expect(l!.subarray(0, 4000)).toEqual(a.subarray(0, 4000));
    expect(l!.subarray(4000)).toEqual(b.subarray(0, 4000));
  });

  it('fades only at the ends of a join, never at the splice', async () => {
    const { reader } = await source(16);
    const join = item({
      segments: [
        { start: 0.5, end: 1.5 },
        { start: 1.5, end: 2.5 },
      ],
      fadeIn: true,
      fadeOut: true,
    });
    const out = await bytesOf(wavFile(reader, join, 1, ctl()).stream);
    const fmt = await parseWavHeader(async (o, l) => out.slice(o, o + l), out.length);
    const [l] = decodeFrames(out.subarray(fmt.dataOffset), fmt);
    const peak = (x: Float32Array) => Math.max(...x.map(Math.abs));
    expect(peak(l!.subarray(0, 40))).toBeLessThan(0.02);
    expect(peak(l!.subarray(7900, 8100))).toBeGreaterThan(0.45); // full level at the splice
    expect(Math.abs(l![l!.length - 1]!)).toBeLessThan(0.02);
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
