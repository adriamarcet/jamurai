import type { Track } from '../state/tracks';
import { heads, segmentsOf } from '../state/tracks';

export type TemplateId = 'date-number-title' | 'number-title' | 'title';

export const TEMPLATES: TemplateId[] = ['date-number-title', 'number-title', 'title'];

export interface NamingOptions {
  template: TemplateId;
  /** `YYYY-MM-DD` */
  date: string;
  extension: 'wav' | 'mp3';
  favoritesOnly: boolean;
  folderPerTag: boolean;
  /** Localised words: "FAVORITA", "Pista", "Sin canción". */
  words: { favorite: string; track: string; noTag: string };
}

export interface PlanItem {
  trackId: string;
  /** Path inside the ZIP or the chosen folder, with `/` between folders. */
  path: string;
  /** Pieces of the recording, played one after the other (more than one for a join). */
  segments: { start: number; end: number }[];
  fadeIn: boolean;
  fadeOut: boolean;
}

/** Length of a file to write, in seconds. */
export const itemSeconds = (it: Pick<PlanItem, 'segments'>) => it.segments.reduce((s, x) => s + x.end - x.start, 0);

// eslint-disable-next-line no-control-regex -- control characters are exactly what must go
const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;

/** Safe on Windows, macOS and Linux; never empty. */
export function sanitize(part: string, fallback: string): string {
  const clean = part
    .replace(FORBIDDEN, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return (clean || fallback).slice(0, 120).trim();
}

export function zipName(date: string): string {
  return `Jamurai_${date}.zip`;
}

/**
 * Title of a track in file names: the tag (song) first, then the name typed
 * for that take ("Ruta 66 - toma lenta"); either alone if only one is set
 * or both are the same; "Pista NN" if neither.
 */
export function titleOf(track: Track, n: number, words: NamingOptions['words']): string {
  const tag = track.tag?.trim() ?? '';
  const name = track.name.trim();
  if (tag && name && name.toLowerCase() !== tag.toLowerCase()) return `${tag} - ${name}`;
  return tag || name || `${words.track} ${String(n).padStart(2, '0')}`;
}

export function fileBase(track: Track, n: number, o: NamingOptions): string {
  const nn = String(n).padStart(2, '0');
  const title = titleOf(track, n, o.words);
  const fav = track.favorite ? ` ${o.words.favorite}` : '';
  switch (o.template) {
    case 'date-number-title':
      return `${o.date} - ${nn} - ${title}${fav}`;
    case 'number-title':
      return `${nn} - ${title}${fav}`;
    case 'title':
      return `${title}${fav}`;
  }
}

/**
 * The files to write, in rehearsal order: one per row (a join is one file).
 * Numbers follow the rehearsal (all rows), so exporting only favorites keeps
 * their real position.
 */
export function buildPlan(tracks: Track[], o: NamingOptions): PlanItem[] {
  const used = new Set<string>();
  const items: PlanItem[] = [];
  heads(tracks).forEach((track, i) => {
    if (o.favoritesOnly && !track.favorite) return;
    const folder = o.folderPerTag ? `${sanitize(track.tag ?? '', o.words.noTag)}/` : '';
    const base = sanitize(fileBase(track, i + 1, o), `${o.words.track} ${i + 1}`);
    let path = `${folder}${base}.${o.extension}`;
    for (let k = 2; used.has(path.toLowerCase()); k++) path = `${folder}${base} (${k}).${o.extension}`;
    used.add(path.toLowerCase());
    items.push({
      trackId: track.id,
      path,
      segments: segmentsOf(tracks, track.id).map((x) => ({ start: x.start, end: x.end })),
      fadeIn: track.fadeIn,
      fadeOut: track.fadeOut,
    });
  });
  return items;
}

export interface TreeNode {
  title: string;
  key: string;
  children?: TreeNode[];
  isLeaf?: boolean;
}

/** Folder tree for the preview panel. */
export function planTree(items: PlanItem[], root: string): TreeNode[] {
  const top: TreeNode = { title: root, key: root, children: [] };
  for (const it of items) {
    const parts = it.path.split('/');
    let node = top;
    parts.forEach((part, i) => {
      const key = `${node.key}/${part}`;
      let child = node.children!.find((c) => c.key === key);
      if (!child) {
        child = i === parts.length - 1 ? { title: part, key, isLeaf: true } : { title: part, key, children: [] };
        node.children!.push(child);
      }
      node = child;
    });
  }
  return [top];
}

/** Local `YYYY-MM-DD` of a timestamp. */
export function isoDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
