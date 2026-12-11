import { heads, type Track } from './tracks';

/**
 * Tags of a rehearsal: the tags a track can have, in the order they were
 * created (that order gives each tag its colour, so colours stay put).
 */

const MAX_NAME = 200;

export const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0;

export const findTag = (tags: string[], name: string) => tags.find((s) => sameName(s, name));

/** Adds a tag if it is new; returns the list and the name as stored (an existing one wins). */
export function addTag(tags: string[], name: string): { tags: string[]; name: string } | null {
  const clean = name.trim().slice(0, MAX_NAME);
  if (!clean) return null;
  const existing = findTag(tags, clean);
  return existing ? { tags, name: existing } : { tags: [...tags, clean], name: clean };
}

/** Renames a tag on every track that has it. Renaming onto another tag merges them. */
export function renameTag(
  tracks: Track[],
  tags: string[],
  from: string,
  to: string,
): { tracks: Track[]; tags: string[] } | null {
  const clean = to.trim().slice(0, MAX_NAME);
  if (!clean || clean === from || !tags.includes(from)) return null;
  const other = tags.find((s) => s !== from && sameName(s, clean));
  const target = other ?? clean;
  return {
    tags: other ? tags.filter((s) => s !== from) : tags.map((s) => (s === from ? clean : s)),
    tracks: tracks.map((t) => (t.tag === from ? { ...t, tag: target } : t)),
  };
}

/** Deletes a tag: its tracks are left without one. */
export function deleteTag(tracks: Track[], tags: string[], name: string): { tracks: Track[]; tags: string[] } {
  return {
    tags: tags.filter((s) => s !== name),
    tracks: tracks.map((t) => (t.tag === name ? { ...t, tag: null } : t)),
  };
}

/** The saved list plus any tag the tracks use and the list lacks (older sessions, files). */
export function normalizeTags(tags: string[], tracks: Track[]): string[] {
  let out: string[] = [];
  for (const name of [...tags, ...tracks.map((t) => t.tag ?? '')]) out = addTag(out, name)?.tags ?? out;
  return out;
}

/** How many rows (tracks and joins) have each tag. */
export function tagCounts(tracks: Track[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const h of heads(tracks)) if (h.tag) m.set(h.tag, (m.get(h.tag) ?? 0) + 1);
  return m;
}

/** Colour of a tag: by its place in the list, cycling through the palette. */
export function tagColor(colors: readonly string[], tags: string[], name: string | null): string | undefined {
  if (!name) return undefined;
  const i = tags.indexOf(name);
  return i < 0 ? undefined : colors[i % colors.length];
}
