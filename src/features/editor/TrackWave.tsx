import { Tooltip } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { formatClock, formatPrecise } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { auditionEdge, cue, usePlayback } from '../../state/playback';
import {
  chainLength,
  fadeCurve,
  fadeLengths,
  MIN_TRACK_SEC,
  toAbsolute,
  toLocal,
  type Track,
} from '../../state/tracks';
import { useCanvas } from './useCanvas';
import { useEnvelope } from './useEnvelope';
import { drawWave, timeToX } from './wave';

type Edge = 'start' | 'end';
const LOUPE_SEC = 2;

function useWindow(track: Track, duration: number, frozen: boolean): [number, number] {
  const a = Math.min(track.start, track.origStart);
  const b = Math.max(track.end, track.origEnd);
  const pad = Math.max(5, (b - a) * 0.06);
  const w0 = Math.max(0, a - pad);
  const w1 = Math.min(duration, b + pad);
  // While a handle is dragged the view stays still, so the handle follows the pointer.
  const [win, setWin] = useState<[number, number]>([w0, w1]);
  if (!frozen && (win[0] !== w0 || win[1] !== w1)) setWin([w0, w1]);
  return frozen ? win : [w0, w1];
}

/** Zoomed view around a handle while it is being moved. */
function Loupe({ at, track, left }: { at: number; track: Track; left: string }) {
  const { t } = useTranslation();
  const data = useEnvelope();
  const c = useJamuraiColors();
  const { ref, width, height, dpr } = useCanvas();
  const t0 = at - LOUPE_SEC;
  const t1 = at + LOUPE_SEC;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data || !width) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    drawWave(ctx, data.env, data.scale, t0, t1, width, height, c, track);
    ctx.fillStyle = c.cut;
    ctx.fillRect(Math.round(width / 2) - dpr, 0, 3 * dpr, height);
  }, [ref, data, width, height, dpr, t0, t1, c, track]);

  return (
    <div className="loupe" style={{ left }} aria-hidden="true">
      <canvas ref={ref} className="loupe-canvas" />
      <span className="loupe-time">{t('editor.loupe', { time: formatPrecise(at) })}</span>
    </div>
  );
}

/** Minimum on-screen width of a fade, so a 0.5 s fade is visible on long tracks. */
const FADE_MIN_PX = 28;

/**
 * Fades as in a DAW: the area above the gain curve is veiled and the curve is
 * drawn as a line, from the handle inwards, as long as the fade that is heard.
 * Never narrower than FADE_MIN_PX. `rowLength` is the whole track or join,
 * which decides how long its fades are.
 */
function drawFades(
  ctx: CanvasRenderingContext2D,
  view: Track,
  rowLength: number,
  t0: number,
  t1: number,
  width: number,
  height: number,
  dpr: number,
  c: { surface: string; text: string },
) {
  const len = fadeLengths(rowLength);
  const px = (sec: number) => Math.max((sec / (t1 - t0)) * width, FADE_MIN_PX * dpr);
  const ramps: [number, number][] = [];
  if (view.fadeIn) ramps.push([timeToX(view.start, t0, t1, width), px(len.fadeIn)]);
  if (view.fadeOut) ramps.push([timeToX(view.end, t0, t1, width), -px(len.fadeOut)]);
  const STEPS = 24;
  for (const [x, dx] of ramps) {
    // From the handle (silent) to x + dx (full gain).
    const curve: [number, number][] = [];
    for (let i = 0; i <= STEPS; i++) curve.push([x + (dx * i) / STEPS, height * (1 - fadeCurve(i / STEPS))]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + dx, 0);
    for (let i = STEPS; i >= 0; i--) ctx.lineTo(curve[i]![0], curve[i]![1]);
    ctx.closePath();
    ctx.fillStyle = c.surface + 'd9';
    ctx.fill();
    ctx.beginPath();
    curve.forEach(([cx, cy], i) => (i ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy)));
    ctx.strokeStyle = c.text;
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
  }
}

/**
 * Waveform of one segment with its handles: a single track, or the segment
 * of a join chosen with its chip. `segments` is the whole row, for the
 * playhead and the fades at its ends.
 */
export function TrackWave({
  track,
  head,
  segments,
  label,
  color,
}: {
  track: Track;
  head: Track;
  segments: Track[];
  label: string;
  color?: string;
}) {
  const { t } = useTranslation();
  const data = useEnvelope();
  const c = useJamuraiColors();
  const { ref, width, height, dpr } = useCanvas();
  const duration = useEditor((s) => s.durationSec);
  const trim = useEditor((s) => s.trim);
  const local = usePlayback((s) => (s.trackId === head.id ? s.position : null));
  const hit = local !== null ? toAbsolute(segments, local) : null;
  const playhead = hit && hit.seg.id === track.id ? hit.at : null;
  const first = segments[0]?.id === track.id;
  const last = segments.at(-1)?.id === track.id;
  const [drag, setDrag] = useState<{ edge: Edge; value: number } | null>(null);
  const [focused, setFocused] = useState<Edge | null>(null);
  const [t0, t1] = useWindow(track, duration, drag !== null);
  const boxRef = useRef<HTMLDivElement>(null);

  const view = useMemo(
    () => ({
      ...track,
      fadeIn: first && head.fadeIn,
      fadeOut: last && head.fadeOut,
      ...(drag ? { [drag.edge]: drag.value } : {}),
    }),
    [drag, track, first, last, head.fadeIn, head.fadeOut],
  );
  const colors = useMemo(() => (color ? { ...c, wave: color } : c), [c, color]);
  // The fades follow the row as it would sound, including a handle being dragged.
  const rowLength = chainLength(segments.map((s) => (s.id === view.id ? view : s)));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data || !width) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    drawWave(ctx, data.env, data.scale, t0, t1, width, height, colors, view);
    drawFades(ctx, view, rowLength, t0, t1, width, height, dpr, c);
    // Original cut, when the handles have moved away from it.
    ctx.fillStyle = c.cut + '80';
    for (const o of [track.origStart, track.origEnd]) {
      if (Math.abs(o - view.start) > 0.05 && Math.abs(o - view.end) > 0.05) {
        for (let y = 0; y < height; y += 6 * dpr) ctx.fillRect(Math.round(timeToX(o, t0, t1, width)), y, dpr, 3 * dpr);
      }
    }
    if (playhead !== null) {
      ctx.fillStyle = c.cue;
      ctx.fillRect(Math.round(timeToX(playhead, t0, t1, width)), 0, 2 * dpr, height);
    }
  }, [ref, data, width, height, dpr, t0, t1, c, colors, view, track.origStart, track.origEnd, playhead, rowLength]);

  const timeAt = (clientX: number) => {
    const rect = boxRef.current!.getBoundingClientRect();
    return t0 + ((clientX - rect.left) / rect.width) * (t1 - t0);
  };

  const clampEdge = (edge: Edge, v: number) =>
    edge === 'start'
      ? Math.max(0, Math.min(v, track.end - MIN_TRACK_SEC))
      : Math.min(duration, Math.max(v, track.start + MIN_TRACK_SEC));

  const onHandleDown = (edge: Edge) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.focus();
    let value = track[edge];
    setDrag({ edge, value });
    const move = (ev: PointerEvent) => {
      value = clampEdge(edge, timeAt(ev.clientX));
      setDrag({ edge, value });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (Math.abs(value - track[edge]) > 1e-3) {
        trim(track.id, { [edge]: value });
        auditionEdge(track.id, edge);
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onHandleKey = (edge: Edge) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    const delta = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    trim(track.id, { [edge]: clampEdge(edge, track[edge] + delta) });
    auditionEdge(track.id, edge, 250);
  };

  const onWaveClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const at = timeAt(e.clientX);
    cue(head.id, toLocal(segments, track.id, Math.max(track.start, Math.min(at, track.end))));
  };

  const loupeEdge = drag?.edge ?? focused;
  const pct = (v: number) => `${((v - t0) / (t1 - t0)) * 100}%`;

  return (
    <div className="track-wave">
      <div className="track-wave-box" ref={boxRef} onClick={onWaveClick}>
        <canvas ref={ref} className="track-wave-canvas" aria-hidden="true" />
        {(['start', 'end'] as const).map((edge) => (
          <Tooltip
            key={edge}
            title={t('editor.handleHint')}
            trigger={['hover']}
            mouseEnterDelay={0.4}
            open={drag ? false : undefined}
          >
            <div
              className={`handle handle-${edge}${drag?.edge === edge ? ' dragging' : ''}`}
              style={{ left: pct(view[edge]) }}
              role="slider"
              tabIndex={0}
              aria-label={t(edge === 'start' ? 'editor.handleStart' : 'editor.handleEnd', { track: label })}
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(view[edge] * 10) / 10}
              aria-valuetext={formatClock(view[edge])}
              onPointerDown={onHandleDown(edge)}
              onKeyDown={onHandleKey(edge)}
              onFocus={() => setFocused(edge)}
              onBlur={() => setFocused(null)}
              onClick={(e) => e.stopPropagation()}
            />
          </Tooltip>
        ))}
        {loupeEdge && (
          <Loupe at={view[loupeEdge]} track={view} left={`clamp(120px, ${pct(view[loupeEdge])}, calc(100% - 120px))`} />
        )}
      </div>
    </div>
  );
}

/**
 * A join as one waveform: its segments side by side, each in its own colour,
 * with a pencil cut at every splice. No handles: each segment is trimmed on
 * its own after choosing its chip.
 */
export function JoinWave({ head, segments, label }: { head: Track; segments: Track[]; label: string }) {
  const { t } = useTranslation();
  const data = useEnvelope();
  const c = useJamuraiColors();
  const { ref, width, height, dpr } = useCanvas();
  const playhead = usePlayback((s) => (s.trackId === head.id ? s.position : null));
  const total = segments.reduce((s, x) => s + x.end - x.start, 0);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data || !width || total <= 0) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    let acc = 0;
    segments.forEach((seg, i) => {
      const x0 = Math.round(timeToX(acc, 0, total, width));
      acc += seg.end - seg.start;
      const x1 = Math.round(timeToX(acc, 0, total, width));
      if (x1 <= x0) return;
      ctx.save();
      ctx.translate(x0, 0);
      drawWave(ctx, data.env, data.scale, seg.start, seg.end, x1 - x0, height, {
        ...c,
        wave: segmentColor(c, i),
      });
      ctx.restore();
    });
    drawFades(ctx, { ...head, start: 0, end: total }, total, 0, total, width, height, dpr, c);
    ctx.strokeStyle = c.cut;
    ctx.lineWidth = 2.5 * dpr;
    ctx.lineCap = 'round';
    const slant = 5 * dpr;
    acc = 0;
    for (const seg of segments.slice(0, -1)) {
      acc += seg.end - seg.start;
      const x = timeToX(acc, 0, total, width);
      ctx.beginPath();
      ctx.moveTo(x - slant, height);
      ctx.lineTo(x + slant, 0);
      ctx.stroke();
    }
    if (playhead !== null) {
      ctx.fillStyle = c.cue;
      ctx.fillRect(Math.round(timeToX(playhead, 0, total, width)), 0, 2 * dpr, height);
    }
  }, [ref, data, width, height, dpr, c, head, segments, total, playhead]);

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    cue(head.id, Math.max(0, Math.min(total, ((e.clientX - rect.left) / rect.width) * total)));
  };

  return (
    <div className="track-wave">
      <div
        className="track-wave-box"
        onClick={onClick}
        role="img"
        aria-label={t('editor.joinWave', { track: label, count: segments.length })}
      >
        <canvas ref={ref} className="track-wave-canvas" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Colour of the i-th segment of a join (the chips use the same). */
export function segmentColor(c: { segments: readonly string[] }, i: number): string {
  return c.segments[i % c.segments.length]!;
}
