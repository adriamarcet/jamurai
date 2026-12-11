import { create } from 'zustand';
import type { DetectedTrack } from '../audio/types';
import { useRepertoire } from './repertoire';
import * as tagOps from './tags';
import * as ops from './tracks';
import type { History, Track } from './tracks';

/** What undo and redo walk through. */
interface Snapshot {
  tracks: Track[];
  tags: string[];
}

export interface Filter {
  tag: string | null;
  favoritesOnly: boolean;
}

interface EditorState {
  tracks: Track[];
  /** Tags of this rehearsal, in creation order (it gives each its colour). */
  tags: string[];
  /** The automatic cuts, for "Reset". */
  auto: Track[];
  history: History<Snapshot>;
  durationSec: number;
  activeId: string | null;
  filter: Filter;
  /** Cut settings changed after manual edits: the list is not re-cut until asked. */
  stale: boolean;
  /** A join being built: the row it grows on and the labels of what was added, in order. */
  linking: { headId: string; labels: string[] } | null;

  init: (detected: DetectedTrack[], durationSec: number) => void;
  /** Pick up saved work: `tracks` as they were, `detected` for "Reset". */
  load: (tracks: Track[], detected: DetectedTrack[], durationSec: number, tags?: string[]) => void;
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
  /** Creates a tag (or finds it); returns its name as stored. */
  addTag: (name: string) => string | null;
  renameTag: (from: string, to: string) => void;
  deleteTag: (name: string) => void;
  toggleFavorite: (id: string) => void;
  setFade: (id: string, which: 'fadeIn' | 'fadeOut', on: boolean) => void;
  resetTrim: (id: string) => void;
}

const EMPTY: History<Snapshot> = { past: [], future: [] };

export const useEditor = create<EditorState>()((set, get) => ({
  tracks: [],
  tags: [],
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
      tags: [],
      auto: tracks,
      history: EMPTY,
      durationSec,
      stale: false,
      linking: null,
      activeId: ops.heads(tracks)[0]?.id ?? null,
    });
  },
  load: (tracks, detected, durationSec, tags = []) => {
    set({
      tracks,
      tags: tagOps.normalizeTags(tags, tracks),
      auto: ops.fromDetected(detected),
      history: EMPTY,
      durationSec,
      stale: false,
      linking: null,
      activeId: ops.heads(tracks)[0]?.id ?? null,
    });
  },
  clear: () =>
    set({
      tracks: [],
      tags: [],
      auto: [],
      history: EMPTY,
      durationSec: 0,
      activeId: null,
      stale: false,
      linking: null,
    }),
  markStale: () => set({ stale: true }),

  edit: (fn) => {
    const { tracks, tags, history } = get();
    const next = fn(tracks);
    if (!next || next === tracks) return false;
    set({ tracks: next, history: ops.commit(history, { tracks, tags }) });
    return true;
  },
  undo: () => {
    const { tracks, tags, history } = get();
    const r = ops.undo(history, { tracks, tags });
    if (r) set({ ...r.value, history: r.history, linking: null });
  },
  redo: () => {
    const { tracks, tags, history } = get();
    const r = ops.redo(history, { tracks, tags });
    if (r) set({ ...r.value, history: r.history, linking: null });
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
    const { tracks, tags, history } = get();
    const added = tag?.trim() ? tagOps.addTag(tags, tag) : null;
    const name = added?.name ?? null;
    if (tracks.find((t) => t.id === id)?.tag === name) return;
    if (name) useRepertoire.getState().remember(name);
    set({
      tracks: ops.setTag(tracks, id, name),
      tags: added?.tags ?? tags,
      history: ops.commit(history, { tracks, tags }),
    });
  },
  addTag: (name) => {
    const { tracks, tags, history } = get();
    const added = tagOps.addTag(tags, name);
    if (!added) return null;
    useRepertoire.getState().remember(added.name);
    if (added.tags !== tags) set({ tags: added.tags, history: ops.commit(history, { tracks, tags }) });
    return added.name;
  },
  renameTag: (from, to) => {
    const { tracks, tags, history, filter } = get();
    const r = tagOps.renameTag(tracks, tags, from, to);
    if (!r) return;
    useRepertoire.getState().remember(to.trim());
    const tag = filter.tag === from ? (r.tags.find((s) => tagOps.sameName(s, to)) ?? null) : filter.tag;
    set({ ...r, filter: { ...filter, tag }, history: ops.commit(history, { tracks, tags }) });
  },
  deleteTag: (name) => {
    const { tracks, tags, history, filter } = get();
    if (!tags.includes(name)) return;
    set({
      ...tagOps.deleteTag(tracks, tags, name),
      filter: filter.tag === name ? { ...filter, tag: null } : filter,
      history: ops.commit(history, { tracks, tags }),
    });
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
