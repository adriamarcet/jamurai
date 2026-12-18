import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { startExport, type SaveTarget } from '../export/exportClient';
import type { Destination } from '../export/exportProtocol';
import type { Numbering, PlanItem } from '../export/naming';
import type { Bitrate } from '../export/render';

export type ExportStatus =
  | { status: 'idle' }
  | { status: 'running'; ratio: number; remainingSec: number | null; path: string; target: SaveTarget }
  | { status: 'done'; count: number; target: SaveTarget; name: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

interface ExportPrefs {
  format: 'wav' | 'mp3';
  bitrate: Bitrate;
  /** Per format: on for MP3, off for WAV by default. */
  normalize: { wav: boolean; mp3: boolean };
  favoritesOnly: boolean;
  folderPerTag: boolean;
  numbering: Numbering;
  /** Common prefix; null means the rehearsal date. */
  prefix: string | null;
  addTag: boolean;
  /** Text after favorites; null means the word of the interface language ("FAVORITA"). */
  favoriteText: string | null;
  rootFolder: string;
  /** Write title, artist, album… into the files. */
  writeTags: boolean;
  /** Artist or band, remembered across rehearsals. */
  artist: string;
  genre: string;
}

interface ExportState extends ExportPrefs {
  /** Rehearsal date for file names, when the person changed it. Not remembered. */
  date: string | null;
  /** Album for the files' tags, when the person changed it; saved with the session. */
  album: string | null;
  run: ExportStatus;
  set: (p: Partial<ExportPrefs>) => void;
  setNormalize: (on: boolean) => void;
  setDate: (d: string | null) => void;
  setAlbum: (a: string | null) => void;
  start: (file: File, items: PlanItem[], destination: Destination, target: SaveTarget, name: string) => void;
  resetNames: () => void;
  cancel: () => void;
  dismiss: () => void;
}

export const DEFAULT_EXPORT: ExportPrefs = {
  format: 'mp3',
  bitrate: 320,
  normalize: { wav: false, mp3: true },
  favoritesOnly: false,
  folderPerTag: true,
  numbering: 'rehearsal',
  prefix: null,
  addTag: false,
  favoriteText: null,
  rootFolder: '',
  writeTags: true,
  artist: '',
  genre: '',
};

const NAME_KEYS = ['numbering', 'prefix', 'addTag', 'favoriteText', 'rootFolder'] as const;

export const EXPORT_VERSION = 2;

/**
 * Saved options from older versions.
 * - 0: three fixed templates, before the name options.
 * - 1: "songs" became "tags": the tag picks the folder (one folder per tag, on)
 *   and stays out of the name (off), once for everybody; then they are remembered.
 */
export function migrateExportPrefs(old: Record<string, unknown>, version: number): Partial<ExportPrefs> {
  let out: Record<string, unknown> = old;
  if (version < 1) {
    const { template, ...rest } = out;
    const names: Partial<ExportPrefs> =
      template === 'number-title'
        ? { numbering: 'rehearsal', prefix: '' }
        : template === 'title'
          ? { numbering: 'none', prefix: '' }
          : { numbering: 'rehearsal', prefix: null };
    out = { ...rest, ...names };
  }
  if (version < 2) {
    const rest = { ...out };
    delete rest.addSong;
    out = { ...rest, folderPerTag: true, addTag: false, ...(rest.numbering === 'song' ? { numbering: 'tag' } : {}) };
  }
  return out as Partial<ExportPrefs>;
}

let current: { cancel: () => void } | null = null;

export const useExport = create<ExportState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_EXPORT,
      date: null,
      album: null,
      run: { status: 'idle' },
      set: (p) => set(p),
      setNormalize: (on) => set((s) => ({ normalize: { ...s.normalize, [s.format]: on } })),
      setDate: (date) => set({ date }),
      setAlbum: (album) => set({ album }),
      start: (file, items, destination, target, name) => {
        const { format, bitrate, normalize } = get();
        set({ run: { status: 'running', ratio: 0, remainingSec: null, path: items[0]?.path ?? '', target } });
        current = startExport(
          file,
          items,
          { format, bitrate, normalize: normalize[format] },
          destination,
          name,
          target === 'file',
          {
            onProgress: (ratio, remainingSec, path) =>
              set({ run: { status: 'running', ratio, remainingSec, path, target } }),
            onDone: () => {
              current = null;
              set({ run: { status: 'done', count: items.length, target, name } });
            },
            onCancelled: () => {
              current = null;
              set({ run: { status: 'cancelled' } });
            },
            onError: (message) => {
              current = null;
              set({ run: { status: 'error', message } });
            },
          },
        );
      },
      resetNames: () => set(Object.fromEntries(NAME_KEYS.map((k) => [k, DEFAULT_EXPORT[k]]))),
      cancel: () => current?.cancel(),
      dismiss: () => set({ run: { status: 'idle' } }),
    }),
    {
      name: 'jamurai.export',
      version: EXPORT_VERSION,
      migrate: (old, version) => migrateExportPrefs((old ?? {}) as Record<string, unknown>, version),
      partialize: (s): ExportPrefs => ({
        format: s.format,
        bitrate: s.bitrate,
        normalize: s.normalize,
        favoritesOnly: s.favoritesOnly,
        folderPerTag: s.folderPerTag,
        numbering: s.numbering,
        prefix: s.prefix,
        addTag: s.addTag,
        favoriteText: s.favoriteText,
        rootFolder: s.rootFolder,
        writeTags: s.writeTags,
        artist: s.artist,
        genre: s.genre,
      }),
    },
  ),
);
