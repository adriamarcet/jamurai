import type { CutSettings, DetectedTrack, Range } from './types';

export const DEFAULT_SETTINGS: CutSettings = {
  thresholdDb: -20,
  minSilenceSec: 1,
  minTrackSec: 10,
};

export const SETTING_LIMITS = {
  thresholdDb: { min: -60, max: -20, step: 1 },
  minSilenceSec: { min: 1, max: 10, step: 0.5 },
  minTrackSec: { min: 0, max: 60, step: 1 },
} as const satisfies Record<keyof CutSettings, { min: number; max: number; step: number }>;

/** Audio kept on each side of a track, taken from the surrounding silence. */
export const TRACK_MARGIN_SEC = 0.5;

/**
 * Validate a value typed by hand: empty or invalid input keeps the previous
 * value, anything else is clamped to the allowed range.
 */
export function sanitizeSetting(
  key: keyof CutSettings,
  value: number | string | null | undefined,
  previous: number,
): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (n === null || n === undefined || !Number.isFinite(n) || (typeof value === 'string' && value.trim() === '')) {
    return previous;
  }
  const { min, max } = SETTING_LIMITS[key];
  return Math.min(max, Math.max(min, n));
}

/**
 * Silences are runs of windows whose loudness (loudest channel) stays below
 * the threshold for at least `minSilenceSec`.
 */
export function detectSilences(
  rmsDb: Float32Array,
  windowSec: number,
  thresholdDb: number,
  minSilenceSec: number,
  durationSec = rmsDb.length * windowSec,
): Range[] {
  const out: Range[] = [];
  let runStart = -1;
  const close = (endIdx: number) => {
    const start = runStart * windowSec;
    const end = Math.min(durationSec, endIdx * windowSec);
    if (end - start >= minSilenceSec - 1e-9) out.push({ start, end });
    runStart = -1;
  };
  for (let i = 0; i < rmsDb.length; i++) {
    if (rmsDb[i]! < thresholdDb) {
      if (runStart < 0) runStart = i;
    } else if (runStart >= 0) {
      close(i);
    }
  }
  if (runStart >= 0) close(rmsDb.length);
  return out;
}

/**
 * Tracks are the sounding parts between silences. Each one keeps up to
 * `TRACK_MARGIN_SEC` of the silence on each side (never more than half of it,
 * so neighbours never overlap). Short ones are flagged, not dropped.
 */
export function buildTracks(silences: Range[], durationSec: number, minTrackSec: number): DetectedTrack[] {
  const tracks: DetectedTrack[] = [];
  let cursor = 0;
  let prevSilence: Range | null = null;

  const add = (start: number, end: number, before: Range | null, after: Range | null) => {
    if (end - start <= 0) return;
    const padBefore = before
      ? Math.min(TRACK_MARGIN_SEC, (before.end - before.start) / (before.start === 0 ? 1 : 2))
      : 0;
    const padAfter = after
      ? Math.min(TRACK_MARGIN_SEC, (after.end - after.start) / (after.end >= durationSec ? 1 : 2))
      : 0;
    const s = Math.max(0, start - padBefore);
    const e = Math.min(durationSec, end + padAfter);
    tracks.push({ start: s, end: e, short: end - start < minTrackSec });
  };

  for (const silence of silences) {
    add(cursor, silence.start, prevSilence, silence);
    cursor = silence.end;
    prevSilence = silence;
  }
  add(cursor, durationSec, prevSilence, null);
  return tracks;
}

export function detectTracks(
  envelope: { rmsDb: Float32Array; windowSec: number; durationSec: number },
  settings: CutSettings,
): DetectedTrack[] {
  const silences = detectSilences(
    envelope.rmsDb,
    envelope.windowSec,
    settings.thresholdDb,
    settings.minSilenceSec,
    envelope.durationSec,
  );
  return buildTracks(silences, envelope.durationSec, settings.minTrackSec);
}
