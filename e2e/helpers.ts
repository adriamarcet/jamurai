/** A stereo 16-bit WAV with tone segments: [seconds, amplitude]. */
export function wavBuffer(segments: Array<[number, number]>, sampleRate = 22050): Buffer {
  const frames = Math.round(segments.reduce((s, [d]) => s + d, 0) * sampleRate);
  const buf = Buffer.alloc(44 + frames * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + frames * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(frames * 4, 40);
  let i = 0;
  for (const [d, amp] of segments) {
    for (let k = 0; k < Math.round(d * sampleRate); k++, i++) {
      const x = Math.round(amp * 32767 * Math.sin((2 * Math.PI * 220 * i) / sampleRate));
      buf.writeInt16LE(x, 44 + i * 4);
      buf.writeInt16LE(x, 46 + i * 4);
    }
  }
  return buf;
}
