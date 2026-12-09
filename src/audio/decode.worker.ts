/// <reference lib="webworker" />
import { openRangeReader, type RangeReader } from './rangeReader';

declare const self: DedicatedWorkerGlobalScope;

export type DecodeRequest = { type: 'open'; file: File } | { type: 'read'; id: number; start: number; end: number };
export type DecodeResponse =
  | { type: 'opened'; sampleRate: number; channels: number }
  | { type: 'range'; id: number; start: number; sampleRate: number; planar: Float32Array[] }
  | { type: 'error'; id?: number; message: string };

let reader: Promise<RangeReader> | null = null;
// One decode at a time keeps memory bounded and requests in order.
let queue: Promise<unknown> = Promise.resolve();

self.onmessage = (e: MessageEvent<DecodeRequest>) => {
  const msg = e.data;
  if (msg.type === 'open') {
    reader = openRangeReader(msg.file);
    reader.then(
      (r) =>
        self.postMessage({ type: 'opened', sampleRate: r.sampleRate, channels: r.channels } satisfies DecodeResponse),
      (err) => self.postMessage({ type: 'error', message: String(err) } satisfies DecodeResponse),
    );
    return;
  }
  queue = queue.then(async () => {
    try {
      const r = await reader!;
      const range = await r.read(msg.start, msg.end);
      self.postMessage(
        {
          type: 'range',
          id: msg.id,
          start: range.start,
          sampleRate: range.sampleRate,
          planar: range.planar,
        } satisfies DecodeResponse,
        range.planar.map((p) => p.buffer),
      );
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: String(err) } satisfies DecodeResponse);
    }
  });
};
