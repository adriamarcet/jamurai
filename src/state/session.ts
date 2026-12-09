import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { startAnalysis } from '../audio/analysisClient';
import type { AnalysisErrorCode, AnalysisResult } from '../audio/analyzeFile';
import { DEFAULT_SETTINGS, sanitizeSetting } from '../audio/silence';
import type { CutSettings } from '../audio/types';

export type AnalysisState =
  | { status: 'idle' }
  | { status: 'running'; ratio: number; remainingSec: number | null }
  | { status: 'cancelled' }
  | { status: 'error'; code: AnalysisErrorCode }
  | { status: 'done'; result: AnalysisResult; elapsedSec: number };

interface SessionState {
  file: File | null;
  settings: CutSettings;
  analysis: AnalysisState;
  setFile: (file: File) => void;
  setSetting: (key: keyof CutSettings, value: number | string | null) => void;
  resetSettings: () => void;
  setSettings: (settings: CutSettings) => void;
  /** Use a stored analysis of this same file instead of reading it again. */
  setAnalysisResult: (result: AnalysisResult) => void;
  analyze: () => void;
  cancelAnalysis: () => void;
}

let running: { cancel: () => void } | null = null;

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      file: null,
      settings: DEFAULT_SETTINGS,
      analysis: { status: 'idle' },

      setFile: (file) => {
        running?.cancel();
        running = null;
        set({ file, analysis: { status: 'idle' } });
      },

      setSetting: (key, value) =>
        set((s) => ({ settings: { ...s.settings, [key]: sanitizeSetting(key, value, s.settings[key]) } })),

      resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
      setSettings: (settings) => set({ settings }),
      setAnalysisResult: (result) => {
        running?.cancel();
        running = null;
        set({ analysis: { status: 'done', result, elapsedSec: 0 } });
      },

      analyze: () => {
        const { file } = get();
        if (!file) return;
        running?.cancel();
        set({ analysis: { status: 'running', ratio: 0, remainingSec: null } });
        running = startAnalysis(file, {
          onProgress: (ratio, remainingSec) => set({ analysis: { status: 'running', ratio, remainingSec } }),
          onDone: (result, elapsedSec) => {
            running = null;
            set({ analysis: { status: 'done', result, elapsedSec } });
          },
          onError: (code) => {
            running = null;
            set({ analysis: { status: 'error', code } });
          },
        });
      },

      cancelAnalysis: () => {
        running?.cancel();
        running = null;
        set({ analysis: { status: 'cancelled' } });
      },
    }),
    {
      name: 'jamurai.cut-settings',
      partialize: (s) => ({ settings: s.settings }),
    },
  ),
);
