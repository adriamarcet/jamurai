import { heads, type Track } from './tracks';

/**
 * Songs of a rehearsal: the tags a track can have, in the order they were
 * created (that order gives each song its colour, so colours stay put).
 */

const MAX_NAME = 200;

export const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0;

export const findSong = (songs: string[], name: string) => songs.find((s) => sameName(s, name));

/** Adds a song if it is new; returns the list and the name as stored (an existing one wins). */
export function addSong(songs: string[], name: string): { songs: string[]; name: string } | null {
  const clean = name.trim().slice(0, MAX_NAME);
  if (!clean) return null;
  const existing = findSong(songs, clean);
  return existing ? { songs, name: existing } : { songs: [...songs, clean], name: clean };
}

/** Renames a song on every track that has it. Renaming onto another song merges them. */
export function renameSong(
  tracks: Track[],
  songs: string[],
  from: string,
  to: string,
): { tracks: Track[]; songs: string[] } | null {
  const clean = to.trim().slice(0, MAX_NAME);
  if (!clean || clean === from || !songs.includes(from)) return null;
  const other = songs.find((s) => s !== from && sameName(s, clean));
  const target = other ?? clean;
  return {
    songs: other ? songs.filter((s) => s !== from) : songs.map((s) => (s === from ? clean : s)),
    tracks: tracks.map((t) => (t.tag === from ? { ...t, tag: target } : t)),
  };
}

/** Deletes a song: its tracks are left without one. */
export function deleteSong(tracks: Track[], songs: string[], name: string): { tracks: Track[]; songs: string[] } {
  return {
    songs: songs.filter((s) => s !== name),
    tracks: tracks.map((t) => (t.tag === name ? { ...t, tag: null } : t)),
  };
}

/** The saved list plus any tag the tracks use and the list lacks (older sessions, files). */
export function normalizeSongs(songs: string[], tracks: Track[]): string[] {
  let out: string[] = [];
  for (const name of [...songs, ...tracks.map((t) => t.tag ?? '')]) out = addSong(out, name)?.songs ?? out;
  return out;
}

/** How many rows (tracks and joins) have each song. */
export function songCounts(tracks: Track[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const h of heads(tracks)) if (h.tag) m.set(h.tag, (m.get(h.tag) ?? 0) + 1);
  return m;
}

/** Colour of a song: by its place in the list, cycling through the palette. */
export function songColor(colors: readonly string[], songs: string[], name: string | null): string | undefined {
  if (!name) return undefined;
  const i = songs.indexOf(name);
  return i < 0 ? undefined : colors[i % colors.length];
}
