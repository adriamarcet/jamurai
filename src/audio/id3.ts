import { SOFTWARE, type TrackTags } from '../export/tags';

/**
 * An ID3v2.3 tag, the version every player reads (Windows takes the year
 * from `TYER`, which only exists in 2.3). Text is Latin-1 when it fits and
 * UTF-16 with a byte order mark otherwise. No padding, no unsynchronisation.
 */
export function id3v23(tags: TrackTags): Uint8Array<ArrayBuffer> {
  const frames: Uint8Array[] = [];
  const text = (id: string, value: string) => {
    const v = value.trim();
    if (v) frames.push(frame(id, textBody(v)));
  };
  text('TIT2', tags.title);
  text('TPE1', tags.artist);
  text('TPE2', tags.artist);
  text('TALB', tags.album);
  text('TCON', tags.genre);
  const d = tags.date && /^(\d{4})-(\d{2})-(\d{2})$/.exec(tags.date);
  if (d) {
    text('TYER', d[1]!);
    text('TDAT', `${d[3]}${d[2]}`);
  }
  if (tags.track > 0) text('TRCK', tags.total > 0 ? `${tags.track}/${tags.total}` : String(tags.track));
  // Most players read the grouping from TIT1; Apple Music reads it from GRP1.
  text('TIT1', tags.grouping);
  text('GRP1', tags.grouping);
  text('TSSE', SOFTWARE);

  const size = frames.reduce((n, f) => n + f.length, 0);
  const out = new Uint8Array(10 + size);
  out.set([0x49, 0x44, 0x33, 3, 0, 0], 0);
  out.set(synchsafe(size), 6);
  let at = 10;
  for (const f of frames) {
    out.set(f, at);
    at += f.length;
  }
  return out;
}

const fitsLatin1 = (s: string) => [...s].every((ch) => ch.charCodeAt(0) <= 0xff && ch.length === 1);

function textBody(value: string): Uint8Array {
  if (fitsLatin1(value)) {
    const b = new Uint8Array(1 + value.length);
    for (let i = 0; i < value.length; i++) b[1 + i] = value.charCodeAt(i);
    return b; // encoding 0
  }
  const b = new Uint8Array(3 + value.length * 2);
  b.set([1, 0xff, 0xfe]);
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    b[3 + i * 2] = c & 0xff;
    b[4 + i * 2] = c >> 8;
  }
  return b;
}

function frame(id: string, body: Uint8Array): Uint8Array {
  const f = new Uint8Array(10 + body.length);
  for (let i = 0; i < 4; i++) f[i] = id.charCodeAt(i);
  new DataView(f.buffer).setUint32(4, body.length); // plain 32 bit in 2.3
  f.set(body, 10);
  return f;
}

function synchsafe(n: number): number[] {
  return [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
}
