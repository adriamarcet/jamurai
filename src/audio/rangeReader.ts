import { ALL_FORMATS, AudioSampleSink, BlobSource, Input, type InputAudioTrack } from 'mediabunny';
import { decodeFrames, parseWavHeader, WavError, type WavFormat } from './wav';
import type { WavWriteFormat } from './wavWriter';

export interface PcmRange {
  sampleRate: number;
  /** Absolute time of the first frame, seconds. */
  start: number;
  planar: Float32Array[];
}

/** Random access to decoded audio of one file. Used for playback and export. */
export interface RangeReader {
  sampleRate: number;
  channels: number;
  /** WAV format that keeps the original quality. */
  writeFormat: WavWriteFormat;
  read(start: number, end: number): Promise<PcmRange>;
  /**
   * Exactly `round(end*sr) - round(start*sr)` frames, in contiguous chunks,
   * decoded in one pass (no seeks between chunks, so no clicks in compressed
   * audio). Gaps are filled with silence.
   */
  stream(start: number, end: number): AsyncGenerator<Float32Array[]>;
  dispose(): void;
}

/** Turns chunks at arbitrary frame offsets into an exact, contiguous run of frames. */
export class Framer {
  private pos: number;
  constructor(
    private readonly channels: number,
    from: number,
    private readonly to: number,
  ) {
    this.pos = from;
  }
  get done() {
    return this.pos >= this.to;
  }
  /** `offset` is the absolute frame of `planar[c][0]`. */
  *push(offset: number, planar: Float32Array[]): Generator<Float32Array[]> {
    const len = planar[0]?.length ?? 0;
    if (offset > this.pos) yield* this.silence(Math.min(offset, this.to) - this.pos);
    const a = Math.max(0, this.pos - offset);
    const b = Math.min(len, this.to - offset);
    if (b > a) {
      yield planar.map((p) => p.subarray(a, b));
      this.pos = offset + b;
    }
  }
  *finish(): Generator<Float32Array[]> {
    if (this.to > this.pos) yield* this.silence(this.to - this.pos);
  }
  private *silence(n: number): Generator<Float32Array[]> {
    for (let left = n; left > 0; ) {
      const k = Math.min(left, 65536);
      yield Array.from({ length: this.channels }, () => new Float32Array(k));
      left -= k;
      this.pos += k;
    }
  }
}

class WavRangeReader implements RangeReader {
  constructor(
    private readonly file: Blob,
    private readonly fmt: WavFormat,
  ) {}
  get sampleRate() {
    return this.fmt.sampleRate;
  }
  get channels() {
    return this.fmt.channels;
  }
  get writeFormat(): WavWriteFormat {
    const { encoding, bitsPerSample, sampleRate } = this.fmt;
    if (encoding === 'float') return { sampleRate, bitDepth: 32, float: true };
    return { sampleRate, bitDepth: bitsPerSample as WavWriteFormat['bitDepth'] };
  }
  async *stream(start: number, end: number): AsyncGenerator<Float32Array[]> {
    const { sampleRate, blockAlign, dataOffset, frames } = this.fmt;
    const from = Math.round(start * sampleRate);
    const to = Math.round(end * sampleRate);
    const framer = new Framer(this.channels, from, to);
    const step = Math.max(1, Math.floor((4 * 1024 * 1024) / blockAlign));
    for (let f = Math.max(0, from); f < Math.min(to, frames); f += step) {
      const g = Math.min(f + step, to, frames);
      const bytes = new Uint8Array(
        await this.file.slice(dataOffset + f * blockAlign, dataOffset + g * blockAlign).arrayBuffer(),
      );
      yield* framer.push(f, decodeFrames(bytes, this.fmt));
    }
    yield* framer.finish();
  }
  async read(start: number, end: number): Promise<PcmRange> {
    const { sampleRate, blockAlign, dataOffset, frames } = this.fmt;
    const f0 = Math.max(0, Math.min(frames, Math.floor(start * sampleRate)));
    const f1 = Math.max(f0, Math.min(frames, Math.ceil(end * sampleRate)));
    const bytes = new Uint8Array(
      await this.file.slice(dataOffset + f0 * blockAlign, dataOffset + f1 * blockAlign).arrayBuffer(),
    );
    return { sampleRate, start: f0 / sampleRate, planar: decodeFrames(bytes, this.fmt) };
  }
  dispose() {}
}

class CompressedRangeReader implements RangeReader {
  private readonly sink: AudioSampleSink;
  constructor(
    private readonly input: Input,
    private readonly track: InputAudioTrack,
  ) {
    this.sink = new AudioSampleSink(track);
  }
  get sampleRate() {
    return this.track.sampleRate;
  }
  get channels() {
    return this.track.numberOfChannels;
  }
  get writeFormat(): WavWriteFormat {
    return { sampleRate: this.sampleRate, bitDepth: 16 };
  }
  async *stream(start: number, end: number): AsyncGenerator<Float32Array[]> {
    const sr = this.sampleRate;
    const framer = new Framer(this.channels, Math.round(start * sr), Math.round(end * sr));
    for await (const s of this.sink.samples(start, end)) {
      const planar = Array.from({ length: this.channels }, (_, c) => {
        const p = new Float32Array(s.numberOfFrames);
        s.copyTo(p, { planeIndex: c, format: 'f32-planar' });
        return p;
      });
      const offset = Math.round(s.timestamp * sr);
      s.close();
      yield* framer.push(offset, planar);
      if (framer.done) break;
    }
    yield* framer.finish();
  }
  async read(start: number, end: number): Promise<PcmRange> {
    const sr = this.sampleRate;
    const frames = Math.max(0, Math.round((end - start) * sr));
    const planar = Array.from({ length: this.channels }, () => new Float32Array(frames));
    for await (const s of this.sink.samples(start, end)) {
      // Position of this decoded chunk inside the requested range.
      const offset = Math.round((s.timestamp - start) * sr);
      const from = Math.max(0, -offset);
      const count = Math.min(s.numberOfFrames - from, frames - Math.max(0, offset));
      if (count > 0) {
        for (let c = 0; c < this.channels; c++) {
          const tmp = new Float32Array(s.numberOfFrames);
          s.copyTo(tmp, { planeIndex: c, format: 'f32-planar' });
          planar[c]!.set(tmp.subarray(from, from + count), Math.max(0, offset));
        }
      }
      s.close();
    }
    return { sampleRate: sr, start, planar };
  }
  dispose() {
    this.input.dispose();
  }
}

export async function openRangeReader(file: Blob): Promise<RangeReader> {
  try {
    const fmt = await parseWavHeader(
      async (o, l) => new Uint8Array(await file.slice(o, o + l).arrayBuffer()),
      file.size,
    );
    return new WavRangeReader(file, fmt);
  } catch (err) {
    if (!(err instanceof WavError) || err.code !== 'not-wav') throw err;
  }
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error('no audio track');
  return new CompressedRangeReader(input, track);
}
