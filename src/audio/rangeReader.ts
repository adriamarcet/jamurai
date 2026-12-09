import { ALL_FORMATS, AudioSampleSink, BlobSource, Input, type InputAudioTrack } from 'mediabunny';
import { decodeFrames, parseWavHeader, WavError, type WavFormat } from './wav';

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
  read(start: number, end: number): Promise<PcmRange>;
  dispose(): void;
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
