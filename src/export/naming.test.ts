import { fromDetected, link, type Track } from '../state/tracks';
import { buildPlan, planTree, sanitize, zipName, type NamingOptions } from './naming';

const opts = (o: Partial<NamingOptions> = {}): NamingOptions => ({
  numbering: 'rehearsal',
  prefix: '2026-12-09',
  addSong: true,
  favoriteText: 'FAVORITA',
  rootFolder: '',
  extension: 'mp3',
  favoritesOnly: false,
  folderPerTag: false,
  words: { track: 'Pista' },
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

const paths = (t: Track[], o: Partial<NamingOptions> = {}) => buildPlan(t, opts(o)).map((i) => i.path);

describe('file names', () => {
  it('defaults to date - NN - song - name FAVORITA', () => {
    expect(paths(tracks())).toEqual([
      '2026-12-09 - 01 - Canción 1.mp3',
      '2026-12-09 - 02 - Ruta 66 FAVORITA.mp3',
      '2026-12-09 - 03 - Pista 03.mp3',
    ]);
  });

  it('puts the song first and then the name of the take, unless asked not to', () => {
    const t = tracks();
    t[2]!.tag = 'Ruta 66';
    t[2]!.name = 'versión lenta';
    expect(paths(t)[1]).toBe('2026-12-09 - 02 - Ruta 66 - versión lenta FAVORITA.mp3');
    expect(paths(t, { addSong: false })[1]).toBe('2026-12-09 - 02 - versión lenta FAVORITA.mp3');
    t[2]!.name = 'ruta 66';
    expect(paths(t)[1]).toBe('2026-12-09 - 02 - ruta 66 FAVORITA.mp3');
  });

  it('leaves out the prefix, the number or the favorite text when empty', () => {
    expect(paths(tracks(), { prefix: '', numbering: 'none', favoriteText: '', extension: 'wav' })).toEqual([
      'Canción 1.wav',
      'Ruta 66.wav',
      'Pista 03.wav',
    ]);
    expect(paths(tracks(), { prefix: 'Los Ensayos', favoriteText: 'TOP' })[1]).toBe(
      'Los Ensayos - 02 - Ruta 66 TOP.mp3',
    );
  });

  it('numbers within each song; tracks without a song count among themselves', () => {
    const t = tracks();
    t[3]!.tag = 'Canción 1';
    expect(paths(t, { numbering: 'song', prefix: '' })).toEqual([
      '01 - Canción 1.mp3',
      '01 - Ruta 66 FAVORITA.mp3',
      '02 - Canción 1.mp3',
    ]);
  });

  it('keeps rehearsal numbers when saving only favorites', () => {
    expect(paths(tracks(), { favoritesOnly: true })).toEqual(['2026-12-09 - 02 - Ruta 66 FAVORITA.mp3']);
  });

  it('adds a suffix to repeated names', () => {
    const t = tracks();
    t[3]!.tag = 'Canción 1';
    expect(paths(t, { numbering: 'none', prefix: '', extension: 'wav' })).toEqual([
      'Canción 1.wav',
      'Ruta 66 FAVORITA.wav',
      'Canción 1 (2).wav',
    ]);
  });

  it('puts each song in its folder and tracks without a song at the root', () => {
    expect(paths(tracks(), { folderPerTag: true, prefix: '' })).toEqual([
      'Canción 1/01 - Canción 1.mp3',
      '02 - Ruta 66 FAVORITA.mp3',
      '03 - Pista 03.mp3',
    ]);
    expect(
      planTree(buildPlan(tracks(), opts({ folderPerTag: true })), 'Jamurai_2026-12-09.zip')[0]!.children,
    ).toHaveLength(3);
  });

  it('puts everything inside the main folder when there is one', () => {
    expect(paths(tracks(), { rootFolder: 'Ensayo: 9 dic', folderPerTag: true, prefix: '' })[0]).toBe(
      'Ensayo- 9 dic/Canción 1/01 - Canción 1.mp3',
    );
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
