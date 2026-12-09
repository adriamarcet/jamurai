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

/** Entries of a ZIP (stored or not, no ZIP64): name → bytes as stored. */
export function readZip(zip: Buffer): Map<string, Buffer> {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip');
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    out.set(name, zip.subarray(data, data + size));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Duration in seconds of a canonical 44-byte-header WAV. */
export function wavSeconds(wav: Buffer): number {
  return wav.readUInt32LE(40) / wav.readUInt32LE(28);
}
