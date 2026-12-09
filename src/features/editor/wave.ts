import type { Envelope } from '../../audio/types';

export interface WaveColors {
  wave: string;
  waveDim: string;
}

/** Scale so the loudest peak of the whole rehearsal fills the height. */
export function peakScale(env: Envelope): number {
  let m = 0;
  for (let i = 0; i < env.peakMax.length; i++) m = Math.max(m, env.peakMax[i]!, -env.peakMin[i]!);
  return 1 / Math.max(m, 0.05);
}

/**
 * Draw the waveform between t0 and t1 (seconds) as one vertical bar per
 * device pixel. Outside `keep` it uses the dimmed colour.
 */
export function drawWave(
  ctx: CanvasRenderingContext2D,
  env: Envelope,
  scale: number,
  t0: number,
  t1: number,
  width: number,
  height: number,
  colors: WaveColors,
  keep?: { start: number; end: number },
) {
  const mid = height / 2;
  const secPerPx = (t1 - t0) / width;
  const n = env.peakMax.length;
  for (let x = 0; x < width; x++) {
    const ta = t0 + x * secPerPx;
    const tb = ta + secPerPx;
    let i0 = Math.floor(ta / env.peakSec);
    let i1 = Math.ceil(tb / env.peakSec);
    if (i1 <= i0) i1 = i0 + 1;
    i0 = Math.max(0, i0);
    i1 = Math.min(n, i1);
    if (i0 >= i1) continue;
    let lo = 0;
    let hi = 0;
    for (let i = i0; i < i1; i++) {
      lo = Math.min(lo, env.peakMin[i]!);
      hi = Math.max(hi, env.peakMax[i]!);
    }
    const yTop = mid - Math.min(1, hi * scale) * mid;
    const yBot = mid - Math.max(-1, lo * scale) * mid;
    const inside = !keep || (tb > keep.start && ta < keep.end);
    ctx.fillStyle = inside ? colors.wave : colors.waveDim;
    ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
  }
}

export const timeToX = (t: number, t0: number, t1: number, width: number) => ((t - t0) / (t1 - t0)) * width;
export const xToTime = (x: number, t0: number, t1: number, width: number) => t0 + (x / width) * (t1 - t0);
