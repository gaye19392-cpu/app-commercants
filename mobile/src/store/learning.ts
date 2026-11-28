/** Progression des formations et badges déjà fêtés (sur le téléphone, hors ligne). */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { LessonProgress } from "@/domain/trainings";
import { kvStorage } from "@/lib/storage";

type LearningState = {
  lessons: Record<string, LessonProgress>;
  celebrated: string[];
  savePosition: (lessonId: string, position: number) => void;
  complete: (lessonId: string) => void;
  markCelebrated: (codes: string[]) => void;
};

export const useLearning = create<LearningState>()(
  persist(
    (set) => ({
      lessons: {},
      celebrated: [],
      savePosition: (id, position) =>
        set((s) => ({ lessons: { ...s.lessons, [id]: { position, done: s.lessons[id]?.done ?? false } } })),
      complete: (id) => set((s) => ({ lessons: { ...s.lessons, [id]: { position: 0, done: true } } })),
      markCelebrated: (codes) => set((s) => ({ celebrated: [...new Set([...s.celebrated, ...codes])] })),
    }),
    { name: "learning", storage: createJSONStorage(() => kvStorage) },
  ),
);
