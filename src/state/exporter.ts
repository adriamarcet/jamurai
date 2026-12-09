import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { startExport, type SaveTarget } from '../export/exportClient';
import type { Destination } from '../export/exportProtocol';
import type { PlanItem, TemplateId } from '../export/naming';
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
  template: TemplateId;
}

interface ExportState extends ExportPrefs {
  /** Rehearsal date for file names, when the person changed it. Not remembered. */
  date: string | null;
  run: ExportStatus;
  set: (p: Partial<ExportPrefs>) => void;
  setNormalize: (on: boolean) => void;
  setDate: (d: string | null) => void;
  start: (file: File, items: PlanItem[], destination: Destination, target: SaveTarget, name: string) => void;
  cancel: () => void;
  dismiss: () => void;
}

export const DEFAULT_EXPORT: ExportPrefs = {
  format: 'mp3',
  bitrate: 320,
  normalize: { wav: false, mp3: true },
  favoritesOnly: false,
  folderPerTag: false,
  template: 'date-number-title',
};

let current: { cancel: () => void } | null = null;

export const useExport = create<ExportState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_EXPORT,
      date: null,
      run: { status: 'idle' },
      set: (p) => set(p),
      setNormalize: (on) => set((s) => ({ normalize: { ...s.normalize, [s.format]: on } })),
      setDate: (date) => set({ date }),
      start: (file, items, destination, target, name) => {
        const { format, bitrate, normalize } = get();
        set({ run: { status: 'running', ratio: 0, remainingSec: null, path: items[0]?.path ?? '', target } });
        current = startExport(file, items, { format, bitrate, normalize: normalize[format] }, destination, name, {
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
        });
      },
      cancel: () => current?.cancel(),
      dismiss: () => set({ run: { status: 'idle' } }),
    }),
    {
      name: 'jamurai.export',
      partialize: ({ format, bitrate, normalize, favoritesOnly, folderPerTag, template }) => ({
        format,
        bitrate,
        normalize,
        favoritesOnly,
        folderPerTag,
        template,
      }),
    },
  ),
);
