import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import type { TrackTags } from '../export/tags';
import { id3v23 } from './id3';
import { cp1252, infoChunk } from './riffInfo';

const tags: TrackTags = {
  title: 'Canción lenta',
  artist: 'Los Jamurai',
  album: 'Ensayo 2026-12-18',
  genre: 'Rock',
  date: '2026-12-18',
  track: 3,
  total: 12,
  grouping: 'Ruta 66 ♪',
};

const latin1 = (b: Uint8Array) => String.fromCharCode(...b);

/** Frame id → raw body, from an ID3v2.3 tag. */
function frames(tag: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const dv = new DataView(tag.buffer, tag.byteOffset);
  let at = 10;
  while (at < tag.length) {
    const id = latin1(tag.subarray(at, at + 4));
    const size = dv.getUint32(at + 4);
    out.set(id, tag.subarray(at + 10, at + 10 + size));
    at += 10 + size;
  }
  return out;
}

/** A few silent MPEG-1 Layer III frames (128 kbps, 44.1 kHz, 417 bytes each). */
function silentMp3(count = 20): Uint8Array {
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const out = new Uint8Array(frame.length * count);
  for (let i = 0; i < count; i++) out.set(frame, i * frame.length);
  return out;
}

describe('ID3v2.3', () => {
  it('writes a 2.3 header with a synchsafe size', () => {
    const tag = id3v23(tags);
    expect(latin1(tag.subarray(0, 3))).toBe('ID3');
    expect([tag[3], tag[4], tag[5]]).toEqual([3, 0, 0]);
    const size = (tag[6]! << 21) | (tag[7]! << 14) | (tag[8]! << 7) | tag[9]!;
    expect(size).toBe(tag.length - 10);
  });

  it('uses Latin-1 when the text fits and UTF-16 otherwise', () => {
    const f = frames(id3v23(tags));
    expect(latin1(f.get('TIT2')!)).toBe('\0Canción lenta');
    const grp = f.get('TIT1')!;
    expect([...grp.subarray(0, 3)]).toEqual([1, 0xff, 0xfe]);
    expect(new TextDecoder('utf-16le').decode(grp.subarray(3))).toBe('Ruta 66 ♪');
  });

  it('writes year, day-month, track/total, album artist and software', () => {
    const f = frames(id3v23(tags));
    const text = (id: string) => latin1(f.get(id)!.subarray(1));
    expect(text('TYER')).toBe('2026');
    expect(text('TDAT')).toBe('1812');
    expect(text('TRCK')).toBe('3/12');
    expect(text('TPE2')).toBe('Los Jamurai');
    expect(text('TSSE')).toBe('Jamurai');
    expect(f.has('GRP1')).toBe(true);
  });

  it('leaves out empty fields', () => {
    const f = frames(id3v23({ ...tags, artist: '', genre: ' ', grouping: '', date: null }));
    for (const id of ['TPE1', 'TPE2', 'TCON', 'TIT1', 'GRP1', 'TYER', 'TDAT']) expect(f.has(id)).toBe(false);
  });

  it('is read back by mediabunny in front of an MP3', async () => {
    const tag = id3v23(tags);
    const file = new Uint8Array(tag.length + 417 * 20);
    file.set(tag);
    file.set(silentMp3(), tag.length);
    const input = new Input({ source: new BufferSource(file), formats: ALL_FORMATS });
    const read = await input.getMetadataTags();
    expect(read).toMatchObject({
      title: 'Canción lenta',
      artist: 'Los Jamurai',
      albumArtist: 'Los Jamurai',
      album: 'Ensayo 2026-12-18',
      genre: 'Rock',
      trackNumber: 3,
      tracksTotal: 12,
    });
    expect(read.date?.getUTCFullYear()).toBe(2026);
  });
});

describe('RIFF INFO', () => {
  it('encodes Windows-1252 and loses only what does not fit', () => {
    expect(cp1252('Canción €')).toEqual(
      [...'Canci', 0xf3, ...'n ', 0x80].map((c) => (typeof c === 'number' ? c : c.charCodeAt(0))),
    );
    expect(cp1252('Ćmok ♪')).toEqual([...'Cmok ?'].map((c) => c.charCodeAt(0)));
  });

  it('keeps every subchunk even-sized inside LIST/INFO', () => {
    const b = new Uint8Array(infoChunk(tags));
    const dv = new DataView(b.buffer);
    expect(latin1(b.subarray(0, 4))).toBe('LIST');
    expect(dv.getUint32(4, true)).toBe(b.length - 8);
    expect(latin1(b.subarray(8, 12))).toBe('INFO');
    let at = 12;
    const seen: string[] = [];
    while (at < b.length) {
      seen.push(latin1(b.subarray(at, at + 4)));
      at += 8 + dv.getUint32(at + 4, true);
      at += at % 2;
    }
    expect(at).toBe(b.length);
    expect(seen).toEqual(['INAM', 'IART', 'IPRD', 'IGNR', 'ICRD', 'ITRK', 'ISFT']);
  });
});
