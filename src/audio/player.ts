import type { DecodeClient } from './decodeClient';
import { fadeGain } from '../state/tracks';

export interface PlayRegion {
  start: number;
  end: number;
  fadeIn: boolean;
  fadeOut: boolean;
}

const CHUNK_SEC = 4;
const LOOKAHEAD_SEC = 8;

interface Segment {
  ctxStart: number;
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
  private segments: Segment[] = [];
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

  play(region: PlayRegion, from: number, onEnd: () => void): void {
    this.stop();
    const token = ++this.token;
    const ctx = this.context();
    this.from = Math.max(region.start, Math.min(from, region.end));
    let t = this.from;
    let at = ctx.currentTime + 0.05;

    const pump = async () => {
      while (token === this.token && t < region.end - 1e-3) {
        if (at - ctx.currentTime > LOOKAHEAD_SEC) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        const range = await this.decoder.read(t, Math.min(region.end, t + CHUNK_SEC)).catch(() => null);
        if (token !== this.token) return;
        if (!range || range.planar[0]!.length === 0) break;
        const frames = range.planar[0]!.length;
        const buf = ctx.createBuffer(range.planar.length, frames, range.sampleRate);
        range.planar.forEach((ch, c) => {
          if (region.fadeIn || region.fadeOut) {
            for (let i = 0; i < frames; i++) ch[i]! *= fadeGain(region, range.start + i / range.sampleRate);
          }
          buf.copyToChannel(ch as Float32Array<ArrayBuffer>, c);
        });
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        at = Math.max(at, ctx.currentTime + 0.02);
        src.start(at);
        this.sources.push(src);
        this.segments.push({ ctxStart: at, pos: range.start, dur: buf.duration });
        src.onended = () => {
          this.sources = this.sources.filter((s) => s !== src);
          if (token === this.token && this.sources.length === 0 && t >= region.end - 1e-3) {
            this.token++;
            onEnd();
          }
        };
        at += buf.duration;
        t = range.start + buf.duration;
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
