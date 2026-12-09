/** `3:05`, `1:02:03`. Rounds down to whole seconds. */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** `3:05.4`: with tenths, for fine positions such as cut points. */
export function formatPrecise(sec: number): string {
  const s = Math.max(0, sec);
  return `${formatClock(s)}.${Math.floor((s * 10) % 10)}`;
}
