import { SOFTWARE, type TrackTags } from '../export/tags';
import { id3v23 } from './id3';

/** Windows-1252 characters outside Latin-1. */
const CP1252: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  ƒ: 0x83,
  '„': 0x84,
  '…': 0x85,
  '†': 0x86,
  '‡': 0x87,
  ˆ: 0x88,
  '‰': 0x89,
  Š: 0x8a,
  '‹': 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '˜': 0x98,
  '™': 0x99,
  š: 0x9a,
  '›': 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

/** Text in Windows-1252: what does not fit loses its accent, or becomes "?". */
export function cp1252(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (CP1252[ch] !== undefined) out.push(CP1252[ch]);
    else {
      const bare = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const b = bare.codePointAt(0) ?? 0;
      out.push(bare.length === 1 && b < 0x80 ? b : 0x3f);
    }
  }
  return out;
}

function chunk(id: string, body: ArrayLike<number>): number[] {
  const size = body.length;
  const out = [...id].map((ch) => ch.charCodeAt(0));
  out.push(size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff);
  for (let i = 0; i < size; i++) out.push(body[i]!);
  if (size % 2) out.push(0);
  return out;
}

/** A RIFF `LIST/INFO` chunk, read by Windows Explorer and foobar2000. */
export function infoChunk(tags: TrackTags): number[] {
  const sub: number[] = [];
  const add = (id: string, value: string) => {
    const v = value.trim();
    if (v) sub.push(...chunk(id, [...cp1252(v), 0]));
  };
  add('INAM', tags.title);
  add('IART', tags.artist);
  add('IPRD', tags.album);
  add('IGNR', tags.genre);
  if (tags.date) add('ICRD', tags.date);
  if (tags.track > 0) add('ITRK', String(tags.track));
  add('ISFT', SOFTWARE);
  return chunk('LIST', [0x49, 0x4e, 0x46, 0x4f, ...sub]);
}

/**
 * What goes after the `data` chunk of a WAV: its pad byte when the audio has
 * an odd length, then `LIST/INFO` and an `id3 ` chunk with the same ID3v2.3
 * tag as the MP3 (foobar2000, VLC, MusicBee, Mp3tag read that one).
 */
export function wavTrailer(tags: TrackTags | undefined, dataBytes: number): Uint8Array<ArrayBuffer> {
  const out: number[] = dataBytes % 2 ? [0] : [];
  if (tags) out.push(...infoChunk(tags), ...chunk('id3 ', id3v23(tags)));
  return new Uint8Array(out);
}
