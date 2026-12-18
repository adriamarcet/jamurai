import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** 'system' means no manual choice yet: the app follows the system, dark if it says nothing. */
export type ThemePreference = 'system' | 'light' | 'dark';

interface PreferencesState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'jamurai.preferences' },
  ),
);
