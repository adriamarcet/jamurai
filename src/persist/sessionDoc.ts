import { DEFAULT_SETTINGS, SETTING_LIMITS, sanitizeSetting } from '../audio/silence';
import type { CutSettings } from '../audio/types';
import { normalizeTags } from '../state/tags';
import { heads, newId, sanitizeLinks, type Track } from '../state/tracks';

/**
 * 2: tracks have `next` (joins of any tracks). Version 1 files are read as
 * tracks without links (their joins were already one continuous track).
 */
export const SESSION_VERSION = 2;

/** Everything needed to pick up a rehearsal again. Never the audio. */
export interface SessionDoc {
  format: 'jamurai';
  version: number;
  audio: {
    name: string;
    size: number;
    fingerprint: string;
    durationSec: number;
  };
  settings: CutSettings;
  tracks: Track[];
  /**
   * Tags of the rehearsal in creation order (gives each its colour). Called
   * "songs" in the format for compatibility; missing in older files: taken
   * from the tracks.
   */
  songs: string[];
  /** Date for file names, if the person changed it. */
  exportDate: string | null;
  /** Album for the files' tags, if the person changed it. Optional: older files have none. */
  exportAlbum?: string | null;
  savedAt: number;
}

export type SessionDocError = 'not-jamurai' | 'newer-version' | 'invalid';

export class SessionDocParseError extends Error {
  constructor(readonly code: SessionDocError) {
    super(code);
  }
}

export function toJamurai(doc: SessionDoc): string {
  return JSON.stringify(doc, null, 2);
}

export function jamuraiFileName(doc: SessionDoc): string {
  return `${doc.audio.name.replace(/\.[^.]*$/, '')}.jamurai`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

function parseTrack(v: unknown, durationSec: number): Track {
  if (!isObj(v) || ![v.start, v.end, v.origStart, v.origEnd].every(num)) throw new SessionDocParseError('invalid');
  const clamp = (x: number) => Math.max(0, Math.min(durationSec, x));
  const start = clamp(v.start as number);
  const end = clamp(v.end as number);
  if (end <= start) throw new SessionDocParseError('invalid');
  const removed = v.removed === 'user' || v.removed === 'short' ? v.removed : null;
  return {
    id: typeof v.id === 'string' && v.id ? v.id : newId(),
    start,
    end,
    origStart: clamp(v.origStart as number),
    origEnd: clamp(v.origEnd as number),
    name: typeof v.name === 'string' ? v.name.slice(0, 200) : '',
    tag: typeof v.tag === 'string' && v.tag ? v.tag.slice(0, 200) : null,
    favorite: v.favorite === true,
    fadeIn: v.fadeIn === true,
    fadeOut: v.fadeOut === true,
    removed,
    next: typeof v.next === 'string' && v.next ? v.next : null,
  };
}

/** Reads a `.jamurai` file (or a stored session), checking every field. */
export function parseJamurai(text: string): SessionDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SessionDocParseError('not-jamurai');
  }
  if (!isObj(raw) || raw.format !== 'jamurai') throw new SessionDocParseError('not-jamurai');
  if (!num(raw.version)) throw new SessionDocParseError('invalid');
  if ((raw.version as number) > SESSION_VERSION) throw new SessionDocParseError('newer-version');
  const a = raw.audio;
  if (
    !isObj(a) ||
    typeof a.name !== 'string' ||
    !num(a.size) ||
    typeof a.fingerprint !== 'string' ||
    !num(a.durationSec)
  )
    throw new SessionDocParseError('invalid');
  if (!Array.isArray(raw.tracks)) throw new SessionDocParseError('invalid');
  const durationSec = a.durationSec as number;
  const s = isObj(raw.settings) ? raw.settings : {};
  const settings = Object.fromEntries(
    (Object.keys(SETTING_LIMITS) as (keyof CutSettings)[]).map((k) => [
      k,
      sanitizeSetting(k, s[k] as number, DEFAULT_SETTINGS[k]),
    ]),
  ) as unknown as CutSettings;
  const ids = new Set<string>();
  const parsed = raw.tracks.map((t) => {
    const track = parseTrack(t, durationSec);
    if (ids.has(track.id)) track.id = newId();
    ids.add(track.id);
    return track;
  });
  parsed.sort((x, y) => x.origStart - y.origStart || x.start - y.start);
  const tracks = sanitizeLinks(parsed);
  const songs = normalizeTags(
    Array.isArray(raw.songs) ? raw.songs.filter((x): x is string => typeof x === 'string') : [],
    tracks,
  );
  return {
    format: 'jamurai',
    version: SESSION_VERSION,
    audio: { name: a.name, size: a.size as number, fingerprint: a.fingerprint, durationSec },
    settings,
    tracks,
    songs,
    exportDate:
      typeof raw.exportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.exportDate) ? raw.exportDate : null,
    exportAlbum: typeof raw.exportAlbum === 'string' ? raw.exportAlbum.slice(0, 200) : null,
    savedAt: num(raw.savedAt) ? (raw.savedAt as number) : Date.now(),
  };
}

/** Rows (tracks and joins) of a saved session, for the recent list. */
export const rowCount = (doc: Pick<SessionDoc, 'tracks'>) => heads(doc.tracks).length;
