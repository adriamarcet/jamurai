import type { Envelope } from './types';

export const WINDOW_SEC = 0.05;
export const PEAK_SEC = 0.01;
const SILENT_DB = -120;

/**
 * Streaming analysis: feed planar PCM blocks of any size, get back the
 * per-window loudness (RMS of the loudest channel) and waveform peaks.
 * Memory depends on the duration, not on the sample rate or bit depth.
 */
export class EnvelopeBuilder {
  private readonly windowFrames: number;
  private readonly peakFrames: number;
  private readonly sumSq: Float64Array;
  private inWindow = 0;
  private inPeak = 0;
  private curMin = Infinity;
  private curMax = -Infinity;
  private rms: number[] = [];
  private mins: number[] = [];
  private maxs: number[] = [];
  private frames = 0;

  constructor(
    private readonly sampleRate: number,
    private readonly channels: number,
  ) {
    this.windowFrames = Math.max(1, Math.round(sampleRate * WINDOW_SEC));
    this.peakFrames = Math.max(1, Math.round(sampleRate * PEAK_SEC));
    this.sumSq = new Float64Array(channels);
  }

  push(planar: Float32Array[]): void {
    const n = planar[0]?.length ?? 0;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < this.channels; c++) {
        const x = planar[c]![i]!;
        this.sumSq[c]! += x * x;
        if (x < this.curMin) this.curMin = x;
        if (x > this.curMax) this.curMax = x;
      }
      if (++this.inWindow === this.windowFrames) this.closeWindow();
      if (++this.inPeak === this.peakFrames) this.closePeak();
    }
    this.frames += n;
  }

  private closeWindow() {
    let loudest = 0;
    for (let c = 0; c < this.channels; c++) {
      loudest = Math.max(loudest, this.sumSq[c]! / this.inWindow);
      this.sumSq[c] = 0;
    }
    this.rms.push(loudest > 0 ? Math.max(SILENT_DB, 10 * Math.log10(loudest)) : SILENT_DB);
    this.inWindow = 0;
  }

  private closePeak() {
    this.mins.push(this.curMin);
    this.maxs.push(this.curMax);
    this.curMin = Infinity;
    this.curMax = -Infinity;
    this.inPeak = 0;
  }

  finish(): Envelope {
    if (this.inWindow > 0) this.closeWindow();
    if (this.inPeak > 0) this.closePeak();
    return {
      rmsDb: Float32Array.from(this.rms),
      windowSec: this.windowFrames / this.sampleRate,
      peakMin: Float32Array.from(this.mins),
      peakMax: Float32Array.from(this.maxs),
      peakSec: this.peakFrames / this.sampleRate,
      durationSec: this.frames / this.sampleRate,
    };
  }
}
