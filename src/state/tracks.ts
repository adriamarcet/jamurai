import type { DetectedTrack } from '../audio/types';

export type RemovedReason = 'user' | 'short';

export interface Track {
  id: string;
  start: number;
  end: number;
  /** Cut found by the analysis (or by a split/join), for "Reset trim". */
  origStart: number;
  origEnd: number;
  /** Empty means "use the default name" ("Track NN"); never the tag. */
  name: string;
  tag: string | null;
  favorite: boolean;
  fadeIn: boolean;
  fadeOut: boolean;
  removed: RemovedReason | null;
  /**
   * The track that sounds right after this one (a join), or null. A join is
   * a chain of kept tracks linked by `next`; its first track (the head) holds
   * the join's name, tag, favorite and fades. A link to a removed track is a
   * broken link: the join is cut there until that track is restored.
   */
  next: string | null;
}

/**
 * Fade lengths. The detector already leaves 0.5 s of silence on each side of
 * a track (TRACK_MARGIN_SEC), so a fade must be longer than that to reach the
 * music at all: a 0.5 s fade only faded the silence and was never heard.
 */
export const FADE_IN_SEC = 2;
export const FADE_OUT_SEC = 3;
export const MIN_TRACK_SEC = 0.5;

let seq = 0;
export const newId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

const sortByStart = (tracks: Track[]) => [...tracks].sort((a, b) => a.origStart - b.origStart || a.start - b.start);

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
    next: null,
  }));
}

export const visible = (tracks: Track[]) => tracks.filter((t) => !t.removed);
export const removedTracks = (tracks: Track[]) => tracks.filter((t) => t.removed);

const sameSide = (a: Track, b: Track) => !a.removed === !b.removed;

/** Track that links to each id, when it is on the same side (both kept or both removed). */
function predecessors(tracks: Track[]): Map<string, Track> {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const pred = new Map<string, Track>();
  for (const t of tracks) {
    const n = t.next ? byId.get(t.next) : undefined;
    if (n && sameSide(t, n)) pred.set(n.id, t);
  }
  return pred;
}

/**
 * The segments of the track (or join) that starts at `id`, in playing order:
 * `id` and the tracks it links to on the same side (kept or removed).
 */
export function segmentsOf(tracks: Track[], id: string): Track[] {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const out: Track[] = [];
  const seen = new Set<string>();
  for (let t = byId.get(id); t && !seen.has(t.id);) {
    out.push(t);
    seen.add(t.id);
    const n = t.next ? byId.get(t.next) : undefined;
    t = n && sameSide(n, out[0]!) ? n : undefined;
  }
  return out;
}

/** Kept tracks that start a row: single tracks and the first segment of each join. Rehearsal order. */
export function heads(tracks: Track[]): Track[] {
  const pred = predecessors(tracks);
  return visible(tracks).filter((t) => !pred.has(t.id));
}

/** Removed rows: a removed track and the removed tracks it links to (a whole removed join). */
export function removedGroups(tracks: Track[]): Track[][] {
  const pred = predecessors(tracks);
  return removedTracks(tracks)
    .filter((t) => !pred.has(t.id))
    .map((t) => segmentsOf(tracks, t.id));
}

/** First segment of the row (kept or removed) that contains `id`. */
export function headOf(tracks: Track[], id: string): Track | undefined {
  const pred = predecessors(tracks);
  const byId = new Map(tracks.map((t) => [t.id, t]));
  let t = byId.get(id);
  const seen = new Set<string>();
  while (t && pred.has(t.id) && !seen.has(t.id)) {
    seen.add(t.id);
    t = pred.get(t.id);
  }
  return t;
}

/** The removed track a join is waiting for (broken link at its end), if any. */
export function brokenLink(tracks: Track[], headId: string): Track | null {
  const tail = segmentsOf(tracks, headId).at(-1);
  const n = tail?.next ? tracks.find((t) => t.id === tail.next) : undefined;
  return n && tail && !sameSide(n, tail) ? n : null;
}

/** Number shown and used in file names: position among the rows, 1-based, no gaps. */
export function numbering(tracks: Track[]): Map<string, number> {
  return new Map(heads(tracks).map((t, i) => [t.id, i + 1]));
}

export const segLength = (t: Pick<Track, 'start' | 'end'>) => t.end - t.start;
export const chainLength = (segs: Pick<Track, 'start' | 'end'>[]) => segs.reduce((s, t) => s + segLength(t), 0);

/** Where a time inside a join (seconds from its start) falls in the recording. */
export function toAbsolute<T extends Pick<Track, 'start' | 'end'>>(
  segs: T[],
  local: number,
): { seg: T; at: number } | null {
  let acc = 0;
  for (const [i, s] of segs.entries()) {
    const len = segLength(s);
    if (local < acc + len - 1e-6 || i === segs.length - 1) return { seg: s, at: s.start + Math.min(len, local - acc) };
    acc += len;
  }
  return null;
}

/** Time inside a join of an absolute time of one of its segments. */
export function toLocal(segs: Pick<Track, 'id' | 'start' | 'end'>[], segId: string, at: number): number {
  let acc = 0;
  for (const s of segs) {
    if (s.id === segId) return acc + Math.max(0, Math.min(segLength(s), at - s.start));
    acc += segLength(s);
  }
  return 0;
}

function update(tracks: Track[], id: string, fn: (t: Track) => Track): Track[] {
  return tracks.map((t) => (t.id === id ? fn(t) : t));
}

function updateMany(tracks: Track[], ids: Set<string>, fn: (t: Track) => Track): Track[] {
  return tracks.map((t) => (ids.has(t.id) ? fn(t) : t));
}

const idsOf = (segs: Track[]) => new Set(segs.map((s) => s.id));

/** Move one or both handles of a segment. They may go past the original cut (count-in, cymbal tail). */
export function trim(tracks: Track[], id: string, edge: { start?: number; end?: number }, duration: number): Track[] {
  return update(tracks, id, (t) => {
    let start = edge.start ?? t.start;
    let end = edge.end ?? t.end;
    start = Math.max(0, Math.min(start, (edge.end ?? t.end) - MIN_TRACK_SEC));
    end = Math.min(duration, Math.max(end, start + MIN_TRACK_SEC));
    return { ...t, start, end };
  });
}

/** Back to the original cut, for every segment of the row. */
export const resetTrim = (tracks: Track[], headId: string) =>
  updateMany(tracks, idsOf(segmentsOf(tracks, headId)), (t) => ({ ...t, start: t.origStart, end: t.origEnd }));

/**
 * "Split here" at `at` (absolute) inside segment `segId`. The first part
 * keeps the row; the second starts a new row with what came after it.
 * Returns null if `at` is too close to an edge.
 */
export function split(tracks: Track[], segId: string, at: number): Track[] | null {
  const t = tracks.find((x) => x.id === segId);
  const head = headOf(tracks, segId);
  if (!t || !head || at - t.start < MIN_TRACK_SEC || t.end - at < MIN_TRACK_SEC) return null;
  const second: Track = {
    ...t,
    id: newId(),
    start: at,
    origStart: at,
    name: '',
    favorite: false,
    tag: head.tag,
    fadeIn: false,
    fadeOut: head.fadeOut,
    next: t.next,
  };
  const out = tracks.flatMap((x) => {
    if (x.id === segId) {
      const first: Track = { ...x, end: at, origEnd: at, next: null };
      return [x.id === head.id ? { ...first, fadeOut: false } : first, second];
    }
    return [x.id === head.id ? { ...x, fadeOut: false } : x];
  });
  return sortByStart(out);
}

/**
 * Add the row `targetId` at the end of the row `headId` (a join). Splices
 * are dry: no silence, no fade. Never makes a loop.
 */
export function link(tracks: Track[], headId: string, targetId: string): Track[] | null {
  const hs = heads(tracks);
  const head = hs.find((h) => h.id === headId);
  const target = hs.find((h) => h.id === targetId);
  if (!head || !target || head.id === target.id) return null;
  const tail = segmentsOf(tracks, head.id).at(-1)!;
  let out = tracks.map((t) => {
    if (t.id === tail.id) return { ...t, next: target.id };
    if (t.next === target.id) return { ...t, next: null }; // one way in only
    return t;
  });
  // Links are one way in, so the only way back to the head is a removed
  // track that still points at it (a broken link): drop it, never a loop.
  const byId = new Map(out.map((t) => [t.id, t]));
  const seen = new Set<string>();
  for (let t = byId.get(target.id); t && !seen.has(t.id); t = t.next ? byId.get(t.next) : undefined) {
    seen.add(t.id);
    if (t.next === head.id) {
      const cut = t.id;
      out = out.map((x) => (x.id === cut ? { ...x, next: null } : x));
      break;
    }
  }
  return out.map((t) =>
    t.id === head.id
      ? {
          ...t,
          name: t.name || target.name,
          tag: t.tag ?? target.tag,
          favorite: t.favorite || target.favorite,
          fadeOut: target.fadeOut,
        }
      : t,
  );
}

/** Cut the link after `segId` (scissors between two segments, or a broken link). */
export const unlinkAfter = (tracks: Track[], segId: string) =>
  tracks.find((t) => t.id === segId)?.next ? update(tracks, segId, (t) => ({ ...t, next: null })) : null;

/** "Separate all": every segment of the row becomes a track of its own again. */
export function separateAll(tracks: Track[], headId: string): Track[] | null {
  const segs = segmentsOf(tracks, headId);
  if (segs.length < 2 && !segs[0]?.next) return null;
  return updateMany(tracks, idsOf(segs), (t) => ({ ...t, next: null }));
}

/** Remove a whole row (a join goes to "Removed tracks" in one piece). */
export const removeTrack = (tracks: Track[], headId: string) =>
  updateMany(tracks, idsOf(segmentsOf(tracks, headId)), (t) => ({ ...t, removed: 'user' }));
/** Remove one segment of a join: the join is cut there (broken link) until it is restored. */
export const removeSegment = (tracks: Track[], segId: string) =>
  update(tracks, segId, (t) => ({ ...t, removed: 'user' }));
/** Restore a removed row; links to it come back on their own. */
export const restoreTrack = (tracks: Track[], id: string) =>
  updateMany(tracks, idsOf(segmentsOf(tracks, id)), (t) => ({ ...t, removed: null }));
export const rename = (tracks: Track[], id: string, name: string) =>
  update(tracks, id, (t) => ({ ...t, name: name.trim() }));
export const setTag = (tracks: Track[], id: string, tag: string | null) =>
  update(tracks, id, (t) => ({ ...t, tag: tag?.trim() || null }));
export const toggleFavorite = (tracks: Track[], id: string) =>
  update(tracks, id, (t) => ({ ...t, favorite: !t.favorite }));
export const setFade = (tracks: Track[], id: string, which: 'fadeIn' | 'fadeOut', on: boolean) =>
  update(tracks, id, (t) => ({ ...t, [which]: on }));

/**
 * Makes links safe after reading them from a file: unknown targets dropped,
 * one way into each track, no loops.
 */
export function sanitizeLinks(tracks: Track[]): Track[] {
  const ids = new Set(tracks.map((t) => t.id));
  const taken = new Set<string>();
  let out = tracks.map((t) => {
    if (!t.next || !ids.has(t.next) || t.next === t.id || taken.has(t.next)) return t.next ? { ...t, next: null } : t;
    taken.add(t.next);
    return t;
  });
  const byId = new Map(out.map((t) => [t.id, t]));
  const done = new Set<string>();
  for (const start of out) {
    const path = new Set<string>();
    for (let t: Track | undefined = start; t && !done.has(t.id); t = t.next ? byId.get(t.next) : undefined) {
      path.add(t.id);
      if (t.next && path.has(t.next)) {
        const cut = t.id;
        out = out.map((x) => (x.id === cut ? { ...x, next: null } : x));
        byId.set(cut, { ...t, next: null });
        break;
      }
    }
    path.forEach((id) => done.add(id));
  }
  return out;
}

/** Fade lengths for a row of `length` seconds: each fits in half of it, so they never overlap. */
export function fadeLengths(length: number): { fadeIn: number; fadeOut: number } {
  const half = Math.max(0, length) / 2;
  return { fadeIn: Math.min(FADE_IN_SEC, half), fadeOut: Math.min(FADE_OUT_SEC, half) };
}

/**
 * Gain of a fade at `r` (0 → silent, 1 → full), on a quadratic curve: a
 * linear gain ramp sounds as if nothing happens until the very end.
 */
export const fadeCurve = (r: number) => {
  const c = Math.min(1, Math.max(0, r));
  return c * c;
};

/** Gain at time `x` (seconds, on the same timeline as `start`/`end`) for a track or join with fades. */
export function fadeGain(t: Pick<Track, 'start' | 'end' | 'fadeIn' | 'fadeOut'>, x: number): number {
  if (!t.fadeIn && !t.fadeOut) return 1;
  const len = fadeLengths(t.end - t.start);
  let r = 1;
  if (t.fadeIn && len.fadeIn > 0) r = Math.min(r, (x - t.start) / len.fadeIn);
  if (t.fadeOut && len.fadeOut > 0) r = Math.min(r, (t.end - x) / len.fadeOut);
  return fadeCurve(r);
}

/** Undo history of any snapshot (the editor keeps tracks and tags together). */
export interface History<T = Track[]> {
  past: T[];
  future: T[];
}

export const HISTORY_LIMIT = 200;

export function commit<T>(history: History<T>, previous: T): History<T> {
  return { past: [...history.past, previous].slice(-HISTORY_LIMIT), future: [] };
}

export function undo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  if (history.past.length === 0) return null;
  const prev = history.past[history.past.length - 1]!;
  return { value: prev, history: { past: history.past.slice(0, -1), future: [current, ...history.future] } };
}

export function redo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  if (history.future.length === 0) return null;
  const next = history.future[0]!;
  return { value: next, history: { past: [...history.past, current], future: history.future.slice(1) } };
}
