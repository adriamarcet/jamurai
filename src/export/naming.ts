import type { Track } from '../state/tracks';
import { heads, segmentsOf } from '../state/tracks';
import type { AlbumInfo, TrackTags } from './tags';

export type Numbering = 'none' | 'rehearsal' | 'tag';

export interface NamingOptions {
  /** Number tracks: not at all, in rehearsal order, or within each tag. Always two digits. */
  numbering: Numbering;
  /** Common prefix (the rehearsal date by default); empty for none. */
  prefix: string;
  /** Put the tag before the take's name. */
  addTag: boolean;
  /** Text after favorite tracks ("FAVORITA"); empty for none. */
  favoriteText: string;
  /** Optional folder that holds everything. */
  rootFolder: string;
  extension: 'wav' | 'mp3';
  favoritesOnly: boolean;
  folderPerTag: boolean;
  /** Localised word for unnamed tracks: "Pista". */
  words: { track: string };
  /** Album data for the files' tags; null writes none. */
  album?: AlbumInfo | null;
}

export interface PlanItem {
  trackId: string;
  /** Path inside the ZIP or the chosen folder, with `/` between folders. */
  path: string;
  /** Pieces of the recording, played one after the other (more than one for a join). */
  segments: { start: number; end: number }[];
  fadeIn: boolean;
  fadeOut: boolean;
  /** Title, artist, album… written into the file (ID3 / RIFF INFO). */
  tags?: TrackTags;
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
 * Title of a track in file names: its name, or "Pista NN" (its place in the
 * rehearsal) without one. The tag is never used as the name; with "add the
 * tag", it goes first ("Ruta 66 - toma lenta"), only once if both are the same.
 */
export function titleOf(track: Track, n: number, o: Pick<NamingOptions, 'addTag' | 'words'>): string {
  const tag = track.tag?.trim() ?? '';
  const name = track.name.trim() || `${o.words.track} ${String(n).padStart(2, '0')}`;
  if (o.addTag && tag && name.toLowerCase() !== tag.toLowerCase()) return `${tag} - ${name}`;
  return name;
}

/** `[prefix - ][NN - ][tag - ]name[ FAVORITA]`, before cleaning. */
export function fileBase(track: Track, n: number, nn: number | null, o: NamingOptions): string {
  const parts = [o.prefix.trim(), nn !== null ? String(nn).padStart(2, '0') : '', titleOf(track, n, o)];
  const fav = track.favorite && o.favoriteText.trim() ? ` ${o.favoriteText.trim()}` : '';
  return parts.filter(Boolean).join(' - ') + fav;
}

/**
 * The files to write, in rehearsal order: one per row (a join is one file).
 * Numbers follow the rehearsal, or the tag when numbering within tags
 * (tracks without a tag count among themselves), over all rows: saving
 * only favorites keeps their real numbers. Tracks without a tag stay at
 * the root when there is a folder per tag.
 */
export function buildPlan(tracks: Track[], o: NamingOptions): PlanItem[] {
  const used = new Set<string>();
  const items: PlanItem[] = [];
  const perTag = new Map<string, number>();
  const root = o.rootFolder.trim() ? `${sanitize(o.rootFolder, 'Jamurai')}/` : '';
  const rows = heads(tracks);
  const tagTotals = new Map<string, number>();
  for (const r of rows) tagTotals.set(r.tag ?? '', (tagTotals.get(r.tag ?? '') ?? 0) + 1);
  rows.forEach((track, i) => {
    const tagKey = track.tag ?? '';
    const inTag = (perTag.get(tagKey) ?? 0) + 1;
    perTag.set(tagKey, inTag);
    if (o.favoritesOnly && !track.favorite) return;
    const nn = o.numbering === 'none' ? null : o.numbering === 'tag' ? inTag : i + 1;
    const folder = root + (o.folderPerTag && track.tag ? `${sanitize(track.tag, o.words.track)}/` : '');
    const base = sanitize(fileBase(track, i + 1, nn, o), `${o.words.track} ${String(i + 1).padStart(2, '0')}`);
    let path = `${folder}${base}.${o.extension}`;
    for (let k = 2; used.has(path.toLowerCase()); k++) path = `${folder}${base} (${k}).${o.extension}`;
    used.add(path.toLowerCase());
    items.push({
      trackId: track.id,
      path,
      segments: segmentsOf(tracks, track.id).map((x) => ({ start: x.start, end: x.end })),
      fadeIn: track.fadeIn,
      fadeOut: track.fadeOut,
      ...(o.album && {
        tags: {
          ...o.album,
          title: titleOf(track, i + 1, o),
          // The number of the file name; the rehearsal order when not numbering.
          track: nn ?? i + 1,
          total: o.numbering === 'tag' ? (tagTotals.get(tagKey) ?? 0) : rows.length,
          grouping: track.tag ?? '',
        },
      }),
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
