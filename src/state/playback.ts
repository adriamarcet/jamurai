import { create } from 'zustand';
import { DecodeClient } from '../audio/decodeClient';
import { Player } from '../audio/player';
import { useEditor } from './editor';
import { chainLength, fadeLengths, headOf, heads, segmentsOf, toLocal, type Track } from './tracks';

interface PlaybackState {
  trackId: string | null;
  playing: boolean;
  /** Seconds from the start of the track (or join) that is cued. */
  position: number;
  setSource: (file: File | null) => void;
  play: (trackId: string, from?: number) => void;
  pause: () => void;
  toggle: (trackId?: string) => void;
  seek: (to: number) => void;
  seekBy: (delta: number) => void;
}

let decoder: DecodeClient | null = null;
let player: Player | null = null;
let raf = 0;

/** A row (track or join, kept or removed) by its first segment. */
function regionOf(id: string): { head: Track; segments: Track[]; length: number } | null {
  const segments = segmentsOf(useEditor.getState().tracks, id);
  const head = segments[0];
  return head ? { head, segments, length: chainLength(segments) } : null;
}

/** Only one track sounds at a time, and only between its handles. */
export const usePlayback = create<PlaybackState>()((set, get) => {
  const tick = () => {
    if (!player || !get().playing) return;
    set({ position: player.position });
    raf = requestAnimationFrame(tick);
  };

  return {
    trackId: null,
    playing: false,
    position: 0,

    setSource: (file) => {
      cancelAnimationFrame(raf);
      player?.dispose();
      decoder?.dispose();
      decoder = file ? new DecodeClient(file) : null;
      player = decoder ? new Player(decoder) : null;
      set({ trackId: null, playing: false, position: 0 });
    },

    play: (trackId, from) => {
      const r = regionOf(trackId);
      if (!r || !player) return;
      const same = get().trackId === trackId;
      let start = from ?? (same ? get().position : 0);
      if (start < 0 || start >= r.length - 0.05) start = 0;
      useEditor.getState().setActive(trackId);
      set({ trackId, playing: true, position: start });
      player.play({ segments: r.segments, fadeIn: r.head.fadeIn, fadeOut: r.head.fadeOut }, start, () => {
        cancelAnimationFrame(raf);
        set({ playing: false, position: 0 });
      });
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },

    pause: () => {
      if (!player) return;
      const position = player.position;
      player.stop();
      cancelAnimationFrame(raf);
      set({ playing: false, position });
    },

    toggle: (trackId) => {
      const id = trackId ?? get().trackId ?? useEditor.getState().activeId;
      if (!id) return;
      if (get().playing && get().trackId === id) get().pause();
      else get().play(id);
    },

    seek: (to) => {
      const { trackId, playing } = get();
      const r = trackId ? regionOf(trackId) : null;
      if (!r) return;
      const pos = Math.max(0, Math.min(to, r.length));
      if (playing) get().play(r.head.id, pos);
      else set({ position: pos });
    },

    seekBy: (delta) => get().seek(get().position + delta),
  };
});

/** Point the playhead at a row without playing (e.g. clicking the overview). `at` counts from its start. */
export function cue(trackId: string, at: number) {
  const s = usePlayback.getState();
  if (s.playing) s.play(trackId, at);
  else {
    useEditor.getState().setActive(trackId);
    usePlayback.setState({ trackId, position: at });
  }
}

/** Seconds heard before the end cut when the end handle moves while playing. */
export const END_PREROLL_SEC = 2;
let auditionTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * After a handle moves while its track is playing, play again from the new
 * cut so the user hears it: from the start cut, or a little before the end
 * cut. Keyboard nudges come in bursts, so restarts are debounced.
 */
export function auditionEdge(segId: string, edge: 'start' | 'end', delayMs = 0) {
  clearTimeout(auditionTimer);
  const go = () => {
    const s = usePlayback.getState();
    const tracks = useEditor.getState().tracks;
    const head = headOf(tracks, segId);
    if (!head || !s.playing || s.trackId !== head.id) return;
    const segs = segmentsOf(tracks, head.id);
    const t = segs.find((x) => x.id === segId);
    if (!t) return;
    s.play(head.id, toLocal(segs, segId, edge === 'start' ? t.start : Math.max(t.start, t.end - END_PREROLL_SEC)));
  };
  if (delayMs > 0) auditionTimer = setTimeout(go, delayMs);
  else go();
}

/**
 * After a fade is switched while its row is playing, play again so the change
 * is heard right away (what is already scheduled was rendered with the old
 * fades): a new fade in from the start, a new fade out from a little before
 * it begins, and a fade switched off from where the playhead is.
 */
export function auditionFade(headId: string, which: 'fadeIn' | 'fadeOut', on: boolean) {
  const s = usePlayback.getState();
  if (!s.playing || s.trackId !== headId) return;
  const r = regionOf(headId);
  if (!r) return;
  if (!on) return s.play(headId, s.position);
  if (which === 'fadeIn') return s.play(headId, 0);
  s.play(headId, Math.max(0, r.length - fadeLengths(r.length).fadeOut - END_PREROLL_SEC));
}

// Stop when the row that is sounding goes away (Quitar, undo of a split,
// joined into another row, a new analysis…): it would keep playing with no
// row to show it. A track already in "Removed tracks" can still be played
// from there.
useEditor.subscribe((next, prev) => {
  const { trackId, playing } = usePlayback.getState();
  if (!playing || !trackId || next.tracks === prev.tracks) return;
  const now = next.tracks.find((t) => t.id === trackId);
  const before = prev.tracks.find((t) => t.id === trackId);
  const lostRow = now && !now.removed && !heads(next.tracks).some((h) => h.id === trackId);
  if (!now || (now.removed && !before?.removed) || lostRow) usePlayback.getState().pause();
});
