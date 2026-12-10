import { create } from 'zustand';
import type { DetectedTrack } from '../audio/types';
import { useRepertoire } from './repertoire';
import * as songOps from './songs';
import * as ops from './tracks';
import type { History, Track } from './tracks';

/** What undo and redo walk through. */
interface Snapshot {
  tracks: Track[];
  songs: string[];
}

export interface Filter {
  tag: string | null;
  favoritesOnly: boolean;
}

interface EditorState {
  tracks: Track[];
  /** Songs of this rehearsal, in creation order (it gives each its colour). */
  songs: string[];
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
  load: (tracks: Track[], detected: DetectedTrack[], durationSec: number, songs?: string[]) => void;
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
  /** Creates a song (or finds it); returns its name as stored. */
  addSong: (name: string) => string | null;
  renameSong: (from: string, to: string) => void;
  deleteSong: (name: string) => void;
  toggleFavorite: (id: string) => void;
  setFade: (id: string, which: 'fadeIn' | 'fadeOut', on: boolean) => void;
  resetTrim: (id: string) => void;
}

const EMPTY: History<Snapshot> = { past: [], future: [] };

export const useEditor = create<EditorState>()((set, get) => ({
  tracks: [],
  songs: [],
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
      songs: [],
      auto: tracks,
      history: EMPTY,
      durationSec,
      stale: false,
      linking: null,
      activeId: ops.heads(tracks)[0]?.id ?? null,
    });
  },
  load: (tracks, detected, durationSec, songs = []) => {
    set({
      tracks,
      songs: songOps.normalizeSongs(songs, tracks),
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
      songs: [],
      auto: [],
      history: EMPTY,
      durationSec: 0,
      activeId: null,
      stale: false,
      linking: null,
    }),
  markStale: () => set({ stale: true }),

  edit: (fn) => {
    const { tracks, songs, history } = get();
    const next = fn(tracks);
    if (!next || next === tracks) return false;
    set({ tracks: next, history: ops.commit(history, { tracks, songs }) });
    return true;
  },
  undo: () => {
    const { tracks, songs, history } = get();
    const r = ops.undo(history, { tracks, songs });
    if (r) set({ ...r.value, history: r.history, linking: null });
  },
  redo: () => {
    const { tracks, songs, history } = get();
    const r = ops.redo(history, { tracks, songs });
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
    const { tracks, songs, history } = get();
    const added = tag?.trim() ? songOps.addSong(songs, tag) : null;
    const name = added?.name ?? null;
    if (tracks.find((t) => t.id === id)?.tag === name) return;
    if (name) useRepertoire.getState().remember(name);
    set({
      tracks: ops.setTag(tracks, id, name),
      songs: added?.songs ?? songs,
      history: ops.commit(history, { tracks, songs }),
    });
  },
  addSong: (name) => {
    const { tracks, songs, history } = get();
    const added = songOps.addSong(songs, name);
    if (!added) return null;
    useRepertoire.getState().remember(added.name);
    if (added.songs !== songs) set({ songs: added.songs, history: ops.commit(history, { tracks, songs }) });
    return added.name;
  },
  renameSong: (from, to) => {
    const { tracks, songs, history, filter } = get();
    const r = songOps.renameSong(tracks, songs, from, to);
    if (!r) return;
    useRepertoire.getState().remember(to.trim());
    const tag = filter.tag === from ? (r.songs.find((s) => songOps.sameName(s, to)) ?? null) : filter.tag;
    set({ ...r, filter: { ...filter, tag }, history: ops.commit(history, { tracks, songs }) });
  },
  deleteSong: (name) => {
    const { tracks, songs, history, filter } = get();
    if (!songs.includes(name)) return;
    set({
      ...songOps.deleteSong(tracks, songs, name),
      filter: filter.tag === name ? { ...filter, tag: null } : filter,
      history: ops.commit(history, { tracks, songs }),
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
