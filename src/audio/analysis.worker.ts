/// <reference lib="webworker" />
import { AnalysisError, analyzeFile } from './analyzeFile';
import type { WorkerRequest, WorkerResponse } from './analysisProtocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: WorkerResponse, transfer: Transferable[] = []) => self.postMessage(msg, transfer);

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  let last = 0;
  try {
    const result = await analyzeFile(e.data.file, (ratio) => {
      const now = performance.now();
      if (now - last > 100 || ratio >= 1) {
        last = now;
        post({ type: 'progress', ratio });
      }
    });
    const { envelope } = result;
    post({ type: 'done', result }, [envelope.rmsDb.buffer, envelope.peakMin.buffer, envelope.peakMax.buffer]);
  } catch (err) {
    console.error(err);
    post({ type: 'error', code: err instanceof AnalysisError ? err.code : 'unknown' });
  }
};
