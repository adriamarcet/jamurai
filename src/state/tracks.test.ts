import {
  commit,
  fadeGain,
  fromDetected,
  joinWithNext,
  numbering,
  redo,
  removeTrack,
  rename,
  restoreTrack,
  split,
  trim,
  undo,
  visible,
  type History,
  type Track,
} from './tracks';

const base = () =>
  fromDetected([
    { start: 0, end: 60, short: false },
    { start: 62, end: 66, short: true },
    { start: 68, end: 200, short: false },
    { start: 203, end: 400, short: false },
  ]);

describe('track editing', () => {
  it('hides short fragments as removed tracks', () => {
    const t = base();
    expect(visible(t)).toHaveLength(3);
    expect(t[1]!.removed).toBe('short');
  });

  it('numbers kept tracks without gaps after removing one (bug: 1, 3, 4…)', () => {
    let t = base();
    t = removeTrack(t, t[2]!.id);
    const n = numbering(t);
    expect(visible(t).map((x) => n.get(x.id))).toEqual([1, 2]);
  });

  it('restores a removed track to its original position', () => {
    let t = base();
    const id = t[2]!.id;
    t = restoreTrack(removeTrack(t, id), id);
    expect(visible(t).map((x) => x.id)[1]).toBe(id);
    t = restoreTrack(t, t[1]!.id); // the short fragment
    expect(visible(t).map((x) => x.start)).toEqual([0, 62, 68, 203]);
  });

  it('lets handles go past the original cut but not outside the file', () => {
    let t = base();
    const id = t[2]!.id;
    t = trim(t, id, { start: 50 }, 400);
    expect(t[2]!.start).toBe(50);
    t = trim(t, id, { start: -10, end: 500 }, 400);
    expect([t[2]!.start, t[2]!.end]).toEqual([0, 400]);
    t = trim(t, id, { start: 399.9 }, 400);
    expect(t[2]!.end - t[2]!.start).toBeGreaterThanOrEqual(0.5);
  });

  it('splits at the playhead and joins back', () => {
    let t = base();
    const id = t[2]!.id;
    const s = split(t, id, 120)!;
    expect(visible(s).map((x) => [x.start, x.end])).toEqual([
      [0, 60],
      [68, 120],
      [120, 200],
      [203, 400],
    ]);
    t = joinWithNext(s, id)!;
    expect(visible(t).map((x) => [x.start, x.end])).toEqual([
      [0, 60],
      [68, 200],
      [203, 400],
    ]);
  });

  it('refuses to split too close to an edge', () => {
    const t = base();
    expect(split(t, t[0]!.id, 0.2)).toBeNull();
  });

  it('joins with the next kept track, keeping the silence in between', () => {
    const t = base();
    t[0]!.favorite = true;
    const j = joinWithNext(t, t[0]!.id)!;
    expect(visible(j).map((x) => [x.start, x.end])).toEqual([
      [0, 200],
      [203, 400],
    ]);
    expect(visible(j)[0]!.favorite).toBe(true);
    expect(joinWithNext(j, visible(j)[1]!.id)).toBeNull();
  });

  it('trims spaces when renaming', () => {
    const t = rename(base(), base()[0]!.id, 'x');
    expect(t.length).toBe(4);
    const r = rename(t, t[0]!.id, '  Canción 1  ');
    expect(r[0]!.name).toBe('Canción 1');
  });

  it('computes fade gains', () => {
    const tr = { start: 10, end: 20, fadeIn: true, fadeOut: true };
    expect(fadeGain(tr, 10)).toBe(0);
    expect(fadeGain(tr, 10.25)).toBeCloseTo(0.5);
    expect(fadeGain(tr, 15)).toBe(1);
    expect(fadeGain(tr, 19.75)).toBeCloseTo(0.5);
    expect(fadeGain({ ...tr, fadeIn: false }, 10)).toBe(1);
  });
});

describe('undo / redo', () => {
  it('walks back and forth through edits', () => {
    let h: History = { past: [], future: [] };
    let t: Track[] = base();
    const steps = [(x: Track[]) => removeTrack(x, x[0]!.id), (x: Track[]) => rename(x, x[2]!.id, 'Ruta 66')];
    for (const step of steps) {
      h = commit(h, t);
      t = step(t);
    }
    const u1 = undo(h, t)!;
    expect(u1.tracks[2]!.name).toBe('');
    const u2 = undo(u1.history, u1.tracks)!;
    expect(u2.tracks[0]!.removed).toBeNull();
    expect(undo(u2.history, u2.tracks)).toBeNull();
    const r1 = redo(u2.history, u2.tracks)!;
    expect(r1.tracks[0]!.removed).toBe('user');
  });

  it('drops the redo stack after a new edit', () => {
    let h: History = { past: [], future: [] };
    const t0 = base();
    h = commit(h, t0);
    const t1 = removeTrack(t0, t0[0]!.id);
    const u = undo(h, t1)!;
    h = commit(u.history, u.tracks);
    expect(h.future).toEqual([]);
  });
});
