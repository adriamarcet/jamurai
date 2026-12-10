import { fromDetected, link, type Track } from '../state/tracks';
import { buildPlan, planTree, sanitize, zipName, type NamingOptions } from './naming';

const words = { favorite: 'FAVORITA', track: 'Pista', noTag: 'Sin canción' };
const opts = (o: Partial<NamingOptions> = {}): NamingOptions => ({
  template: 'date-number-title',
  date: '2026-12-09',
  extension: 'mp3',
  favoritesOnly: false,
  folderPerTag: false,
  words,
  ...o,
});

function tracks(): Track[] {
  const t = fromDetected([
    { start: 0, end: 10, short: false },
    { start: 12, end: 14, short: true },
    { start: 20, end: 30, short: false },
    { start: 40, end: 50, short: false },
  ]);
  t[0]!.tag = 'Canción 1';
  t[2]!.name = 'Ruta 66';
  t[2]!.favorite = true;
  return t;
}

describe('file names', () => {
  it('follows the default template with two-digit numbers and FAVORITA', () => {
    expect(buildPlan(tracks(), opts()).map((i) => i.path)).toEqual([
      '2026-12-09 - 01 - Canción 1.mp3',
      '2026-12-09 - 02 - Ruta 66 FAVORITA.mp3',
      '2026-12-09 - 03 - Pista 03.mp3',
    ]);
  });

  it('puts the tag first and then the name typed for the take', () => {
    const t = tracks();
    t[2]!.tag = 'Ruta 66';
    t[2]!.name = 'versión lenta';
    expect(buildPlan(t, opts())[1]!.path).toBe('2026-12-09 - 02 - Ruta 66 - versión lenta FAVORITA.mp3');
    t[2]!.name = 'ruta 66';
    expect(buildPlan(t, opts())[1]!.path).toBe('2026-12-09 - 02 - Ruta 66 FAVORITA.mp3');
  });

  it('keeps rehearsal numbers when saving only favorites', () => {
    expect(buildPlan(tracks(), opts({ favoritesOnly: true })).map((i) => i.path)).toEqual([
      '2026-12-09 - 02 - Ruta 66 FAVORITA.mp3',
    ]);
  });

  it('adds a suffix to repeated names', () => {
    const t = tracks();
    t[3]!.tag = 'Canción 1';
    expect(buildPlan(t, opts({ template: 'title', extension: 'wav' })).map((i) => i.path)).toEqual([
      'Canción 1.wav',
      'Ruta 66 FAVORITA.wav',
      'Canción 1 (2).wav',
    ]);
  });

  it('puts each tag in its own folder', () => {
    const paths = buildPlan(tracks(), opts({ folderPerTag: true, template: 'number-title' })).map((i) => i.path);
    expect(paths).toEqual([
      'Canción 1/01 - Canción 1.mp3',
      'Sin canción/02 - Ruta 66 FAVORITA.mp3',
      'Sin canción/03 - Pista 03.mp3',
    ]);
    expect(
      planTree(buildPlan(tracks(), opts({ folderPerTag: true })), 'Jamurai_2026-12-09.zip')[0]!.children,
    ).toHaveLength(2);
  });

  it('writes a join as one file with its pieces in order, numbered where it starts', () => {
    const t0 = tracks();
    const plan = buildPlan(link(t0, t0[0]!.id, t0[3]!.id)!, opts());
    expect(plan.map((i) => i.path)).toEqual([
      '2026-12-09 - 01 - Canción 1.mp3',
      '2026-12-09 - 02 - Ruta 66 FAVORITA.mp3',
    ]);
    expect(plan[0]!.segments).toEqual([
      { start: 0, end: 10 },
      { start: 40, end: 50 },
    ]);
  });

  it('removes characters that break file systems', () => {
    expect(sanitize('AC/DC: Back in Black?', 'x')).toBe('AC-DC- Back in Black-');
    expect(sanitize(' ... ', 'Pista 1')).toBe('Pista 1');
  });

  it('names the ZIP Jamurai_YYYY-MM-DD.zip', () => {
    expect(zipName('2026-12-09')).toBe('Jamurai_2026-12-09.zip');
  });
});
