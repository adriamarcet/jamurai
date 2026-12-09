import type { DecodeRequest, DecodeResponse } from './decode.worker';
import type { PcmRange } from './rangeReader';

/** Decodes time ranges of the chosen file in a worker, on demand. */
export class DecodeClient {
  private readonly worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (r: PcmRange) => void; reject: (e: Error) => void }>();

  constructor(file: File) {
    this.worker.onmessage = (e: MessageEvent<DecodeResponse>) => {
      const m = e.data;
      if (m.type === 'range') {
        this.pending.get(m.id)?.resolve({ start: m.start, sampleRate: m.sampleRate, planar: m.planar });
        this.pending.delete(m.id);
      } else if (m.type === 'error' && m.id !== undefined) {
        this.pending.get(m.id)?.reject(new Error(m.message));
        this.pending.delete(m.id);
      }
    };
    this.worker.postMessage({ type: 'open', file } satisfies DecodeRequest);
  }

  read(start: number, end: number): Promise<PcmRange> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'read', id, start, end } satisfies DecodeRequest);
    });
  }

  dispose() {
    this.worker.terminate();
    this.pending.forEach((p) => p.reject(new Error('disposed')));
    this.pending.clear();
  }
}
