import type { DecodeClient } from './decodeClient';
import { Player } from './player';
import type { PcmRange } from './rangeReader';

const SR = 1000;

/** Just enough Web Audio to see what the player schedules. */
class FakeContext {
  currentTime = 0;
  buffers: { data: Float32Array; at: number }[] = [];
  destination = {};
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return {
      duration: length / sampleRate,
      copyToChannel: (ch: Float32Array, c: number) => c === 0 && data.set(ch),
      data,
    };
  }
  createBufferSource() {
    const node = {
      buffer: null as null | { data: Float32Array },
      connect: () => {},
      stop: () => {},
      onended: null,
      start: (at: number) => this.buffers.push({ data: node.buffer!.data, at }),
    };
    return node;
  }
}

/** A constant full-scale signal, so the samples heard are the gain itself. */
const decoder = {
  read: (start: number, end: number): Promise<PcmRange> => {
    const n = Math.max(0, Math.round((Math.min(end, 20) - start) * SR));
    return Promise.resolve({ start, sampleRate: SR, planar: [new Float32Array(n).fill(1)] });
  },
} as unknown as DecodeClient;

let ctx: FakeContext;
beforeEach(() => {
  ctx = new FakeContext();
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return ctx;
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function heard(fadeIn: boolean, fadeOut: boolean): Promise<Float32Array> {
  const player = new Player(decoder);
  player.play({ segments: [{ start: 5, end: 15 }], fadeIn, fadeOut }, 0, () => {});
  await vi.waitFor(() => expect(ctx.buffers.reduce((s, b) => s + b.data.length, 0)).toBeGreaterThanOrEqual(8000));
  ctx.currentTime = 100; // let the look-ahead schedule the rest
  await vi.waitFor(() => expect(ctx.buffers.reduce((s, b) => s + b.data.length, 0)).toBe(10000), { timeout: 2000 });
  player.dispose();
  const out = new Float32Array(10000);
  let o = 0;
  for (const b of [...ctx.buffers].sort((a, b) => a.at - b.at)) {
    out.set(b.data, o);
    o += b.data.length;
  }
  return out;
}

describe('Player fades', () => {
  it('plays the track untouched without fades', async () => {
    const s = await heard(false, false);
    expect(s[0]).toBe(1);
    expect(s[9999]).toBe(1);
  });

  it('fades in and out as the track sounds, past the silent margin', async () => {
    const s = await heard(true, true);
    expect(s[0]).toBe(0);
    expect(s[500]).toBeCloseTo(0.0625, 2); // still in the fade where the music starts
    expect(s[1000]).toBeCloseTo(0.25, 2);
    expect(s[5000]).toBe(1);
    expect(s[8500]).toBeCloseTo(0.25, 2);
    expect(s[9999]).toBeLessThan(0.01);
  });
});
