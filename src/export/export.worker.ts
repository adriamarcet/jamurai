/// <reference lib="webworker" />
import { makeZip } from 'client-zip';
import { openRangeReader, type RangeReader } from '../audio/rangeReader';
import type { Destination, ExportRequest, ExportResponse } from './exportProtocol';
import { itemSeconds, type PlanItem } from './naming';
import { Cancelled, measureGain, mp3File, wavFile, type Control, type RenderOptions } from './render';

declare const self: DedicatedWorkerGlobalScope;
const post = (m: ExportResponse) => self.postMessage(m);

let ctl: Control | null = null;
let abort: AbortController | null = null;

self.onmessage = (e: MessageEvent<ExportRequest>) => {
  const m = e.data;
  if (m.type === 'cancel') {
    if (ctl) ctl.cancelled = true;
    // Errors raised inside the ZIP's source do not always reach pipeTo, so
    // stop the pipe from the outside too.
    abort?.abort(new Cancelled());
    return;
  }
  void run(m.file, m.items, m.options, m.destination, m.lastModified, m.single);
};

async function run(
  file: File,
  items: PlanItem[],
  options: RenderOptions,
  dest: Destination,
  lastModified: number,
  single: boolean,
) {
  const totalSec = items.reduce((s, it) => s + itemSeconds(it), 0) * (options.normalize ? 2 : 1);
  let doneSec = 0;
  let path = items[0]?.path ?? '';
  let lastPost = 0;
  const control: Control = {
    cancelled: false,
    tick: (sec) => {
      doneSec += sec;
      const now = performance.now();
      if (now - lastPost > 150) {
        lastPost = now;
        post({ type: 'progress', doneSec, totalSec, path });
      }
    },
  };
  ctl = control;
  const aborter = new AbortController();
  abort = aborter;
  const { signal } = aborter;
  control.fail = (err) => aborter.abort(err);
  let reader: RangeReader | null = null;
  const entry = async (it: PlanItem) => {
    if (!reader) throw new Error('no reader');
    path = it.path;
    post({ type: 'progress', doneSec, totalSec, path });
    let gain = 1;
    try {
      if (options.normalize) gain = await measureGain(reader, it, control);
    } catch (err) {
      control.fail?.(err);
      throw err;
    }
    if (options.format === 'mp3') return { stream: mp3File(reader, it, gain, options.bitrate, control) };
    const { stream, size } = wavFile(reader, it, gain, control);
    return { stream, size };
  };
  const written: string[] = [];
  try {
    reader = await openRangeReader(file);
    if (dest.kind === 'dir') {
      for (const it of items) {
        const { stream } = await entry(it);
        const handle = await fileIn(dest.handle, it.path);
        written.push(it.path);
        await stream.pipeTo(await handle.createWritable(), { signal });
      }
      post({ type: 'done' });
    } else {
      // One track on its own, or every track in a ZIP.
      const zip = single ? (await entry(items[0]!)).stream : makeZip(entries(items, entry, lastModified));
      if (dest.kind === 'file') {
        await zip.pipeTo(await dest.handle.createWritable(), { signal });
        post({ type: 'done' });
      } else if (dest.kind === 'opfs') {
        await zip.pipeTo(await opfsWritable(dest.name), { signal });
        post({ type: 'done' });
      } else {
        post({ type: 'done', blob: await collect(zip, signal, single ? '' : 'application/zip') });
      }
    }
  } catch (err) {
    if (dest.kind === 'dir') for (const p of written) await removeIn(dest.handle, p).catch(() => {});
    if (dest.kind === 'opfs') await (await navigator.storage.getDirectory()).removeEntry(dest.name).catch(() => {});
    if (control.cancelled || err instanceof Cancelled) post({ type: 'cancelled' });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  } finally {
    if (reader) disposeQuietly(reader);
    ctl = null;
    abort = null;
  }
}

async function collect(stream: ReadableStream<Uint8Array>, signal: AbortSignal, type: string): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  await stream.pipeTo(new WritableStream({ write: (c) => void parts.push(c as Uint8Array<ArrayBuffer>) }), { signal });
  return new Blob(parts, { type });
}

async function* entries(
  items: PlanItem[],
  entry: (it: PlanItem) => Promise<{ stream: ReadableStream<Uint8Array>; size?: number }>,
  lastModified: number,
) {
  const folders = new Set<string>();
  for (const it of items) {
    const slash = it.path.lastIndexOf('/');
    if (slash > 0) {
      const folder = it.path.slice(0, slash + 1);
      if (!folders.has(folder)) {
        folders.add(folder);
        yield { name: folder, lastModified: new Date(lastModified) };
      }
    }
    const { stream, size } = await entry(it);
    yield {
      name: it.path,
      input: stream,
      lastModified: new Date(lastModified),
      ...(size !== undefined ? { size } : {}),
    };
  }
}

async function fileIn(root: FileSystemDirectoryHandle, path: string) {
  const parts = path.split('/');
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
  return dir.getFileHandle(parts.at(-1)!, { create: true });
}

async function removeIn(root: FileSystemDirectoryHandle, path: string) {
  const parts = path.split('/');
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  await dir.removeEntry(parts.at(-1)!);
}

/** Origin-private file written with a sync access handle (Chrome, Firefox and Safari). */
async function opfsWritable(name: string): Promise<WritableStream<Uint8Array>> {
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(name, { create: true });
  const access = await handle.createSyncAccessHandle();
  access.truncate(0);
  let at = 0;
  return new WritableStream<Uint8Array>({
    write(chunk) {
      at += access.write(chunk, { at });
    },
    close() {
      access.flush();
      access.close();
    },
    abort() {
      access.close();
    },
  });
}

function disposeQuietly(r: RangeReader) {
  try {
    r.dispose();
  } catch {
    /* already gone */
  }
}
