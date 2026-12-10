import type { Destination, ExportRequest, ExportResponse } from './exportProtocol';
import { OPFS_PREFIX } from './exportProtocol';
import type { PlanItem } from './naming';
import type { RenderOptions } from './render';

/** A ZIP, loose files in a folder, or one track on its own. */
export type SaveTarget = 'zip' | 'folder' | 'file';

export interface ExportCallbacks {
  onProgress: (ratio: number, remainingSec: number | null, path: string) => void;
  onDone: () => void;
  onCancelled: () => void;
  onError: (message: string) => void;
}

export const canSaveToFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

interface PickerWindow {
  showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: (o: object) => Promise<FileSystemDirectoryHandle>;
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/**
 * Asks where to save (inside the click, while the gesture is valid).
 * Returns null if the person closed the dialog.
 */
export async function pickDestination(target: SaveTarget, zipName: string): Promise<Destination | null> {
  const ext = zipName.slice(zipName.lastIndexOf('.'));
  const w = window as unknown as PickerWindow;
  try {
    if (target === 'folder') {
      const root = await w.showDirectoryPicker!({ mode: 'readwrite', id: 'jamurai' });
      return { kind: 'dir', handle: await root.getDirectoryHandle(zipName.replace(/\.zip$/, ''), { create: true }) };
    }
    if (w.showSaveFilePicker) {
      const handle = await w.showSaveFilePicker({
        suggestedName: zipName,
        id: 'jamurai',
        types: [
          ext === '.zip'
            ? { description: 'ZIP', accept: { 'application/zip': ['.zip'] } }
            : {
                description: ext.slice(1).toUpperCase(),
                accept: { [ext === '.mp3' ? 'audio/mpeg' : 'audio/wav']: [ext] },
              },
        ],
      });
      return { kind: 'file', handle };
    }
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
  if ('storage' in navigator && 'getDirectory' in navigator.storage)
    return { kind: 'opfs', name: `${OPFS_PREFIX}${Date.now()}${ext}` };
  return { kind: 'memory' };
}

/** Old temporary ZIPs (from earlier saves) take disk space: remove them. */
async function cleanOpfs(keep: string) {
  try {
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) {
      const ts = Number(name.slice(OPFS_PREFIX.length, -4));
      if (name.startsWith(OPFS_PREFIX) && name !== keep && Date.now() - ts > 3600_000) await root.removeEntry(name);
    }
  } catch {
    /* nothing to clean */
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function startExport(
  file: File,
  items: PlanItem[],
  options: RenderOptions,
  destination: Destination,
  zipName: string,
  single: boolean,
  cb: ExportCallbacks,
): { cancel: () => void } {
  const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
  const t0 = performance.now();
  let finished = false;
  const end = () => {
    finished = true;
    worker.terminate();
  };
  if (destination.kind === 'opfs') void cleanOpfs(destination.name);
  worker.onmessage = async (e: MessageEvent<ExportResponse>) => {
    const m = e.data;
    if (m.type === 'progress') {
      const ratio = m.totalSec ? Math.min(1, m.doneSec / m.totalSec) : 0;
      const elapsed = (performance.now() - t0) / 1000;
      const remaining = ratio > 0.02 && elapsed > 1 ? (elapsed * (1 - ratio)) / ratio : null;
      cb.onProgress(ratio, remaining, m.path);
    } else if (m.type === 'done') {
      end();
      try {
        if (destination.kind === 'opfs') {
          const root = await navigator.storage.getDirectory();
          download(await (await root.getFileHandle(destination.name)).getFile(), zipName);
        } else if (m.blob) download(m.blob, zipName);
        cb.onDone();
      } catch (err) {
        cb.onError(err instanceof Error ? err.message : String(err));
      }
    } else if (m.type === 'cancelled') {
      end();
      await removePicked(destination);
      cb.onCancelled();
    } else {
      end();
      await removePicked(destination);
      cb.onError(m.message);
    }
  };
  worker.onerror = (e) => {
    if (finished) return;
    end();
    cb.onError(e.message);
  };
  worker.postMessage({
    type: 'start',
    file,
    items,
    options,
    destination,
    single,
    lastModified: Date.now(),
  } satisfies ExportRequest);
  return {
    cancel: () => {
      if (!finished) worker.postMessage({ type: 'cancel' } satisfies ExportRequest);
    },
  };
}

/** A half-written ZIP the person picked is left empty: remove it if the browser lets us. */
async function removePicked(d: Destination) {
  if (d.kind !== 'file') return;
  try {
    await (d.handle as unknown as { remove?: () => Promise<void> }).remove?.();
  } catch {
    /* leave it */
  }
}
