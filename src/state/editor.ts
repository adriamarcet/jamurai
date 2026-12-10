import { create } from 'zustand';
import type { DetectedTrack } from '../audio/types';
import { useRepertoire } from './repertoire';
import * as ops from './tracks';
import type { History, Track } from './tracks';

export interface Filter {
  tag: string | null;
  favoritesOnly: boolean;
}

interface EditorState {
  tracks: Track[];
  /** The automatic cuts, for "Reset". */
  auto: Track[];
  history: History;
  durationSec: number;
  activeId: string | null;
  filter: Filter;
  /** Cut settings changed after manual edits: the list is not re-cut until asked. */
  stale: boolean;
  /** A join being built: the row it grows on and the labels of what was added, in order. */
  linking: { headId: string; labels: string[] } | null;

  init: (detected: DetectedTrack[], durationSec: number) => void;
  /** Pick up saved work: `tracks` as they were, `detected` for "Reset". */
  load: (tracks: Track[], detected: DetectedTrack[], durationSec: number) => void;
  clear: () => void;
  markStale: () => void;
  edit: (fn: (tracks: Track[]) => Track[] | null) => boolean;
  undo: () => void;
  redo: () => void;
  resetAll: () => void;
  setActive: (id: string | null) => void;
  setFilter: (f: Partial<Filter>) => void;

  trim: (id: string, edge: { start?: number; end?: number }) => void;
  split: (id: string, at: number) => boolean;
  startLinking: (headId: string, label: string) => void;
  addToLink: (targetId: string, label: string) => void;
  stopLinking: () => void;
  unlinkAfter: (segId: string) => void;
  separateAll: (headId: string) => void;
  remove: (id: string) => void;
  removeSegment: (segId: string) => void;
  restore: (id: string) => void;
  rename: (id: string, name: string) => void;
  setTag: (id: string, tag: string | null) => void;
  toggleFavorite: (id: string) => void;
  setFade: (id: string, which: 'fadeIn' | 'fadeOut', on: boolean) => void;
  resetTrim: (id: string) => void;
}

const EMPTY: History = { past: [], future: [] };

export const useEditor = create<EditorState>()((set, get) => ({
  tracks: [],
  auto: [],
  history: EMPTY,
  durationSec: 0,
  activeId: null,
  filter: { tag: null, favoritesOnly: false },
  stale: false,
  linking: null,

  init: (detected, durationSec) => {
    const tracks = ops.fromDetected(detected);
    set({
      tracks,
      auto: tracks,
      history: EMPTY,
      durationSec,
      stale: false,
      linking: null,
      activeId: ops.heads(tracks)[0]?.id ?? null,
    });
  },
  load: (tracks, detected, durationSec) => {
    set({
      tracks,
      auto: ops.fromDetected(detected),
      history: EMPTY,
      durationSec,
      stale: false,
      linking: null,
      activeId: ops.heads(tracks)[0]?.id ?? null,
    });
  },
  clear: () =>
    set({ tracks: [], auto: [], history: EMPTY, durationSec: 0, activeId: null, stale: false, linking: null }),
  markStale: () => set({ stale: true }),

  edit: (fn) => {
    const { tracks, history } = get();
    const next = fn(tracks);
    if (!next || next === tracks) return false;
    set({ tracks: next, history: ops.commit(history, tracks) });
    return true;
  },
  undo: () => {
    const r = ops.undo(get().history, get().tracks);
    if (r) set({ ...r, linking: null });
  },
  redo: () => {
    const r = ops.redo(get().history, get().tracks);
    if (r) set({ ...r, linking: null });
  },
  resetAll: () => {
    set({ linking: null });
    get().edit(() => get().auto);
  },
  setActive: (activeId) => set({ activeId }),
  setFilter: (f) => set((s) => ({ filter: { ...s.filter, ...f } })),

  trim: (id, edge) => get().edit((t) => ops.trim(t, id, edge, get().durationSec)),
  split: (id, at) => get().edit((t) => ops.split(t, id, at)),
  startLinking: (headId, label) => set({ linking: { headId, labels: [label] }, activeId: headId }),
  addToLink: (targetId, label) => {
    const linking = get().linking;
    if (!linking) return;
    if (get().edit((t) => ops.link(t, linking.headId, targetId)))
      set({ linking: { ...linking, labels: [...linking.labels, label] } });
  },
  stopLinking: () => set({ linking: null }),
  unlinkAfter: (segId) => get().edit((t) => ops.unlinkAfter(t, segId)),
  separateAll: (headId) => get().edit((t) => ops.separateAll(t, headId)),
  remove: (id) => get().edit((t) => ops.removeTrack(t, id)),
  removeSegment: (segId) => get().edit((t) => ops.removeSegment(t, segId)),
  restore: (id) => get().edit((t) => ops.restoreTrack(t, id)),
  rename: (id, name) =>
    get().edit((t) => (t.find((x) => x.id === id)?.name === name.trim() ? null : ops.rename(t, id, name))),
  setTag: (id, tag) => {
    if (tag?.trim()) useRepertoire.getState().remember(tag.trim());
    get().edit((t) => ops.setTag(t, id, tag));
  },
  toggleFavorite: (id) => get().edit((t) => ops.toggleFavorite(t, id)),
  setFade: (id, which, on) => get().edit((t) => ops.setFade(t, id, which, on)),
  resetTrim: (id) => get().edit((t) => ops.resetTrim(t, id)),
}));

export const hasEdits = (s: Pick<EditorState, 'history'>) => s.history.past.length > 0;

/** Rows (single tracks and joins, by their head) that pass the current filter, in rehearsal order. */
export function filtered(tracks: Track[], f: Filter): Track[] {
  return ops.heads(tracks).filter((t) => (!f.tag || t.tag === f.tag) && (!f.favoritesOnly || t.favorite));
}

// A join being built ends when its row goes away (removed, or joined into another).
useEditor.subscribe((next, prev) => {
  const l = next.linking;
  if (!l || next.tracks === prev.tracks) return;
  if (!ops.heads(next.tracks).some((h) => h.id === l.headId)) useEditor.setState({ linking: null });
});
