import { memoryReader, synth } from '../test/synth';
import { decodeFrames, parseWavHeader, WavError } from './wav';
import { encodeWav, wavHeader } from './wavWriter';

const ramp = [Float32Array.from([0, 0.5, -0.5, 0.25]), Float32Array.from([1, -1, 0.75, -0.25])];

describe('WAV reading', () => {
  it.each([
    [16, false, 1 / 32768],
    [24, false, 1 / 8388608],
    [32, true, 0],
  ] as const)('round-trips %i-bit (float: %s) audio', async (bitDepth, float, tolerance) => {
    const bytes = encodeWav(ramp, { sampleRate: 48000, bitDepth, float });
    const fmt = await parseWavHeader(memoryReader(bytes), bytes.length);
    expect(fmt).toMatchObject({ channels: 2, sampleRate: 48000, bitsPerSample: bitDepth, frames: 4 });
    expect(fmt.encoding).toBe(float ? 'float' : 'pcm');
    const planar = decodeFrames(bytes.subarray(fmt.dataOffset), fmt);
    planar.forEach((ch, c) => ch.forEach((x, i) => expect(x).toBeCloseTo(ramp[c]![i]!, tolerance ? 4 : 6)));
  });

  it('skips unknown chunks and reads the BWF recording date', async () => {
    const plain = encodeWav(synth([[0.01, 0.5]]), { sampleRate: 8000, bitDepth: 16 });
    const bext = new Uint8Array(8 + 602);
    bext.set(new TextEncoder().encode('bext'), 0);
    new DataView(bext.buffer).setUint32(4, 602, true);
    bext.set(new TextEncoder().encode('2026-12-09'), 8 + 320);
    const junk = new Uint8Array(8 + 3 + 1); // odd size + pad byte
    junk.set(new TextEncoder().encode('JUNK'), 0);
    new DataView(junk.buffer).setUint32(4, 3, true);
    const bytes = new Uint8Array([...plain.subarray(0, 36), ...bext, ...junk, ...plain.subarray(36)]);
    const fmt = await parseWavHeader(memoryReader(bytes), bytes.length);
    expect(fmt.recordedOn).toBe('2026-12-09');
    expect(fmt.frames).toBe(80);
  });

  it('reads RF64 files with the size in ds64', async () => {
    const plain = encodeWav(ramp, { sampleRate: 44100, bitDepth: 24 });
    const ds64 = new Uint8Array(8 + 28);
    ds64.set(new TextEncoder().encode('ds64'), 0);
    const dv = new DataView(ds64.buffer);
    dv.setUint32(4, 28, true);
    dv.setUint32(8 + 8, plain.length - 44, true); // data size (low 32 bits)
    const bytes = new Uint8Array([...plain.subarray(0, 12), ...ds64, ...plain.subarray(12)]);
    bytes.set(new TextEncoder().encode('RF64'), 0);
    new DataView(bytes.buffer).setUint32(4 + 12 + ds64.length + 24 + 4, 0xffffffff, true);
    const fmt = await parseWavHeader(memoryReader(bytes), bytes.length);
    expect(fmt.riff).toBe('RF64');
    expect(fmt.frames).toBe(4);
  });

  it('trusts the file size when the recorder left a wrong data size', async () => {
    const bytes = encodeWav(ramp, { sampleRate: 44100, bitDepth: 16 });
    new DataView(bytes.buffer).setUint32(40, 0, true);
    const fmt = await parseWavHeader(memoryReader(bytes), bytes.length);
    expect(fmt.frames).toBe(4);
  });

  it('rejects files that are not WAV', async () => {
    const bytes = new TextEncoder().encode('ID3 this is an mp3 file');
    await expect(parseWavHeader(memoryReader(bytes), bytes.length)).rejects.toEqual(new WavError('not-wav'));
  });

  it('rejects compressed WAV variants', async () => {
    const bytes = wavHeader(1, 0, { sampleRate: 8000, bitDepth: 16 });
    new DataView(bytes.buffer).setUint16(20, 0x0055, true); // MP3 inside WAV
    await expect(parseWavHeader(memoryReader(bytes), bytes.length)).rejects.toEqual(
      new WavError('unsupported-format'),
    );
  });
});
