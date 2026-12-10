import { palette } from './theme';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};

describe('song and piece colours', () => {
  it.each(['light', 'dark'] as const)('stand out from the page and the rows in %s (≥ 3:1)', (scheme) => {
    const p = palette[scheme];
    for (const c of [...p.songs, ...p.segments]) {
      expect(contrast(c, p.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c, p.bg)).toBeGreaterThanOrEqual(3);
    }
  });

  it('are all different', () => {
    for (const scheme of ['light', 'dark'] as const) expect(new Set(palette[scheme].songs).size).toBe(8);
  });
});
