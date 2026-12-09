import type { SampleEncoding } from './types';

export interface WavFormat {
  riff: 'RIFF' | 'RF64';
  encoding: SampleEncoding;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  /** Bytes per frame (all channels). */
  blockAlign: number;
  dataOffset: number;
  /** Bytes of audio data actually present in the file. */
  dataBytes: number;
  frames: number;
  /** `YYYY-MM-DD` from a BWF `bext` chunk, if present and valid. */
  recordedOn: string | null;
}

export class WavError extends Error {
  constructor(public readonly code: 'not-wav' | 'unsupported-format' | 'no-data') {
    super(code);
  }
}

export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

const WAVE_FORMAT_PCM = 0x0001;
const WAVE_FORMAT_IEEE_FLOAT = 0x0003;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;

function fourCC(b: Uint8Array, at: number): string {
  return String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
}

function u64(view: DataView, at: number): number {
  return view.getUint32(at, true) + view.getUint32(at + 4, true) * 2 ** 32;
}

/**
 * Parse a WAV / BWF / RF64 header reading only the chunks it needs, so a
 * multi-gigabyte file is never loaded into memory.
 */
export async function parseWavHeader(read: ByteReader, fileSize: number): Promise<WavFormat> {
  const head = await read(0, 12);
  const riff = fourCC(head, 0);
  if ((riff !== 'RIFF' && riff !== 'RF64') || fourCC(head, 8) !== 'WAVE') {
    throw new WavError('not-wav');
  }

  let ds64DataSize: number | null = null;
  let fmt: Omit<WavFormat, 'riff' | 'dataOffset' | 'dataBytes' | 'frames' | 'recordedOn'> | null = null;
  let recordedOn: string | null = null;
  let offset = 12;

  while (offset + 8 <= fileSize) {
    const hdr = await read(offset, 8);
    const id = fourCC(hdr, 0);
    const size = new DataView(hdr.buffer, hdr.byteOffset, 8).getUint32(4, true);
    const body = offset + 8;

    if (id === 'ds64') {
      const b = await read(body, Math.min(size, 28));
      ds64DataSize = u64(new DataView(b.buffer, b.byteOffset, b.byteLength), 8);
    } else if (id === 'fmt ') {
      const b = await read(body, Math.min(size, 40));
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      let tag = v.getUint16(0, true);
      const bits = v.getUint16(14, true);
      if (tag === WAVE_FORMAT_EXTENSIBLE && b.byteLength >= 26) tag = v.getUint16(24, true);
      let encoding: SampleEncoding;
      if (tag === WAVE_FORMAT_PCM && [8, 16, 24, 32].includes(bits)) encoding = 'pcm';
      else if (tag === WAVE_FORMAT_IEEE_FLOAT && (bits === 32 || bits === 64)) encoding = 'float';
      else throw new WavError('unsupported-format');
      fmt = {
        encoding,
        channels: v.getUint16(2, true),
        sampleRate: v.getUint32(4, true),
        blockAlign: v.getUint16(12, true),
        bitsPerSample: bits,
      };
      if (fmt.channels < 1 || fmt.sampleRate < 1 || fmt.blockAlign !== (fmt.channels * bits) / 8) {
        throw new WavError('unsupported-format');
      }
    } else if (id === 'bext' && size >= 338) {
      const b = await read(body + 320, 10);
      const date = new TextDecoder('latin1').decode(b).replace(/[:/ ]/g, '-');
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))) recordedOn = date;
    } else if (id === 'data') {
      if (!fmt) throw new WavError('unsupported-format');
      const declared = size === 0xffffffff && ds64DataSize !== null ? ds64DataSize : size;
      // Recorders that stop abruptly leave a wrong (often 0) size: trust the file.
      const available = fileSize - body;
      const bytes = declared > 0 && declared <= available ? declared : available;
      const frames = Math.floor(bytes / fmt.blockAlign);
      if (frames === 0) throw new WavError('no-data');
      return { riff, ...fmt, dataOffset: body, dataBytes: frames * fmt.blockAlign, frames, recordedOn };
    }

    const chunkSize = id === 'data' || size !== 0xffffffff ? size : 0;
    offset = body + chunkSize + (chunkSize & 1);
  }
  throw new WavError(fmt ? 'no-data' : 'unsupported-format');
}

/** Convert interleaved WAV bytes into one Float32Array per channel, in [-1, 1]. */
export function decodeFrames(bytes: Uint8Array, fmt: WavFormat): Float32Array[] {
  const { channels, blockAlign, bitsPerSample: bits, encoding } = fmt;
  const frames = Math.floor(bytes.byteLength / blockAlign);
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const step = bits / 8;

  for (let f = 0; f < frames; f++) {
    let p = f * blockAlign;
    for (let c = 0; c < channels; c++, p += step) {
      let x: number;
      if (encoding === 'float') {
        x = bits === 32 ? v.getFloat32(p, true) : v.getFloat64(p, true);
      } else if (bits === 16) {
        x = v.getInt16(p, true) / 32768;
      } else if (bits === 24) {
        const n = v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16);
        x = n / 8388608;
      } else if (bits === 32) {
        x = v.getInt32(p, true) / 2147483648;
      } else {
        x = (v.getUint8(p) - 128) / 128;
      }
      out[c]![f] = x;
    }
  }
  return out;
}
