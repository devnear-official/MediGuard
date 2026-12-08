import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Language } from "@medibox/shared/types";
import { getLocales } from "expo-localization";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface AppState {
  language: Language;
  onboardingDone: boolean;
  /** Family member whose data is shown across the app. */
  activeMemberId: string | null;
  /** Dose times used to convert "1+0+1" patterns into reminders. */
  doseSlots: [string, string, string];
  setLanguage: (l: Language) => void;
  completeOnboarding: () => void;
  setActiveMember: (id: string | null) => void;
  setDoseSlots: (s: [string, string, string]) => void;
  reset: () => void;
}

// Bangla-first: default to Bangla unless the phone is set to a non-Bangla language AND not in Bangladesh.
const locale = getLocales()[0];
const defaultLanguage: Language = locale?.languageCode === "en" && locale?.regionCode !== "BD" ? "en" : "bn";

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      language: defaultLanguage,
      onboardingDone: false,
      activeMemberId: null,
      doseSlots: ["08:00", "14:00", "21:00"],
      setLanguage: (language) => set({ language }),
      completeOnboarding: () => set({ onboardingDone: true }),
      setActiveMember: (activeMemberId) => set({ activeMemberId }),
      setDoseSlots: (doseSlots) => set({ doseSlots }),
      reset: () => set({ activeMemberId: null }),
    }),
    { name: "medibox-app", storage: createJSONStorage(() => AsyncStorage), version: 1 },
  ),
);
