import { useEffect } from 'react';
import { filtered, useEditor } from '../../state/editor';
import { usePlayback } from '../../state/playback';

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
    el.getAttribute('role') === 'slider' ||
    el.closest('.ant-select, .ant-slider, .ant-input-number') !== null);

/**
 * Space play/pause, ←/→ ±5 s, ↑/↓ previous/next track,
 * Cmd/Ctrl+Z undo, Cmd/Ctrl+Shift+Z (or Ctrl+Y) redo.
 */
export function useShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const editor = useEditor.getState();
      const playback = usePlayback.getState();

      if (mod && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) {
        if (isTyping(e.target)) return;
        e.preventDefault();
        if (e.key === 'y' || e.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (mod || e.altKey || isTyping(e.target)) return;

      if (e.key === ' ') {
        if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
        e.preventDefault();
        playback.toggle();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (!playback.trackId) return;
        e.preventDefault();
        playback.seekBy(e.key === 'ArrowLeft' ? -5 : 5);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const list = filtered(editor.tracks, editor.filter);
        const i = list.findIndex((t) => t.id === (playback.trackId ?? editor.activeId));
        const next = list[i + (e.key === 'ArrowUp' ? -1 : 1)] ?? (i < 0 ? list[0] : undefined);
        if (!next) return;
        e.preventDefault();
        if (playback.playing) playback.play(next.id, next.start);
        else {
          editor.setActive(next.id);
          usePlayback.setState({ trackId: next.id, position: next.start });
        }
        // Move focus too, so Space then acts on the new track.
        document
          .querySelector<HTMLButtonElement>(`#track-${next.id} .track-time button`)
          ?.focus({ preventScroll: true });
        document.getElementById(`track-${next.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
