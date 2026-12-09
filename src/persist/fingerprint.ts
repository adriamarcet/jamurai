const EDGE = 1024 * 1024;

/**
 * Identifies an audio file without reading all of it: SHA-256 of its size,
 * first MB and last MB. Same file on another computer → same fingerprint;
 * a re-encoded or trimmed copy → different.
 */
export async function fingerprint(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(0, EDGE).arrayBuffer());
  const tail = new Uint8Array(await file.slice(Math.max(EDGE, file.size - EDGE)).arrayBuffer());
  const size = new TextEncoder().encode(String(file.size));
  const all = new Uint8Array(size.length + head.length + tail.length);
  all.set(size);
  all.set(head, size.length);
  all.set(tail, size.length + head.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return [...hash.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
