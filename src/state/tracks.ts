import type { DetectedTrack } from '../audio/types';

export type RemovedReason = 'user' | 'short';

export interface Track {
  id: string;
  start: number;
  end: number;
  /** Cut found by the analysis (or by a split/join), for "Reset trim". */
  origStart: number;
  origEnd: number;
  /** Empty means "use the default name" (tag, or "Track NN"). */
  name: string;
  tag: string | null;
  favorite: boolean;
  fadeIn: boolean;
  fadeOut: boolean;
  removed: RemovedReason | null;
}

export const FADE_SEC = 0.5;
export const MIN_TRACK_SEC = 0.5;

let seq = 0;
export const newId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

const sortByStart = (tracks: Track[]) =>
  [...tracks].sort((a, b) => a.origStart - b.origStart || a.start - b.start);

export function fromDetected(detected: DetectedTrack[]): Track[] {
  return detected.map((d) => ({
    id: newId(),
    start: d.start,
    end: d.end,
    origStart: d.start,
    origEnd: d.end,
    name: '',
    tag: null,
    favorite: false,
    fadeIn: false,
    fadeOut: false,
    removed: d.short ? 'short' : null,
  }));
}

export const visible = (tracks: Track[]) => tracks.filter((t) => !t.removed);
export const removedTracks = (tracks: Track[]) => tracks.filter((t) => t.removed);

/** Number shown and used in file names: position among the kept tracks, 1-based, no gaps. */
export function numbering(tracks: Track[]): Map<string, number> {
  return new Map(visible(tracks).map((t, i) => [t.id, i + 1]));
}

function update(tracks: Track[], id: string, fn: (t: Track) => Track): Track[] {
  return tracks.map((t) => (t.id === id ? fn(t) : t));
}

/** Move one or both handles. They may go past the original cut (count-in, cymbal tail). */
export function trim(tracks: Track[], id: string, edge: { start?: number; end?: number }, duration: number): Track[] {
  return update(tracks, id, (t) => {
    let start = edge.start ?? t.start;
    let end = edge.end ?? t.end;
    start = Math.max(0, Math.min(start, (edge.end ?? t.end) - MIN_TRACK_SEC));
    end = Math.min(duration, Math.max(end, start + MIN_TRACK_SEC));
    return { ...t, start, end };
  });
}

export const resetTrim = (tracks: Track[], id: string) =>
  update(tracks, id, (t) => ({ ...t, start: t.origStart, end: t.origEnd }));

/** "Split here": two tracks that share the cut at `at`. Returns null if `at` is too close to an edge. */
export function split(tracks: Track[], id: string, at: number): Track[] | null {
  const t = tracks.find((x) => x.id === id);
  if (!t || at - t.start < MIN_TRACK_SEC || t.end - at < MIN_TRACK_SEC) return null;
  const first: Track = { ...t, end: at, origEnd: at, fadeOut: false };
  const second: Track = { ...t, id: newId(), start: at, origStart: at, fadeIn: false, name: '', favorite: false };
  return sortByStart(tracks.flatMap((x) => (x.id === id ? [first, second] : [x])));
}

/** "Join with next": one continuous track that includes the silence in between. */
export function joinWithNext(tracks: Track[], id: string): Track[] | null {
  const kept = visible(tracks);
  const i = kept.findIndex((t) => t.id === id);
  const a = kept[i];
  const b = kept[i + 1];
  if (!a || !b) return null;
  const merged: Track = {
    ...a,
    end: Math.max(a.end, b.end),
    origEnd: Math.max(a.origEnd, b.origEnd),
    name: a.name || b.name,
    tag: a.tag ?? b.tag,
    favorite: a.favorite || b.favorite,
    fadeOut: b.fadeOut,
  };
  return tracks.filter((t) => t.id !== b.id).map((t) => (t.id === a.id ? merged : t));
}

export const removeTrack = (tracks: Track[], id: string) => update(tracks, id, (t) => ({ ...t, removed: 'user' }));
export const restoreTrack = (tracks: Track[], id: string) => update(tracks, id, (t) => ({ ...t, removed: null }));
export const rename = (tracks: Track[], id: string, name: string) =>
  update(tracks, id, (t) => ({ ...t, name: name.trim() }));
export const setTag = (tracks: Track[], id: string, tag: string | null) =>
  update(tracks, id, (t) => ({ ...t, tag: tag?.trim() || null }));
export const toggleFavorite = (tracks: Track[], id: string) =>
  update(tracks, id, (t) => ({ ...t, favorite: !t.favorite }));
export const setFade = (tracks: Track[], id: string, which: 'fadeIn' | 'fadeOut', on: boolean) =>
  update(tracks, id, (t) => ({ ...t, [which]: on }));

/** Gain at time `x` (seconds, absolute) for a track with fades. */
export function fadeGain(t: Pick<Track, 'start' | 'end' | 'fadeIn' | 'fadeOut'>, x: number): number {
  let g = 1;
  if (t.fadeIn) g = Math.min(g, Math.max(0, (x - t.start) / FADE_SEC));
  if (t.fadeOut) g = Math.min(g, Math.max(0, (t.end - x) / FADE_SEC));
  return g;
}

export interface History {
  past: Track[][];
  future: Track[][];
}

export const HISTORY_LIMIT = 200;

export function commit(history: History, previous: Track[]): History {
  return { past: [...history.past, previous].slice(-HISTORY_LIMIT), future: [] };
}

export function undo(history: History, current: Track[]): { history: History; tracks: Track[] } | null {
  const prev = history.past.at(-1);
  if (!prev) return null;
  return { tracks: prev, history: { past: history.past.slice(0, -1), future: [current, ...history.future] } };
}

export function redo(history: History, current: Track[]): { history: History; tracks: Track[] } | null {
  const next = history.future[0];
  if (!next) return null;
  return { tracks: next, history: { past: [...history.past, current], future: history.future.slice(1) } };
}
