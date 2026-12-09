import { useJamuraiColors } from '../../app/useJamuraiColors';

/** Flat, silent tape with one splice mark: the empty-state drawing. */
export function TapeLine() {
  const c = useJamuraiColors();
  return (
    <svg className="tape-line" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" y1="20" x2="600" y2="20" stroke={c.wave} strokeWidth="2" strokeDasharray="2 4" />
      <line x1="290" y1="36" x2="310" y2="4" stroke={c.cut} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
