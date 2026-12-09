import { create } from 'zustand';
import { DecodeClient } from '../audio/decodeClient';
import { Player } from '../audio/player';
import { useEditor } from './editor';

interface PlaybackState {
  trackId: string | null;
  playing: boolean;
  /** Absolute position in the recording, seconds. */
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

const regionOf = (id: string) => useEditor.getState().tracks.find((t) => t.id === id) ?? null;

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
      const t = regionOf(trackId);
      if (!t || !player) return;
      const same = get().trackId === trackId;
      let start = from ?? (same ? get().position : t.start);
      if (start < t.start || start >= t.end - 0.05) start = t.start;
      useEditor.getState().setActive(trackId);
      set({ trackId, playing: true, position: start });
      player.play(t, start, () => {
        cancelAnimationFrame(raf);
        set({ playing: false, position: t.start });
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
      const t = trackId ? regionOf(trackId) : null;
      if (!t) return;
      const pos = Math.max(t.start, Math.min(to, t.end));
      if (playing) get().play(t.id, pos);
      else set({ position: pos });
    },

    seekBy: (delta) => get().seek(get().position + delta),
  };
});

/** Point the playhead at a track without playing (e.g. clicking the overview). */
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
export function auditionEdge(trackId: string, edge: 'start' | 'end', delayMs = 0) {
  clearTimeout(auditionTimer);
  const go = () => {
    const s = usePlayback.getState();
    if (!s.playing || s.trackId !== trackId) return;
    const t = useEditor.getState().tracks.find((x) => x.id === trackId);
    if (!t) return;
    s.play(trackId, edge === 'start' ? t.start : Math.max(t.start, t.end - END_PREROLL_SEC));
  };
  if (delayMs > 0) auditionTimer = setTimeout(go, delayMs);
  else go();
}

// Stop when the track that is sounding is removed (Quitar, undo of a split,
// a join, a new analysis…): it would keep playing with no row to show it.
// A track already in "Removed tracks" can still be played from there.
useEditor.subscribe((next, prev) => {
  const { trackId, playing } = usePlayback.getState();
  if (!playing || !trackId || next.tracks === prev.tracks) return;
  const now = next.tracks.find((t) => t.id === trackId);
  const before = prev.tracks.find((t) => t.id === trackId);
  if (!now || (now.removed && !before?.removed)) usePlayback.getState().pause();
});
