import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny';
import { EnvelopeBuilder } from './envelope';
import type { Envelope, SourceInfo } from './types';
import { decodeFrames, parseWavHeader, WavError } from './wav';

export type AnalysisErrorCode =
  | 'not-audio'
  | 'unsupported-codec'
  | 'unsupported-format'
  | 'no-data'
  | 'read-failed'
  | 'unknown';

export class AnalysisError extends Error {
  constructor(public readonly code: AnalysisErrorCode) {
    super(code);
  }
}

export interface AnalysisResult {
  info: SourceInfo;
  envelope: Envelope;
}

/** Called with the fraction of the file already analysed, 0–1. */
export type ProgressFn = (ratio: number) => void;

const WAV_BLOCK_BYTES = 4 * 1024 * 1024;

const fileReader = (file: Blob) => async (offset: number, length: number) =>
  new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());

async function analyzeWav(file: Blob, onProgress: ProgressFn): Promise<AnalysisResult> {
  const fmt = await parseWavHeader(fileReader(file), file.size);
  const env = new EnvelopeBuilder(fmt.sampleRate, fmt.channels);
  const block = Math.max(fmt.blockAlign, Math.floor(WAV_BLOCK_BYTES / fmt.blockAlign) * fmt.blockAlign);
  const end = fmt.dataOffset + fmt.dataBytes;

  for (let pos = fmt.dataOffset; pos < end; pos += block) {
    const bytes = new Uint8Array(await file.slice(pos, Math.min(end, pos + block)).arrayBuffer());
    env.push(decodeFrames(bytes, fmt));
    onProgress((Math.min(end, pos + block) - fmt.dataOffset) / fmt.dataBytes);
  }

  const envelope = env.finish();
  return {
    envelope,
    info: {
      container: 'wav',
      codec: fmt.encoding === 'float' ? `pcm-f${fmt.bitsPerSample}` : `pcm-s${fmt.bitsPerSample}`,
      sampleRate: fmt.sampleRate,
      channels: fmt.channels,
      bitDepth: fmt.bitsPerSample,
      encoding: fmt.encoding,
      durationSec: envelope.durationSec,
      recordedOn: fmt.recordedOn,
    },
  };
}

async function analyzeCompressed(file: Blob, onProgress: ProgressFn): Promise<AnalysisResult> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack().catch(() => null);
    if (!track) throw new AnalysisError('not-audio');
    if (!(await track.canDecode())) throw new AnalysisError('unsupported-codec');

    const duration = await track.computeDuration();
    const channels = track.numberOfChannels;
    const env = new EnvelopeBuilder(track.sampleRate, channels);
    const sink = new AudioSampleSink(track);
    let lastReport = 0;

    for await (const sample of sink.samples()) {
      const planar: Float32Array[] = [];
      for (let c = 0; c < channels; c++) {
        const plane = new Float32Array(sample.numberOfFrames);
        sample.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
        planar.push(plane);
      }
      const end = sample.timestamp + sample.duration;
      sample.close();
      env.push(planar);
      if (duration > 0 && end - lastReport > 1) {
        lastReport = end;
        onProgress(Math.min(1, end / duration));
      }
    }

    const envelope = env.finish();
    onProgress(1);
    return {
      envelope,
      info: {
        container: 'compressed',
        codec: track.codec ?? 'unknown',
        sampleRate: track.sampleRate,
        channels,
        bitDepth: null,
        encoding: null,
        durationSec: envelope.durationSec,
        recordedOn: null,
      },
    };
  } finally {
    input.dispose();
  }
}

/**
 * Read the whole file once, block by block, and keep only its loudness
 * envelope and waveform peaks. Never holds the decoded recording in memory.
 */
export async function analyzeFile(file: Blob, onProgress: ProgressFn): Promise<AnalysisResult> {
  try {
    return await analyzeWav(file, onProgress);
  } catch (err) {
    if (err instanceof WavError) {
      if (err.code !== 'not-wav') throw new AnalysisError(err.code);
    } else {
      throw err instanceof AnalysisError ? err : new AnalysisError('read-failed');
    }
  }
  try {
    return await analyzeCompressed(file, onProgress);
  } catch (err) {
    if (err instanceof AnalysisError) throw err;
    throw new AnalysisError('unknown');
  }
}
