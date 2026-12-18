import { TRACK_MARGIN_SEC } from '../audio/silence';
import {
  brokenLink,
  chainLength,
  commit,
  FADE_IN_SEC,
  FADE_OUT_SEC,
  fadeGain,
  fadeLengths,
  fromDetected,
  heads,
  link,
  numbering,
  redo,
  removeSegment,
  removeTrack,
  removedGroups,
  rename,
  restoreTrack,
  sanitizeLinks,
  segmentsOf,
  separateAll,
  split,
  toAbsolute,
  toLocal,
  trim,
  undo,
  unlinkAfter,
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

  it('splits at the playhead', () => {
    const t = base();
    const s = split(t, t[2]!.id, 120)!;
    expect(visible(s).map((x) => [x.start, x.end])).toEqual([
      [0, 60],
      [68, 120],
      [120, 200],
      [203, 400],
    ]);
  });

  it('refuses to split too close to an edge', () => {
    const t = base();
    expect(split(t, t[0]!.id, 0.2)).toBeNull();
  });

  it('trims spaces when renaming', () => {
    const t = rename(base(), base()[0]!.id, 'x');
    expect(t.length).toBe(4);
    const r = rename(t, t[0]!.id, '  Canción 1  ');
    expect(r[0]!.name).toBe('Canción 1');
  });

  it('computes fade gains', () => {
    // 2 s in, 3 s out, on a quadratic curve.
    const tr = { start: 10, end: 20, fadeIn: true, fadeOut: true };
    expect(fadeGain(tr, 10)).toBe(0);
    expect(fadeGain(tr, 11)).toBeCloseTo(0.25);
    expect(fadeGain(tr, 12)).toBe(1);
    expect(fadeGain(tr, 15)).toBe(1);
    expect(fadeGain(tr, 18.5)).toBeCloseTo(0.25);
    expect(fadeGain(tr, 20)).toBe(0);
    expect(fadeGain({ ...tr, fadeIn: false }, 10)).toBe(1);
  });

  it('fades past the silence the detector leaves around a track', () => {
    // The old 0.5 s fade ended exactly where the music began, so nothing was heard.
    const tr = { start: 0, end: 60, fadeIn: true, fadeOut: true };
    expect(fadeGain(tr, TRACK_MARGIN_SEC + 0.5)).toBeLessThan(0.3);
    expect(fadeGain(tr, 60 - TRACK_MARGIN_SEC - 1)).toBeLessThan(0.3);
  });

  it('keeps both fades inside short tracks', () => {
    expect(fadeLengths(3)).toEqual({ fadeIn: 1.5, fadeOut: 1.5 });
    expect(fadeLengths(60)).toEqual({ fadeIn: FADE_IN_SEC, fadeOut: FADE_OUT_SEC });
    expect(fadeGain({ start: 0, end: 3, fadeIn: true, fadeOut: true }, 1.5)).toBe(1);
  });
});

const ids = (t: Track[]) => t.map((x) => x.id);
const rows = (t: Track[]) => heads(t).map((h) => segmentsOf(t, h.id).map((x) => x.start));

describe('joins', () => {
  it('adds each marked track at the end, in the order marked, from anywhere', () => {
    let t = base();
    const [a, , c, d] = ids(t);
    t = link(t, d!, a!)!; // last track first, then the first one
    expect(rows(t)).toEqual([[68], [203, 0]]);
    t = link(t, d!, c!)!;
    expect(rows(t)).toEqual([[203, 0, 68]]);
    // One row, numbered where the first marked track was.
    expect(numbering(t).get(d!)).toBe(1);
    expect(chainLength(segmentsOf(t, d!))).toBe(197 + 60 + 132);
  });

  it('keeps the head’s name and takes what it lacks from the rest', () => {
    let t = base();
    t = rename(t, t[2]!.id, 'Ruta 66');
    t[0] = { ...t[0]!, favorite: true, tag: 'Intro' };
    t = link(t, t[2]!.id, t[0]!.id)!;
    const head = t.find((x) => x.start === 68)!;
    expect([head.name, head.tag, head.favorite]).toEqual(['Ruta 66', 'Intro', true]);
  });

  it('never links a row to itself or to a removed track', () => {
    const t = base();
    expect(link(t, t[0]!.id, t[0]!.id)).toBeNull();
    expect(link(t, t[0]!.id, t[1]!.id)).toBeNull(); // the short fragment is removed
  });

  it('maps times inside a join to the recording and back', () => {
    let t = base();
    t = link(t, t[3]!.id, t[0]!.id)!;
    const segs = segmentsOf(t, t[3]!.id);
    expect(toAbsolute(segs, 10)).toMatchObject({ at: 213 });
    expect(toAbsolute(segs, 200)).toMatchObject({ at: 3 });
    expect(toLocal(segs, t[0]!.id, 3)).toBe(200);
  });

  it('separates with the scissors or all at once', () => {
    let t = base();
    const [a, , c, d] = ids(t);
    t = link(link(t, a!, c!)!, a!, d!)!;
    expect(rows(t)).toEqual([[0, 68, 203]]);
    const cut = unlinkAfter(t, c!)!;
    expect(rows(cut)).toEqual([[0, 68], [203]]);
    expect(rows(separateAll(t, a!)!)).toEqual([[0], [68], [203]]);
  });

  it('removes a whole join, and restores it in one piece', () => {
    let t = base();
    const [a, , c] = ids(t);
    t = link(t, a!, c!)!;
    t = removeTrack(t, a!);
    expect(heads(t).map((h) => h.start)).toEqual([203]);
    expect(removedGroups(t).map((g) => g.map((x) => x.start))).toEqual([[0, 68], [62]]);
    t = restoreTrack(t, a!);
    expect(rows(t)).toEqual([[0, 68], [203]]);
  });

  it('leaves a broken link when one piece is removed, mended when restored', () => {
    let t = base();
    const [a, , c, d] = ids(t);
    t = link(link(t, a!, c!)!, a!, d!)!;
    t = removeSegment(t, c!);
    expect(rows(t)).toEqual([[0], [203]]);
    expect(brokenLink(t, a!)?.id).toBe(c);
    expect(brokenLink(t, d!)).toBeNull();
    t = restoreTrack(t, c!);
    expect(rows(t)).toEqual([[0, 68, 203]]);
    expect(brokenLink(t, a!)).toBeNull();
  });

  it('relinking a broken join drops the old link, and never makes a loop', () => {
    let t = base();
    const [a, , c, d] = ids(t);
    t = link(link(t, a!, c!)!, a!, d!)!;
    t = removeSegment(t, c!); // a →(c removed)→ d
    // d now leads its own row; adding a to the end of d must not close a loop through c.
    t = link(t, d!, a!)!;
    expect(rows(t)).toEqual([[203, 0]]);
    t = restoreTrack(t, c!);
    expect(heads(t).length).toBeGreaterThan(0);
    for (const h of heads(t)) expect(segmentsOf(t, h.id).length).toBeLessThan(5);
    expect(
      rows(t)
        .flat()
        .sort((x, y) => x - y),
    ).toEqual([0, 68, 203]);
  });

  it('splits inside a join: the rest becomes a row of its own', () => {
    let t = base();
    const [a, , c, d] = ids(t);
    t = link(link(t, d!, a!)!, d!, c!)!; // 203 + 0 + 68
    t = split(t, a!, 30)!;
    expect(rows(t)).toEqual([
      [30, 68],
      [203, 0],
    ]);
  });

  it('cleans links read from a file: unknown targets, two ways in, loops', () => {
    const t = base().map((x) => ({ ...x }));
    t[0]!.next = 'nope';
    t[2]!.next = t[3]!.id;
    t[3]!.next = t[2]!.id; // loop
    const clean = sanitizeLinks(t);
    expect(clean[0]!.next).toBeNull();
    expect(heads(clean).length).toBe(2);
    expect(segmentsOf(clean, heads(clean)[1]!.id).length).toBe(2);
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
    expect(u1.value[2]!.name).toBe('');
    const u2 = undo(u1.history, u1.value)!;
    expect(u2.value[0]!.removed).toBeNull();
    expect(undo(u2.history, u2.value)).toBeNull();
    const r1 = redo(u2.history, u2.value)!;
    expect(r1.value[0]!.removed).toBe('user');
  });

  it('drops the redo stack after a new edit', () => {
    let h: History = { past: [], future: [] };
    const t0 = base();
    h = commit(h, t0);
    const t1 = removeTrack(t0, t0[0]!.id);
    const u = undo(h, t1)!;
    h = commit(u.history, u.value);
    expect(h.future).toEqual([]);
  });
});
