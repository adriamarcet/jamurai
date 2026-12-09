/** A time range in seconds from the start of the recording. */
export interface Range {
  start: number;
  end: number;
}

export type SampleEncoding = 'pcm' | 'float';

export interface SourceInfo {
  container: 'wav' | 'compressed';
  codec: string;
  sampleRate: number;
  channels: number;
  /** Bits per sample of the original audio; null for compressed formats. */
  bitDepth: number | null;
  encoding: SampleEncoding | null;
  durationSec: number;
  /** Recording date from the file metadata (BWF bext), if any. ISO date `YYYY-MM-DD`. */
  recordedOn: string | null;
}

/** Output of the analysis pass: everything later steps need, without the PCM. */
export interface Envelope {
  /** Loudest channel RMS per window, in dBFS. */
  rmsDb: Float32Array;
  windowSec: number;
  /** Min/max sample over all channels per peak bucket, for drawing the waveform. */
  peakMin: Float32Array;
  peakMax: Float32Array;
  peakSec: number;
  durationSec: number;
}

export interface CutSettings {
  thresholdDb: number;
  minSilenceSec: number;
  minTrackSec: number;
}

export interface DetectedTrack extends Range {
  /** Shorter than the minimum track length: hidden in "Removed tracks". */
  short: boolean;
}
