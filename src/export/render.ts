import {
  AudioSample,
  AudioSampleSource,
  Mp3OutputFormat,
  Output,
  Quality,
  StreamTarget,
  canEncodeAudio,
  type StreamTargetChunk,
} from 'mediabunny';
import { id3v23 } from '../audio/id3';
import type { RangeReader } from '../audio/rangeReader';
import { wavTrailer } from '../audio/riffInfo';
import { encodeFrames, wavHeader } from '../audio/wavWriter';
import { fadeGain } from '../state/tracks';
import { LoudnessMeter, normalizationGain } from './loudness';
import type { PlanItem } from './naming';

export type Bitrate = 128 | 192 | 320;

export interface RenderOptions {
  format: 'wav' | 'mp3';
  bitrate: Bitrate;
  normalize: boolean;
}

/** Called with the number of audio seconds just processed. */
export type Tick = (sec: number) => void;

export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

export interface Control {
  cancelled: boolean;
  tick: Tick;
  /** Reports an error raised where the ZIP writer might not see it. */
  fail?: (err: unknown) => void;
}

const check = (ctl: Control) => {
  if (ctl.cancelled) throw new Cancelled();
};

export function frameCount(reader: RangeReader, item: PlanItem): number {
  const sr = reader.sampleRate;
  return item.segments.reduce((n, s) => n + Math.round(s.end * sr) - Math.round(s.start * sr), 0);
}

/**
 * The item's audio as it comes from the file: each segment decoded in its
 * own pass (a join is spliced dry, with no gap and no fade at the splice).
 */
async function* source(reader: RangeReader, item: PlanItem): AsyncGenerator<Float32Array[]> {
  for (const s of item.segments) yield* reader.stream(s.start, s.end);
}

/** Loudness-normalisation gain for one track, as a linear factor. */
export async function measureGain(reader: RangeReader, item: PlanItem, ctl: Control): Promise<number> {
  const meter = new LoudnessMeter(reader.sampleRate, reader.channels);
  for await (const chunk of source(reader, item)) {
    check(ctl);
    meter.push(chunk);
    ctl.tick((chunk[0]?.length ?? 0) / reader.sampleRate);
  }
  return 10 ** (normalizationGain(meter.integrated(), meter.peakDb()) / 20);
}

/** The track's audio with gain and fades applied, in chunks. */
export async function* rendered(
  reader: RangeReader,
  item: PlanItem,
  gain: number,
  ctl: Control,
): AsyncGenerator<Float32Array[]> {
  const sr = reader.sampleRate;
  // Fades are at the ends of the whole item, on its own timeline.
  const fade = { start: 0, end: frameCount(reader, item) / sr, fadeIn: item.fadeIn, fadeOut: item.fadeOut };
  let pos = 0;
  const needsFade = item.fadeIn || item.fadeOut;
  for await (const chunk of source(reader, item)) {
    check(ctl);
    const n = chunk[0]?.length ?? 0;
    if (gain !== 1 || needsFade) {
      const out = chunk.map((c) => new Float32Array(c));
      for (let i = 0; i < n; i++) {
        const g = needsFade ? gain * fadeGain(fade, (pos + i) / sr) : gain;
        if (g !== 1) for (const c of out) c[i]! *= g;
      }
      yield out;
    } else yield chunk;
    pos += n;
    ctl.tick(n / sr);
  }
}

/** A WAV file at the source's own quality; its size is known up front. */
export function wavFile(
  reader: RangeReader,
  item: PlanItem,
  gain: number,
  ctl: Control,
): { size: number; stream: ReadableStream<Uint8Array> } {
  const fmt = reader.writeFormat;
  const frames = frameCount(reader, item);
  const dataBytes = frames * reader.channels * (fmt.bitDepth / 8);
  const trailer = wavTrailer(item.tags, dataBytes);
  const header = wavHeader(reader.channels, frames, fmt, trailer.length);
  const it = rendered(reader, item, gain, ctl);
  let headerSent = false;
  return {
    size: header.length + dataBytes + trailer.length,
    stream: new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!headerSent) {
          headerSent = true;
          controller.enqueue(header);
          return;
        }
        try {
          const next = await it.next();
          if (next.done) {
            if (trailer.length) controller.enqueue(trailer);
            controller.close();
          } else controller.enqueue(encodeFrames(next.value, fmt));
        } catch (err) {
          ctl.fail?.(err);
          throw err;
        }
      },
      async cancel() {
        await it.return(undefined);
      },
    }),
  };
}

/** LAME and the browsers' encoders take 1–2 channels at up to 48 kHz. */
function mp3Shape(sampleRate: number, channels: number) {
  const factor = Math.max(1, Math.ceil(sampleRate / 48000));
  return { factor, rate: sampleRate / factor, outChannels: Math.min(2, channels) };
}

/** Downmix to 1–2 channels and decimate by an integer factor (box filter). */
export function shapeForMp3(
  chunk: Float32Array[],
  factor: number,
  outChannels: number,
  carry: Float32Array[],
): { data: Float32Array[]; carry: Float32Array[] } {
  const inCh = chunk.length;
  const mixed = Array.from({ length: outChannels }, (_, o) => {
    const own = chunk.filter((_, c) => (outChannels === 1 ? true : c % 2 === o));
    const len = chunk[0]?.length ?? 0;
    const m = new Float32Array((carry[o]?.length ?? 0) + len);
    if (carry[o]) m.set(carry[o]);
    const base = carry[o]?.length ?? 0;
    for (const c of own) for (let i = 0; i < len; i++) m[base + i]! += c[i]! / own.length;
    return m;
  });
  if (inCh === 0 || factor === 1) return { data: mixed, carry: [] };
  const usable = Math.floor(mixed[0]!.length / factor) * factor;
  const data = mixed.map((m) => {
    const out = new Float32Array(usable / factor);
    for (let i = 0; i < out.length; i++) {
      let s = 0;
      for (let k = 0; k < factor; k++) s += m[i * factor + k]!;
      out[i] = s / factor;
    }
    return out;
  });
  return { data, carry: mixed.map((m) => m.slice(usable)) };
}

let lameReady: Promise<void> | null = null;
async function ensureMp3Encoder() {
  lameReady ??= (async () => {
    if (await canEncodeAudio('mp3')) return;
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder');
    registerMp3Encoder();
  })();
  return lameReady;
}

/**
 * An MP3 file (CBR, no Xing header so it can be written straight through),
 * with the ID3v2.3 tag in front. mediabunny's own tag would be 2.4.
 */
export function mp3File(
  reader: RangeReader,
  item: PlanItem,
  gain: number,
  bitrate: Bitrate,
  ctl: Control,
): ReadableStream<Uint8Array> {
  const { factor, rate, outChannels } = mp3Shape(reader.sampleRate, reader.channels);
  let expected = 0;
  const pipe = new TransformStream<StreamTargetChunk, Uint8Array>({
    start(controller) {
      if (item.tags) controller.enqueue(id3v23(item.tags));
    },
    transform(chunk, controller) {
      if (chunk.position !== expected) throw new Error(`MP3 writer jumped to ${chunk.position}`);
      expected += chunk.data.length;
      controller.enqueue(chunk.data);
    },
  });
  void (async () => {
    try {
      await ensureMp3Encoder();
      const output = new Output({
        format: new Mp3OutputFormat({ xingHeader: false }),
        target: new StreamTarget(pipe.writable),
      });
      const source = new AudioSampleSource({ codec: 'mp3', quality: new Quality({ bitrate: bitrate * 1000 }) });
      output.addAudioTrack(source);
      await output.start();
      let carry: Float32Array[] = [];
      let written = 0;
      for await (const chunk of rendered(reader, item, gain, ctl)) {
        const shaped = shapeForMp3(chunk, factor, outChannels, carry);
        carry = shaped.carry;
        const n = shaped.data[0]?.length ?? 0;
        if (!n) continue;
        const data = new Float32Array(n * outChannels);
        shaped.data.forEach((c, i) => data.set(c, i * n));
        const sample = new AudioSample({
          data,
          format: 'f32-planar',
          numberOfChannels: outChannels,
          sampleRate: rate,
          timestamp: written / rate,
        });
        await source.add(sample);
        sample.close();
        written += n;
      }
      source.close();
      await output.finalize();
    } catch (err) {
      ctl.fail?.(err);
      await pipe.writable.abort(err).catch(() => {});
    }
  })();
  return pipe.readable;
}

/** Rough size for the preview, in bytes. */
export function estimateSize(
  seconds: number,
  opts: RenderOptions,
  wav: { sampleRate: number; channels: number; bitDepth: number },
): number {
  if (opts.format === 'mp3') return (seconds * opts.bitrate * 1000) / 8;
  return 44 + seconds * wav.sampleRate * wav.channels * (wav.bitDepth / 8);
}
