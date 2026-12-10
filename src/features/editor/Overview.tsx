import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { cue, usePlayback } from '../../state/playback';
import { heads, numbering, segmentsOf, toAbsolute, toLocal, type Track } from '../../state/tracks';

const toAbsoluteOrNull = (segs: Track[], local: number) => toAbsolute(segs, local)?.at ?? null;
import { useCanvas } from './useCanvas';
import { useEnvelope } from './useEnvelope';
import { drawWave, timeToX, xToTime } from './wave';
import { songColor } from '../../state/songs';

/** Rows with their segments: a join is drawn as its parts (3a, 3b…). */
function rowsOf(tracks: Track[]) {
  const nums = numbering(tracks);
  return heads(tracks).map((h) => ({ head: h, n: nums.get(h.id)!, segments: segmentsOf(tracks, h.id) }));
}

/** The whole rehearsal with its cuts. Click to jump to a track. */
export function Overview({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const data = useEnvelope();
  const c = useJamuraiColors();
  const { ref, width, height, dpr } = useCanvas();
  const tracks = useEditor((s) => s.tracks);
  const activeId = useEditor((s) => s.activeId);
  const songs = useEditor((s) => s.songs);
  const duration = useEditor((s) => s.durationSec);
  const playhead = usePlayback((s) => {
    if (!s.trackId) return null;
    const segs = segmentsOf(useEditor.getState().tracks, s.trackId);
    const hit = toAbsoluteOrNull(segs, s.position);
    return hit;
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data || !width) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    const waveH = height - 18 * dpr;
    const rows = rowsOf(tracks);
    const segs = rows.flatMap((r) =>
      r.segments.map((seg, i) => ({
        seg,
        row: r,
        label: String(r.n).padStart(2, '0') + (r.segments.length > 1 ? String.fromCharCode(97 + (i % 26)) : ''),
      })),
    );
    for (const { seg, row } of segs) {
      if (row.head.id !== activeId) continue;
      const x0 = timeToX(seg.start, 0, duration, width);
      const x1 = timeToX(seg.end, 0, duration, width);
      ctx.fillStyle = c.primary + '1f';
      ctx.fillRect(x0, 0, x1 - x0, waveH);
      ctx.fillStyle = c.primary;
      ctx.fillRect(x0, waveH + 1 * dpr, x1 - x0, 3 * dpr);
    }
    drawWave(ctx, data.env, data.scale, 0, duration, width, waveH, c);
    // Each row in the colour of its song.
    for (const { seg, row } of segs) {
      const color = songColor(c.songs, songs, row.head.tag);
      if (!color) continue;
      const x0 = Math.floor(timeToX(seg.start, 0, duration, width));
      const x1 = Math.ceil(timeToX(seg.end, 0, duration, width));
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, x1 - x0, waveH);
      ctx.clip();
      ctx.clearRect(x0, 0, x1 - x0, waveH);
      if (row.head.id === activeId) {
        ctx.fillStyle = c.primary + '1f';
        ctx.fillRect(x0, 0, x1 - x0, waveH);
      }
      drawWave(ctx, data.env, data.scale, 0, duration, width, waveH, { ...c, wave: color });
      ctx.restore();
    }
    ctx.strokeStyle = c.cut;
    ctx.lineWidth = 2.5 * dpr;
    ctx.lineCap = 'round';
    const slant = 6 * dpr;
    for (const { seg } of segs) {
      for (const edge of [seg.start, seg.end]) {
        if (edge <= 0.01 || edge >= duration - 0.01) continue;
        const x = timeToX(edge, 0, duration, width);
        ctx.beginPath();
        ctx.moveTo(x - slant, waveH);
        ctx.lineTo(x + slant, 0);
        ctx.stroke();
      }
    }
    ctx.font = `600 ${11 * dpr}px 'Archivo Variable', sans-serif`;
    ctx.textAlign = 'center';
    for (const { seg, row, label } of segs) {
      const x0 = timeToX(seg.start, 0, duration, width);
      const x1 = timeToX(seg.end, 0, duration, width);
      if (x1 - x0 < (label.length > 2 ? 28 : 22) * dpr) continue;
      ctx.fillStyle = row.head.id === activeId ? c.primary : c.text + 'a0';
      ctx.fillText(label, (x0 + x1) / 2, height - 3 * dpr);
    }
    if (playhead !== null) {
      ctx.fillStyle = c.cue;
      ctx.fillRect(Math.round(timeToX(playhead, 0, duration, width)), 0, 2 * dpr, waveH);
    }
  }, [ref, data, width, height, dpr, tracks, songs, activeId, duration, playhead, c]);

  if (!data) return null;

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const at = xToTime(e.clientX - rect.left, 0, duration, rect.width);
    const segs = rowsOf(tracks).flatMap((r) => r.segments.map((seg) => ({ seg, row: r })));
    const dist = (s: Track) => Math.min(Math.abs(s.start - at), Math.abs(s.end - at));
    const hit =
      segs.find(({ seg }) => at >= seg.start && at <= seg.end) ??
      segs.reduce<(typeof segs)[number] | undefined>(
        (best, x) => (!best || dist(x.seg) < dist(best.seg) ? x : best),
        undefined,
      );
    if (!hit) return;
    const { seg, row } = hit;
    cue(row.head.id, toLocal(row.segments, seg.id, Math.max(seg.start, Math.min(at, seg.end))));
    document.getElementById(`track-${row.head.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <div className="overview">
      <canvas
        ref={ref}
        className="overview-canvas"
        role="img"
        aria-label={t('editor.overviewLabel', { count: heads(tracks).length, duration: formatClock(duration) })}
        onClick={onClick}
      />
      {children}
    </div>
  );
}
