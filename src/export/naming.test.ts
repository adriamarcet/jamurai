import { fromDetected, link, type Track } from '../state/tracks';
import { buildPlan, planTree, sanitize, zipName, type NamingOptions } from './naming';

const opts = (o: Partial<NamingOptions> = {}): NamingOptions => ({
  numbering: 'rehearsal',
  prefix: '2026-12-09',
  addTag: false,
  favoriteText: 'FAVORITA',
  rootFolder: '',
  extension: 'mp3',
  favoritesOnly: false,
  folderPerTag: true,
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
  it('defaults to a folder per tag and date - NN - name FAVORITA, with "Pista NN" when unnamed', () => {
    expect(paths(tracks())).toEqual([
      'Canción 1/2026-12-09 - 01 - Pista 01.mp3',
      '2026-12-09 - 02 - Ruta 66 FAVORITA.mp3',
      '2026-12-09 - 03 - Pista 03.mp3',
    ]);
  });

  it('never uses the tag as the name; puts it first only when asked', () => {
    const t = tracks();
    t[2]!.tag = 'Ruta 66';
    t[2]!.name = 'versión lenta';
    const flat = { folderPerTag: false };
    expect(paths(t, flat)[1]).toBe('2026-12-09 - 02 - versión lenta FAVORITA.mp3');
    expect(paths(t, { ...flat, addTag: true })[1]).toBe('2026-12-09 - 02 - Ruta 66 - versión lenta FAVORITA.mp3');
    expect(paths(t, { ...flat, addTag: true })[0]).toBe('2026-12-09 - 01 - Canción 1 - Pista 01.mp3');
    t[2]!.name = 'ruta 66';
    expect(paths(t, { ...flat, addTag: true })[1]).toBe('2026-12-09 - 02 - ruta 66 FAVORITA.mp3');
  });

  it('leaves out the prefix, the number or the favorite text when empty', () => {
    expect(
      paths(tracks(), { prefix: '', numbering: 'none', favoriteText: '', extension: 'wav', folderPerTag: false }),
    ).toEqual(['Pista 01.wav', 'Ruta 66.wav', 'Pista 03.wav']);
    expect(paths(tracks(), { prefix: 'Los Ensayos', favoriteText: 'TOP' })[1]).toBe(
      'Los Ensayos - 02 - Ruta 66 TOP.mp3',
    );
  });

  it('numbers within each tag; tracks without a tag count among themselves', () => {
    const t = tracks();
    t[3]!.tag = 'Canción 1';
    expect(paths(t, { numbering: 'tag', prefix: '', folderPerTag: false })).toEqual([
      '01 - Pista 01.mp3',
      '01 - Ruta 66 FAVORITA.mp3',
      '02 - Pista 03.mp3',
    ]);
  });

  it('keeps rehearsal numbers when saving only favorites', () => {
    expect(paths(tracks(), { favoritesOnly: true })).toEqual(['2026-12-09 - 02 - Ruta 66 FAVORITA.mp3']);
  });

  it('adds a suffix to repeated names', () => {
    const t = tracks();
    t[3]!.name = 'Ruta 66';
    expect(paths(t, { numbering: 'none', prefix: '', favoriteText: '', extension: 'wav' })).toEqual([
      'Canción 1/Pista 01.wav',
      'Ruta 66.wav',
      'Ruta 66 (2).wav',
    ]);
  });

  it('puts each tag in its folder and tracks without a tag at the root', () => {
    expect(paths(tracks(), { prefix: '' })).toEqual([
      'Canción 1/01 - Pista 01.mp3',
      '02 - Ruta 66 FAVORITA.mp3',
      '03 - Pista 03.mp3',
    ]);
    expect(planTree(buildPlan(tracks(), opts()), 'Jamurai_2026-12-09.zip')[0]!.children).toHaveLength(3);
    expect(paths(tracks(), { prefix: '', folderPerTag: false })[0]).toBe('01 - Pista 01.mp3');
  });

  it('puts everything inside the main folder when there is one', () => {
    expect(paths(tracks(), { rootFolder: 'Ensayo: 9 dic', prefix: '' })[0]).toBe(
      'Ensayo- 9 dic/Canción 1/01 - Pista 01.mp3',
    );
  });

  it('writes a join as one file with its pieces in order, numbered where it starts', () => {
    const t0 = tracks();
    const plan = buildPlan(link(t0, t0[0]!.id, t0[3]!.id)!, opts());
    expect(plan.map((i) => i.path)).toEqual([
      'Canción 1/2026-12-09 - 01 - Pista 01.mp3',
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

describe('tags written into the files', () => {
  const album = { artist: 'Los Jamurai', album: 'Ensayo', genre: 'Rock', date: '2026-12-09' };

  it('has none without album info', () => {
    expect(buildPlan(tracks(), opts())[0]!.tags).toBeUndefined();
  });

  it('titles without prefix, number or favorite text, and numbers as in the file name', () => {
    const plan = buildPlan(tracks(), opts({ album, favoritesOnly: true }));
    expect(plan.map((p) => p.tags)).toEqual([{ ...album, title: 'Ruta 66', track: 2, total: 3, grouping: '' }]);
  });

  it('counts within the tag when numbering within tags, and in rehearsal order when not numbering', () => {
    const t = tracks();
    t[3]!.tag = 'Canción 1';
    expect(buildPlan(t, opts({ album, numbering: 'tag', addTag: true }))[2]!.tags).toMatchObject({
      title: 'Canción 1 - Pista 03',
      track: 2,
      total: 2,
      grouping: 'Canción 1',
    });
    expect(buildPlan(t, opts({ album, numbering: 'none' })).map((p) => p.tags!.track)).toEqual([1, 2, 3]);
  });
});
