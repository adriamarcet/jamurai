import { useEffect, useRef } from 'react';
import { detectTracks } from '../../audio/silence';
import { hasEdits, useEditor } from '../../state/editor';
import { usePlayback } from '../../state/playback';
import { takeResume } from '../../state/persistence';
import { useSession } from '../../state/session';

/** Keep the editable track list in step with the analysis and the cut settings. */
export function useEditorSync() {
  const file = useSession((s) => s.file);
  const analysis = useSession((s) => s.analysis);
  const settings = useSession((s) => s.settings);
  const env = analysis.status === 'done' ? analysis.result.envelope : null;
  const lastEnv = useRef<typeof env>(null);

  useEffect(() => {
    usePlayback.getState().setSource(file);
    return () => usePlayback.getState().setSource(null);
  }, [file]);

  useEffect(() => {
    const editor = useEditor.getState();
    if (!env) {
      editor.clear();
      lastEnv.current = null;
      return;
    }
    const isNewAnalysis = lastEnv.current !== env;
    lastEnv.current = env;
    const saved = isNewAnalysis ? takeResume() : null;
    if (saved) {
      usePlayback.getState().pause();
      editor.load(saved.tracks, detectTracks(env, settings), env.durationSec, saved.songs);
    } else if (isNewAnalysis || !hasEdits(editor)) {
      usePlayback.getState().pause();
      editor.init(detectTracks(env, settings), env.durationSec);
    } else {
      editor.markStale();
    }
  }, [env, settings]);
}

/** "Cut again with these settings": drops manual edits. */
export function recutWithCurrentSettings() {
  const { analysis, settings } = useSession.getState();
  if (analysis.status !== 'done') return;
  usePlayback.getState().pause();
  useEditor.getState().init(detectTracks(analysis.result.envelope, settings), analysis.result.envelope.durationSec);
}
