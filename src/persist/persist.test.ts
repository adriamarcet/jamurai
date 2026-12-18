import 'fake-indexeddb/auto';
import { DEFAULT_SETTINGS } from '../audio/silence';
import { fromDetected, link, rename, toggleFavorite } from '../state/tracks';
import { deleteSession, getAnalysis, getSession, listSessions, MAX_SESSIONS, saveAnalysis, saveSession } from './db';
import { fingerprint } from './fingerprint';
import { parseJamurai, SESSION_VERSION, SessionDocParseError, toJamurai, type SessionDoc } from './sessionDoc';

function doc(id = 'abc', savedAt = 1): SessionDoc {
  let tracks = fromDetected([
    { start: 1, end: 60, short: false },
    { start: 62, end: 64, short: true },
    { start: 70, end: 200, short: false },
  ]);
  tracks = rename(tracks, tracks[0]!.id, 'Ruta 66');
  tracks = toggleFavorite(tracks, tracks[2]!.id);
  return {
    format: 'jamurai',
    version: SESSION_VERSION,
    audio: { name: 'ensayo.12.dic.wav', size: 1000, fingerprint: id, durationSec: 210 },
    settings: { ...DEFAULT_SETTINGS, thresholdDb: -35 },
    tracks,
    songs: [],
    exportDate: '2026-12-09',
    exportAlbum: 'Ensayo con Ana',
    savedAt,
  };
}

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof SessionDocParseError ? e.code : 'other';
  }
  return 'none';
};

describe('.jamurai', () => {
  it('round-trips names, favorites, cuts, removed tracks and settings', () => {
    const d = doc();
    expect(parseJamurai(toJamurai(d))).toEqual(d);
  });

  it('reads files without an album as the default album', () => {
    const old: Partial<ReturnType<typeof doc>> = doc();
    delete old.exportAlbum;
    expect(parseJamurai(JSON.stringify(old)).exportAlbum).toBeNull();
  });

  it('keeps joins (links between tracks)', () => {
    const d = doc();
    d.tracks = link(d.tracks, d.tracks[2]!.id, d.tracks[0]!.id)!;
    const back = parseJamurai(toJamurai(d));
    expect(back.tracks.find((t) => t.start === 70)!.next).toBe(d.tracks[0]!.id);
  });

  it('keeps the songs in creation order, and rebuilds them from the tags when missing', () => {
    const d = doc();
    d.tracks[0] = { ...d.tracks[0]!, tag: 'Ruta 66' };
    d.songs = ['Intro', 'Ruta 66'];
    expect(parseJamurai(toJamurai(d)).songs).toEqual(['Intro', 'Ruta 66']);
    const raw = JSON.parse(toJamurai(d));
    delete raw.songs;
    expect(parseJamurai(JSON.stringify(raw)).songs).toEqual(['Ruta 66']);
  });

  it('reads version 1 files: tracks without links', () => {
    const raw = JSON.parse(toJamurai(doc()));
    raw.version = 1;
    for (const t of raw.tracks) delete t.next;
    const back = parseJamurai(JSON.stringify(raw));
    expect(back.version).toBe(SESSION_VERSION);
    expect(back.tracks.every((t) => t.next === null)).toBe(true);
  });

  it('never contains audio, only metadata', () => {
    expect(toJamurai(doc()).length).toBeLessThan(5000);
  });

  it('rejects other files and newer versions with a reason', () => {
    expect(code(() => parseJamurai('RIFF....WAVE'))).toBe('not-jamurai');
    expect(code(() => parseJamurai('{"format":"other"}'))).toBe('not-jamurai');
    expect(code(() => parseJamurai(JSON.stringify({ ...doc(), version: 99 })))).toBe('newer-version');
    expect(code(() => parseJamurai(JSON.stringify({ ...doc(), tracks: [{ start: 'x' }] })))).toBe('invalid');
  });

  it('cleans what it cannot trust: out-of-range cuts and settings, duplicate ids', () => {
    const d = doc();
    const raw = JSON.parse(toJamurai(d));
    raw.tracks[2].end = 9999;
    raw.tracks[1].id = raw.tracks[0].id;
    raw.settings.thresholdDb = -500;
    const parsed = parseJamurai(JSON.stringify(raw));
    expect(parsed.tracks[2]!.end).toBe(210);
    expect(new Set(parsed.tracks.map((t) => t.id)).size).toBe(3);
    expect(parsed.settings.thresholdDb).toBe(-60);
  });
});

describe('fingerprint', () => {
  it('is the same for the same bytes and changes with any edge byte', async () => {
    const bytes = new Uint8Array(3 * 1024 * 1024).map((_, i) => i % 251);
    const a = await fingerprint(new Blob([bytes]));
    expect(await fingerprint(new Blob([bytes.slice()]))).toBe(a);
    const changed = bytes.slice();
    changed[changed.length - 1] = 7;
    expect(await fingerprint(new Blob([changed]))).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('stored sessions', () => {
  it('saves, lists most recent first, keeps the analysis apart and deletes', async () => {
    await saveSession(doc('one', 10));
    await saveSession(doc('two', 20));
    await saveAnalysis('two', {
      info: { durationSec: 210 } as never,
      envelope: { rmsDb: new Float32Array([1, 2]) } as never,
    });
    const list = await listSessions();
    expect(list.map((s) => s.id).slice(0, 2)).toEqual(['two', 'one']);
    expect(list[0]).toMatchObject({ name: 'ensayo.12.dic.wav', trackCount: 2 });
    expect((await getSession('one'))?.tracks[0]?.name).toBe('Ruta 66');
    expect(Array.from((await getAnalysis('two'))!.envelope.rmsDb)).toEqual([1, 2]);
    await deleteSession('two');
    expect(await getAnalysis('two')).toBeUndefined();
  });

  it(`keeps at most ${MAX_SESSIONS} rehearsals`, async () => {
    for (let i = 0; i < MAX_SESSIONS + 3; i++) await saveSession(doc(`s${i}`, 100 + i));
    const list = await listSessions();
    expect(list).toHaveLength(MAX_SESSIONS);
    expect(list.at(-1)!.id).toBe('s3');
  });
});
