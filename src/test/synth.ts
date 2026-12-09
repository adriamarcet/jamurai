/** Synthetic rehearsal: a list of [seconds, amplitude] segments of a 220 Hz tone. */
export function synth(
  segments: Array<[seconds: number, amplitude: number]>,
  sampleRate = 8000,
  channels = 2,
): Float32Array[] {
  const total = Math.round(segments.reduce((s, [d]) => s + d, 0) * sampleRate);
  const out = Array.from({ length: channels }, () => new Float32Array(total));
  let i = 0;
  for (const [d, amp] of segments) {
    const n = Math.round(d * sampleRate);
    for (let k = 0; k < n; k++, i++) {
      const x = amp * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
      for (let c = 0; c < channels; c++) out[c]![i] = x;
    }
  }
  return out;
}

export function memoryReader(bytes: Uint8Array) {
  return async (offset: number, length: number) => bytes.subarray(offset, Math.min(bytes.length, offset + length));
}
