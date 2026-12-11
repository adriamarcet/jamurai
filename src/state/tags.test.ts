import { useEditor } from './editor';
import { addTag, deleteTag, normalizeTags, renameTag, tagColor, tagCounts } from './tags';
import { fromDetected, link, setTag } from './tracks';

const tracks = () =>
  fromDetected([
    { start: 0, end: 10, short: false },
    { start: 20, end: 30, short: false },
    { start: 40, end: 50, short: false },
  ]);

describe('tags', () => {
  it('adds a tag once, whatever the case', () => {
    const a = addTag([], ' Ruta 66 ')!;
    expect(a).toEqual({ tags: ['Ruta 66'], name: 'Ruta 66' });
    expect(addTag(a.tags, 'ruta 66')).toEqual({ tags: ['Ruta 66'], name: 'Ruta 66' });
    expect(addTag([], '   ')).toBeNull();
  });

  it('renames on every track, and merges into an existing tag', () => {
    let t = tracks();
    t = setTag(setTag(t, t[0]!.id, 'Intro'), t[1]!.id, 'Ruta 66');
    const r = renameTag(t, ['Intro', 'Ruta 66'], 'Intro', 'Obertura')!;
    expect(r.tags).toEqual(['Obertura', 'Ruta 66']);
    expect(r.tracks[0]!.tag).toBe('Obertura');
    const m = renameTag(t, ['Intro', 'Ruta 66'], 'Intro', 'ruta 66')!;
    expect(m.tags).toEqual(['Ruta 66']);
    expect(m.tracks.map((x) => x.tag)).toEqual(['Ruta 66', 'Ruta 66', null]);
  });

  it('deletes a tag and leaves its tracks without one', () => {
    let t = tracks();
    t = setTag(t, t[0]!.id, 'Intro');
    const d = deleteTag(t, ['Intro'], 'Intro');
    expect(d.tags).toEqual([]);
    expect(d.tracks[0]!.tag).toBeNull();
  });

  it('counts rows (a join counts once) and keeps colours by creation order', () => {
    let t = tracks();
    t = setTag(setTag(t, t[0]!.id, 'B'), t[2]!.id, 'B');
    t = link(t, t[0]!.id, t[1]!.id)!;
    expect(tagCounts(t).get('B')).toBe(2);
    expect(normalizeTags(['A'], t)).toEqual(['A', 'B']);
    const colors = ['#1', '#2'];
    expect(tagColor(colors, ['A', 'B', 'C'], 'C')).toBe('#1');
    expect(tagColor(colors, ['A', 'B'], null)).toBeUndefined();
  });
});

describe('tags in the editor', () => {
  it('creates a tag when a track gets a new tag, and undo takes both back', () => {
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
    expect(useEditor.getState().tags).toEqual(['Intro']);
    useEditor.getState().renameTag('Intro', 'Obertura');
    expect(useEditor.getState().tracks[0]!.tag).toBe('Obertura');
    useEditor.getState().undo();
    expect(useEditor.getState().tags).toEqual(['Intro']);
    useEditor.getState().undo();
    expect(useEditor.getState().tags).toEqual([]);
    expect(useEditor.getState().tracks[0]!.tag).toBeNull();
  });
});
