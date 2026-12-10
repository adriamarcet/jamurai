import type { AnalysisResult } from '../audio/analyzeFile';
import { parseJamurai, rowCount, type SessionDoc } from './sessionDoc';

/**
 * Sessions live in IndexedDB, keyed by the audio fingerprint: one per
 * rehearsal. The analysis (envelope, ≈ 6 MB per hour) is kept apart so the
 * recent list stays light and "Continue" needs no new analysis.
 */
const DB_NAME = 'jamurai';
const SESSIONS = 'sessions';
const ANALYSES = 'analyses';
export const MAX_SESSIONS = 20;

export interface SessionSummary {
  id: string;
  name: string;
  size: number;
  durationSec: number;
  trackCount: number;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore(SESSIONS).createIndex('savedAt', 'savedAt');
      db.createObjectStore(ANALYSES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('indexedDB'));
    };
  });
  return dbPromise;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB'));
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('indexedDB'));
  });
}

export async function saveSession(doc: SessionDoc): Promise<void> {
  const db = await open();
  const tx = db.transaction([SESSIONS, ANALYSES], 'readwrite');
  tx.objectStore(SESSIONS).put(doc, doc.audio.fingerprint);
  await finished(tx);
  await prune();
}

export async function saveAnalysis(id: string, result: AnalysisResult): Promise<void> {
  const db = await open();
  const tx = db.transaction(ANALYSES, 'readwrite');
  tx.objectStore(ANALYSES).put(result, id);
  await finished(tx);
}

/** A stored session, brought up to the current format (older versions are migrated on read). */
export async function getSession(id: string): Promise<SessionDoc | undefined> {
  const db = await open();
  const raw = await done(db.transaction(SESSIONS).objectStore(SESSIONS).get(id) as IDBRequest<SessionDoc | undefined>);
  if (!raw) return undefined;
  try {
    return parseJamurai(JSON.stringify(raw));
  } catch {
    return undefined;
  }
}

export async function getAnalysis(id: string): Promise<AnalysisResult | undefined> {
  const db = await open();
  return done(db.transaction(ANALYSES).objectStore(ANALYSES).get(id) as IDBRequest<AnalysisResult | undefined>);
}

export async function deleteSession(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction([SESSIONS, ANALYSES], 'readwrite');
  tx.objectStore(SESSIONS).delete(id);
  tx.objectStore(ANALYSES).delete(id);
  await finished(tx);
}

/** Most recent first. */
export async function listSessions(): Promise<SessionSummary[]> {
  const db = await open();
  const all = await done(db.transaction(SESSIONS).objectStore(SESSIONS).getAll() as IDBRequest<SessionDoc[]>);
  return all
    .sort((a, b) => b.savedAt - a.savedAt)
    .map((d) => ({
      id: d.audio.fingerprint,
      name: d.audio.name,
      size: d.audio.size,
      durationSec: d.audio.durationSec,
      trackCount: rowCount(d),
      savedAt: d.savedAt,
    }));
}

async function prune() {
  const list = await listSessions();
  for (const old of list.slice(MAX_SESSIONS)) await deleteSession(old.id);
}
