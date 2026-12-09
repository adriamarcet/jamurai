import type { AnalysisErrorCode, AnalysisResult } from './analyzeFile';

export type WorkerRequest = { file: File };

export type WorkerResponse =
  | { type: 'progress'; ratio: number }
  | { type: 'done'; result: AnalysisResult }
  | { type: 'error'; code: AnalysisErrorCode };
