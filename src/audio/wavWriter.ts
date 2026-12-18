export interface WavWriteFormat {
  sampleRate: number;
  bitDepth: 8 | 16 | 24 | 32;
  float?: boolean;
}

/** Build a canonical RIFF/WAVE header for `frames` frames. */
/** `trailerBytes`: chunks written after `data` (its pad byte, tags), counted in the RIFF size. */
export function wavHeader(
  channels: number,
  frames: number,
  f: WavWriteFormat,
  trailerBytes = 0,
): Uint8Array<ArrayBuffer> {
  const bytesPerSample = f.bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const dataBytes = frames * blockAlign;
  const h = new DataView(new ArrayBuffer(44));
  const tag = (at: number, s: string) => [...s].forEach((ch, i) => h.setUint8(at + i, ch.charCodeAt(0)));
  tag(0, 'RIFF');
  h.setUint32(4, 36 + dataBytes + trailerBytes, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, f.float ? 3 : 1, true);
  h.setUint16(22, channels, true);
  h.setUint32(24, f.sampleRate, true);
  h.setUint32(28, f.sampleRate * blockAlign, true);
  h.setUint16(32, blockAlign, true);
  h.setUint16(34, f.bitDepth, true);
  tag(36, 'data');
  h.setUint32(40, dataBytes, true);
  return new Uint8Array(h.buffer);
}

/** Interleave planar float samples into WAV sample bytes (clipped to [-1, 1]). */
export function encodeFrames(planar: Float32Array[], f: WavWriteFormat): Uint8Array<ArrayBuffer> {
  const channels = planar.length;
  const frames = planar[0]?.length ?? 0;
  const step = f.bitDepth / 8;
  const out = new DataView(new ArrayBuffer(frames * channels * step));
  let p = 0;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++, p += step) {
      const x = Math.max(-1, Math.min(1, planar[c]![i]!));
      if (f.float) out.setFloat32(p, x, true);
      else if (f.bitDepth === 16) out.setInt16(p, Math.round(x < 0 ? x * 32768 : x * 32767), true);
      else if (f.bitDepth === 24) {
        const n = Math.round(x < 0 ? x * 8388608 : x * 8388607);
        out.setUint8(p, n & 0xff);
        out.setUint8(p + 1, (n >> 8) & 0xff);
        out.setInt8(p + 2, n >> 16);
      } else if (f.bitDepth === 32) out.setInt32(p, Math.round(x < 0 ? x * 2147483648 : x * 2147483647), true);
      else out.setUint8(p, Math.round(x * 127 + 128));
    }
  }
  return new Uint8Array(out.buffer);
}

export function encodeWav(planar: Float32Array[], f: WavWriteFormat): Uint8Array<ArrayBuffer> {
  const body = encodeFrames(planar, f);
  const head = wavHeader(planar.length, planar[0]?.length ?? 0, f);
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}
