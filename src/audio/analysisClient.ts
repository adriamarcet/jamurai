import type { AnalysisErrorCode, AnalysisResult } from './analyzeFile';
import type { WorkerRequest, WorkerResponse } from './analysisProtocol';

export interface AnalysisCallbacks {
  onProgress: (ratio: number, remainingSec: number | null) => void;
  onDone: (result: AnalysisResult, elapsedSec: number) => void;
  onError: (code: AnalysisErrorCode) => void;
}

/**
 * Remaining time from the average speed so far. Null until there is enough
 * progress for the estimate to mean something.
 */
export function estimateRemaining(ratio: number, elapsedMs: number): number | null {
  if (ratio < 0.02 || elapsedMs < 1000 || ratio >= 1) return null;
  return ((elapsedMs / ratio) * (1 - ratio)) / 1000;
}

/** Run the analysis in a worker. `cancel()` stops it and frees its memory. */
export function startAnalysis(file: File, cb: AnalysisCallbacks): { cancel: () => void } {
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  const started = performance.now();
  let finished = false;

  const stop = () => {
    finished = true;
    worker.terminate();
  };

  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    if (finished) return;
    const msg = e.data;
    if (msg.type === 'progress') {
      cb.onProgress(msg.ratio, estimateRemaining(msg.ratio, performance.now() - started));
    } else if (msg.type === 'done') {
      stop();
      cb.onDone(msg.result, (performance.now() - started) / 1000);
    } else {
      stop();
      cb.onError(msg.code);
    }
  };
  worker.onerror = (e) => {
    e.preventDefault();
    if (finished) return;
    stop();
    cb.onError('unknown');
  };

  worker.postMessage({ file } satisfies WorkerRequest);
  return { cancel: stop };
}
