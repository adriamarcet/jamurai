import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { cue, usePlayback } from '../../state/playback';
import { numbering, visible } from '../../state/tracks';
import { useCanvas } from './useCanvas';
import { useEnvelope } from './useEnvelope';
import { drawWave, timeToX, xToTime } from './wave';

/** The whole rehearsal with its cuts. Click to jump to a track. */
export function Overview() {
  const { t } = useTranslation();
  const data = useEnvelope();
  const c = useJamuraiColors();
  const { ref, width, height, dpr } = useCanvas();
  const tracks = useEditor((s) => s.tracks);
  const activeId = useEditor((s) => s.activeId);
  const duration = useEditor((s) => s.durationSec);
  const playhead = usePlayback((s) => (s.trackId ? s.position : null));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data || !width) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    const waveH = height - 18 * dpr;
    const kept = visible(tracks);
    const nums = numbering(tracks);
    const active = kept.find((k) => k.id === activeId);
    if (active) {
      const x0 = timeToX(active.start, 0, duration, width);
      const x1 = timeToX(active.end, 0, duration, width);
      ctx.fillStyle = c.primary + '1f';
      ctx.fillRect(x0, 0, x1 - x0, waveH);
      ctx.fillStyle = c.primary;
      ctx.fillRect(x0, waveH + 1 * dpr, x1 - x0, 3 * dpr);
    }
    drawWave(ctx, data.env, data.scale, 0, duration, width, waveH, c);
    ctx.strokeStyle = c.cut;
    ctx.lineWidth = 2.5 * dpr;
    ctx.lineCap = 'round';
    const slant = 6 * dpr;
    for (const k of kept) {
      for (const edge of [k.start, k.end]) {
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
    for (const k of kept) {
      const x0 = timeToX(k.start, 0, duration, width);
      const x1 = timeToX(k.end, 0, duration, width);
      if (x1 - x0 < 22 * dpr) continue;
      ctx.fillStyle = k.id === activeId ? c.primary : c.text + 'a0';
      ctx.fillText(String(nums.get(k.id)).padStart(2, '0'), (x0 + x1) / 2, height - 3 * dpr);
    }
    if (playhead !== null) {
      ctx.fillStyle = c.cue;
      ctx.fillRect(Math.round(timeToX(playhead, 0, duration, width)), 0, 2 * dpr, waveH);
    }
  }, [ref, data, width, height, dpr, tracks, activeId, duration, playhead, c]);

  if (!data) return null;

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const at = xToTime(e.clientX - rect.left, 0, duration, rect.width);
    const kept = visible(tracks);
    const hit =
      kept.find((k) => at >= k.start && at <= k.end) ??
      kept.reduce<(typeof kept)[number] | undefined>(
        (best, k) =>
          !best ||
          Math.min(Math.abs(k.start - at), Math.abs(k.end - at)) <
            Math.min(Math.abs(best.start - at), Math.abs(best.end - at))
            ? k
            : best,
        undefined,
      );
    if (!hit) return;
    cue(hit.id, Math.max(hit.start, Math.min(at, hit.end)));
    document.getElementById(`track-${hit.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <div className="overview">
      <canvas
        ref={ref}
        className="overview-canvas"
        role="img"
        aria-label={t('editor.overviewLabel', { count: visible(tracks).length, duration: formatClock(duration) })}
        onClick={onClick}
      />
    </div>
  );
}
