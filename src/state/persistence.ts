import { create } from 'zustand';
import {
  deleteSession,
  getAnalysis,
  getSession,
  listSessions,
  saveAnalysis,
  saveSession,
  type SessionSummary,
} from '../persist/db';
import { fingerprint } from '../persist/fingerprint';
import {
  parseJamurai,
  SESSION_VERSION,
  SessionDocParseError,
  type SessionDoc,
  type SessionDocError,
} from '../persist/sessionDoc';
import { hasEdits, useEditor } from './editor';
import { useExport } from './exporter';
import { useSession } from './session';

export type PickError = 'mismatch' | SessionDocError | 'storage';

interface PersistenceState {
  /** Fingerprint of the chosen audio, once computed. */
  fingerprint: string | null;
  /** Saved work waiting for its audio (from the recent list or a .jamurai). */
  waitingFor: SessionDoc | null;
  /** The chosen audio already has saved work: ask before overwriting it. */
  found: SessionDoc | null;
  /** Saved work to apply as soon as the analysis is ready. */
  resume: SessionDoc | null;
  error: PickError | null;
  recent: SessionSummary[];
  /** IndexedDB works (not in some private modes). */
  available: boolean;
}

export const usePersistence = create<PersistenceState>()(() => ({
  fingerprint: null,
  waitingFor: null,
  found: null,
  resume: null,
  error: null,
  recent: [],
  available: true,
}));

const setP = usePersistence.setState;

export async function refreshRecent() {
  try {
    setP({ recent: await listSessions(), available: true });
  } catch {
    setP({ recent: [], available: false });
  }
}

/** A file was chosen (picker or drop). */
export async function openFile(file: File) {
  const { waitingFor } = usePersistence.getState();
  setP({ fingerprint: null, found: null, resume: null, error: null });
  // Date and album belong to one rehearsal: a new audio starts from its own.
  useExport.setState({ date: null, album: null });
  if (waitingFor) {
    const fp = await fingerprint(file);
    if (fp !== waitingFor.audio.fingerprint) {
      setP({ error: 'mismatch' });
      return;
    }
    useSession.getState().setFile(file);
    setP({ fingerprint: fp });
    await resumeWith(waitingFor);
    return;
  }
  useSession.getState().setFile(file);
  const fp = await fingerprint(file);
  if (useSession.getState().file !== file) return; // another file was chosen meanwhile
  setP({ fingerprint: fp });
  const stored = await getSession(fp).catch(() => undefined);
  if (stored && stored.tracks.length) setP({ found: stored });
}

/** Continue the saved work of the chosen file. */
export async function continueFound() {
  const { found } = usePersistence.getState();
  if (found) await resumeWith(found);
}

/** Start again from the automatic cuts; the saved work is replaced on the first edit. */
export function dismissFound() {
  setP({ found: null });
}

async function resumeWith(doc: SessionDoc) {
  setP({ waitingFor: null, found: null, resume: doc, error: null });
  useSession.getState().setSettings(doc.settings);
  useExport.getState().setDate(doc.exportDate);
  useExport.getState().setAlbum(doc.exportAlbum ?? null);
  const cached = await getAnalysis(doc.audio.fingerprint).catch(() => undefined);
  if (cached) useSession.getState().setAnalysisResult(cached);
  else useSession.getState().analyze();
}

/** Called by the editor sync on a new analysis: true if saved work was applied. */
export function takeResume(): SessionDoc | null {
  const { resume, fingerprint: fp } = usePersistence.getState();
  if (!resume || resume.audio.fingerprint !== fp) return null;
  setP({ resume: null });
  return resume;
}

/** "Continue" on a recent rehearsal: its audio is asked for next. */
export async function waitForAudio(id: string) {
  const doc = await getSession(id).catch(() => undefined);
  if (doc) setP({ waitingFor: doc, error: null });
}

export async function importJamurai(file: File) {
  try {
    const doc = parseJamurai(await file.text());
    setP({ waitingFor: doc, error: null });
  } catch (e) {
    setP({ error: e instanceof SessionDocParseError ? e.code : 'invalid' });
  }
}

export function stopWaiting() {
  setP({ waitingFor: null, error: null });
}

export function clearError() {
  setP({ error: null });
}

export async function forget(id: string) {
  await deleteSession(id).catch(() => {});
  await refreshRecent();
}

/** The work as it stands, or null if there is nothing to keep yet. */
export function currentDoc(): SessionDoc | null {
  const { file, settings, analysis } = useSession.getState();
  const { fingerprint: fp } = usePersistence.getState();
  const { tracks, tags, durationSec } = useEditor.getState();
  if (!file || !fp || analysis.status !== 'done' || !tracks.length) return null;
  return {
    format: 'jamurai',
    version: SESSION_VERSION,
    audio: { name: file.name, size: file.size, fingerprint: fp, durationSec },
    settings,
    tracks,
    songs: tags, // kept as "songs" in the format, so older files and versions still read it
    exportDate: useExport.getState().date,
    exportAlbum: useExport.getState().album,
    savedAt: Date.now(),
  };
}

let timer: ReturnType<typeof setTimeout> | null = null;
let analysisSavedFor: string | null = null;

async function flush() {
  timer = null;
  const p = usePersistence.getState();
  if (p.found || p.resume || p.waitingFor) return; // never overwrite work the person has not chosen yet
  const doc = currentDoc();
  if (!doc) return;
  try {
    // Untouched automatic cuts never replace earlier work on the same audio
    // ("Start over" erases nothing until the first edit).
    if (!hasEdits(useEditor.getState()) && (await getSession(doc.audio.fingerprint))) return;
    const { analysis } = useSession.getState();
    if (analysis.status === 'done' && analysisSavedFor !== doc.audio.fingerprint) {
      await saveAnalysis(doc.audio.fingerprint, analysis.result);
      analysisSavedFor = doc.audio.fingerprint;
    }
    await saveSession(doc);
  } catch {
    setP({ available: false });
  }
}

/** Saves continuously (debounced) while there is work; also when the tab is hidden. */
export function startAutosave(): () => void {
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), 400);
  };
  const unsubs = [
    useEditor.subscribe((s, prev) => {
      if (s.tracks !== prev.tracks || s.tags !== prev.tags) schedule();
    }),
    useSession.subscribe((s, prev) => {
      if (s.settings !== prev.settings) schedule();
    }),
    useExport.subscribe((s, prev) => {
      if (s.date !== prev.date || s.album !== prev.album) schedule();
    }),
    usePersistence.subscribe((s, prev) => {
      if (s.found !== prev.found || s.fingerprint !== prev.fingerprint) schedule();
    }),
  ];
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer) {
      clearTimeout(timer);
      void flush();
    }
  };
  document.addEventListener('visibilitychange', onHide);
  void refreshRecent();
  return () => {
    unsubs.forEach((u) => u());
    document.removeEventListener('visibilitychange', onHide);
  };
}
