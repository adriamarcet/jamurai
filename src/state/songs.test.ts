import { useEditor } from './editor';
import { addSong, deleteSong, normalizeSongs, renameSong, songColor, songCounts } from './songs';
import { fromDetected, link, setTag } from './tracks';

const tracks = () =>
  fromDetected([
    { start: 0, end: 10, short: false },
    { start: 20, end: 30, short: false },
    { start: 40, end: 50, short: false },
  ]);

describe('songs', () => {
  it('adds a song once, whatever the case', () => {
    const a = addSong([], ' Ruta 66 ')!;
    expect(a).toEqual({ songs: ['Ruta 66'], name: 'Ruta 66' });
    expect(addSong(a.songs, 'ruta 66')).toEqual({ songs: ['Ruta 66'], name: 'Ruta 66' });
    expect(addSong([], '   ')).toBeNull();
  });

  it('renames on every track, and merges into an existing song', () => {
    let t = tracks();
    t = setTag(setTag(t, t[0]!.id, 'Intro'), t[1]!.id, 'Ruta 66');
    const r = renameSong(t, ['Intro', 'Ruta 66'], 'Intro', 'Obertura')!;
    expect(r.songs).toEqual(['Obertura', 'Ruta 66']);
    expect(r.tracks[0]!.tag).toBe('Obertura');
    const m = renameSong(t, ['Intro', 'Ruta 66'], 'Intro', 'ruta 66')!;
    expect(m.songs).toEqual(['Ruta 66']);
    expect(m.tracks.map((x) => x.tag)).toEqual(['Ruta 66', 'Ruta 66', null]);
  });

  it('deletes a song and leaves its tracks without one', () => {
    let t = tracks();
    t = setTag(t, t[0]!.id, 'Intro');
    const d = deleteSong(t, ['Intro'], 'Intro');
    expect(d.songs).toEqual([]);
    expect(d.tracks[0]!.tag).toBeNull();
  });

  it('counts rows (a join counts once) and keeps colours by creation order', () => {
    let t = tracks();
    t = setTag(setTag(t, t[0]!.id, 'B'), t[2]!.id, 'B');
    t = link(t, t[0]!.id, t[1]!.id)!;
    expect(songCounts(t).get('B')).toBe(2);
    expect(normalizeSongs(['A'], t)).toEqual(['A', 'B']);
    const colors = ['#1', '#2'];
    expect(songColor(colors, ['A', 'B', 'C'], 'C')).toBe('#1');
    expect(songColor(colors, ['A', 'B'], null)).toBeUndefined();
  });
});

describe('songs in the editor', () => {
  it('creates a song when a track gets a new tag, and undo takes both back', () => {
    const ed = useEditor.getState();
    ed.init(
      [
        { start: 0, end: 10, short: false },
        { start: 20, end: 30, short: false },
      ],
      40,
    );
    const id = useEditor.getState().tracks[0]!.id;
    useEditor.getState().setTag(id, 'Intro');
    expect(useEditor.getState().songs).toEqual(['Intro']);
    useEditor.getState().renameSong('Intro', 'Obertura');
    expect(useEditor.getState().tracks[0]!.tag).toBe('Obertura');
    useEditor.getState().undo();
    expect(useEditor.getState().songs).toEqual(['Intro']);
    useEditor.getState().undo();
    expect(useEditor.getState().songs).toEqual([]);
    expect(useEditor.getState().tracks[0]!.tag).toBeNull();
  });
});
