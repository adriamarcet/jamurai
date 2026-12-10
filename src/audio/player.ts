import type { DecodeClient } from './decodeClient';
import { fadeGain } from '../state/tracks';

/** A track or a join: its segments play one after the other, with dry splices. */
export interface PlayRegion {
  segments: { start: number; end: number }[];
  fadeIn: boolean;
  fadeOut: boolean;
}

const CHUNK_SEC = 4;
const LOOKAHEAD_SEC = 8;

interface Scheduled {
  ctxStart: number;
  /** Seconds from the start of the region. */
  pos: number;
  dur: number;
}

/**
 * Streams a region of the recording through Web Audio in small decoded
 * chunks, so a 10-minute track never sits whole in memory.
 */
export class Player {
  private ctx: AudioContext | null = null;
  private token = 0;
  private sources: AudioBufferSourceNode[] = [];
  private segments: Scheduled[] = [];
  private from = 0;

  constructor(private readonly decoder: DecodeClient) {}

  private context(): AudioContext {
    this.ctx ??= new AudioContext({ latencyHint: 'playback' });
    void this.ctx.resume();
    return this.ctx;
  }

  get position(): number {
    const now = this.ctx?.currentTime ?? 0;
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const s = this.segments[i]!;
      if (now >= s.ctxStart) return s.pos + Math.min(s.dur, now - s.ctxStart);
    }
    return this.from;
  }

  /** `from` and `position` count seconds from the start of the region. */
  play(region: PlayRegion, from: number, onEnd: () => void): void {
    this.stop();
    const token = ++this.token;
    const ctx = this.context();
    const total = region.segments.reduce((s, r) => s + r.end - r.start, 0);
    const fade = { start: 0, end: total, fadeIn: region.fadeIn, fadeOut: region.fadeOut };
    this.from = Math.max(0, Math.min(from, total));
    let t = this.from;
    let at = ctx.currentTime + 0.05;

    const pump = async () => {
      while (token === this.token && t < total - 1e-3) {
        if (at - ctx.currentTime > LOOKAHEAD_SEC) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        let acc = 0;
        let i = 0;
        while (
          i < region.segments.length - 1 &&
          t >= acc + region.segments[i]!.end - region.segments[i]!.start - 1e-6
        ) {
          acc += region.segments[i]!.end - region.segments[i]!.start;
          i++;
        }
        const seg = region.segments[i]!;
        const segEnd = acc + seg.end - seg.start;
        const a = seg.start + (t - acc);
        const range = await this.decoder.read(a, Math.min(seg.end, a + CHUNK_SEC)).catch(() => null);
        if (token !== this.token) return;
        if (!range || range.planar[0]!.length === 0) {
          // Nothing left in this segment: go on with the next one.
          if (i === region.segments.length - 1) break;
          t = segEnd;
          continue;
        }
        // The decoder may start a frame early and end a frame late: keep to the segment.
        const skip = Math.max(0, Math.round((seg.start - range.start) * range.sampleRate));
        const frames = Math.min(
          range.planar[0]!.length - skip,
          Math.max(1, Math.round((seg.end - Math.max(range.start, seg.start)) * range.sampleRate)),
        );
        if (frames <= 0) {
          t = segEnd;
          continue;
        }
        const local = acc + (Math.max(range.start, seg.start) - seg.start);
        const buf = ctx.createBuffer(range.planar.length, frames, range.sampleRate);
        range.planar.forEach((full, c) => {
          const ch = full.subarray(skip, skip + frames);
          if (region.fadeIn || region.fadeOut) {
            for (let k = 0; k < frames; k++) ch[k]! *= fadeGain(fade, local + k / range.sampleRate);
          }
          buf.copyToChannel(ch as Float32Array<ArrayBuffer>, c);
        });
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        at = Math.max(at, ctx.currentTime + 0.02);
        src.start(at);
        this.sources.push(src);
        this.segments.push({ ctxStart: at, pos: local, dur: buf.duration });
        src.onended = () => {
          this.sources = this.sources.filter((s) => s !== src);
          if (token === this.token && this.sources.length === 0 && t >= total - 1e-3) {
            this.token++;
            onEnd();
          }
        };
        at += buf.duration;
        t = Math.min(segEnd, local + buf.duration);
        if (segEnd - t < 1e-4) t = segEnd;
      }
    };
    void pump();
  }

  stop(): void {
    this.token++;
    this.sources.forEach((s) => {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* not started yet */
      }
    });
    this.sources = [];
    this.segments = [];
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
