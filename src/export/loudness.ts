/**
 * Integrated loudness (ITU-R BS.1770-4 / EBU R128) and sample peak,
 * measured in a streaming way: memory grows by one number per 100 ms.
 */

export const TARGET_LUFS = -16;
export const PEAK_CEILING_DB = -1;

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** K-weighting for any sample rate (same derivation as libebur128). */
export function kWeighting(fs: number): [Biquad, Biquad] {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const highPass: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, highPass];
}

export class LoudnessMeter {
  private readonly filters: [Biquad, Biquad];
  /** Filter state per channel: x1, x2, y1, y2 for each of the two stages. */
  private readonly state: Float64Array[];
  private readonly subLen: number;
  private subFill = 0;
  private subSum = 0;
  private readonly subs: number[] = [];
  private peak = 0;

  constructor(
    sampleRate: number,
    private readonly channels: number,
  ) {
    this.filters = kWeighting(sampleRate);
    this.state = Array.from({ length: channels }, () => new Float64Array(8));
    this.subLen = Math.round(sampleRate * 0.1);
  }

  push(planar: Float32Array[]): void {
    const frames = planar[0]?.length ?? 0;
    const [s1, s2] = this.filters;
    let i = 0;
    while (i < frames) {
      const n = Math.min(frames - i, this.subLen - this.subFill);
      for (let c = 0; c < this.channels; c++) {
        const x = planar[c]!;
        const st = this.state[c]!;
        let [x1, x2, y1, y2, u1, u2, v1, v2] = st as unknown as number[];
        let sum = 0;
        for (let k = i; k < i + n; k++) {
          const v = x[k]!;
          const a = v < 0 ? -v : v;
          if (a > this.peak) this.peak = a;
          const y = s1.b0 * v + s1.b1 * x1! + s1.b2 * x2! - s1.a1 * y1! - s1.a2 * y2!;
          x2 = x1;
          x1 = v;
          y2 = y1;
          y1 = y;
          const z = s2.b0 * y + s2.b1 * u1! + s2.b2 * u2! - s2.a1 * v1! - s2.a2 * v2!;
          u2 = u1;
          u1 = y;
          v2 = v1;
          v1 = z;
          sum += z * z;
        }
        st.set([x1!, x2!, y1!, y2!, u1!, u2!, v1!, v2!]);
        this.subSum += sum;
      }
      this.subFill += n;
      i += n;
      if (this.subFill === this.subLen) {
        this.subs.push(this.subSum / this.subLen);
        this.subSum = 0;
        this.subFill = 0;
      }
    }
  }

  /** Integrated loudness in LUFS, or -Infinity for silence / under 400 ms. */
  integrated(): number {
    const blocks: number[] = [];
    for (let i = 3; i < this.subs.length; i++) {
      blocks.push((this.subs[i]! + this.subs[i - 1]! + this.subs[i - 2]! + this.subs[i - 3]!) / 4);
    }
    const lufs = (e: number) => -0.691 + 10 * Math.log10(e);
    const abs = blocks.filter((e) => lufs(e) > -70);
    if (!abs.length) return -Infinity;
    const relGate = lufs(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
    const rel = abs.filter((e) => lufs(e) > relGate);
    return lufs(rel.reduce((a, b) => a + b, 0) / rel.length);
  }

  /** Sample peak in dBFS. */
  peakDb(): number {
    return 20 * Math.log10(this.peak);
  }
}

/**
 * Gain (dB) that brings a track to the target loudness without its peak
 * going over the ceiling. No limiter: if the peak wins, the track ends up
 * quieter than the target.
 */
export function normalizationGain(lufs: number, peakDb: number): number {
  if (!Number.isFinite(lufs) || !Number.isFinite(peakDb)) return 0;
  return Math.min(TARGET_LUFS - lufs, PEAK_CEILING_DB - peakDb);
}
