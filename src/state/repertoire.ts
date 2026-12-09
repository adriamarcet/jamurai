import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Song names (tags) used before, remembered for the next rehearsals. */
interface RepertoireState {
  tags: string[];
  remember: (tag: string) => void;
  forget: (tag: string) => void;
}

export const useRepertoire = create<RepertoireState>()(
  persist(
    (set) => ({
      tags: [],
      remember: (tag) =>
        set((s) =>
          s.tags.some((t) => t.localeCompare(tag, undefined, { sensitivity: 'base' }) === 0)
            ? s
            : { tags: [...s.tags, tag].sort((a, b) => a.localeCompare(b)) },
        ),
      forget: (tag) => set((s) => ({ tags: s.tags.filter((t) => t !== tag) })),
    }),
    { name: 'jamurai.repertoire' },
  ),
);
