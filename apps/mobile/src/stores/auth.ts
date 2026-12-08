import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { clearPersistedCache } from "@/lib/query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "./app";

interface AuthState {
  session: Session | null;
  initialized: boolean;
  /** True while handling a password-recovery deep link. */
  recovering: boolean;
  init: () => () => void;
  signOut: () => Promise<void>;
}

export const useAuth = create<AuthState>((set) => ({
  session: null,
  initialized: false,
  recovering: false,
  init: () => {
    supabase.auth.getSession().then(({ data }) => set({ session: data.session, initialized: true }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      set({ session, initialized: true, recovering: event === "PASSWORD_RECOVERY" });
    });
    return () => data.subscription.unsubscribe();
  },
  signOut: async () => {
    await supabase.auth.signOut();
    // Medical data must not survive sign-out on a shared phone.
    await clearPersistedCache();
    useAppStore.getState().reset();
    const { clearWallet } = await import("@/lib/wallet");
    await clearWallet();
    const { cancelAllReminders } = await import("@/lib/notifications");
    await cancelAllReminders();
    set({ session: null });
  },
}));

export const useUserId = () => useAuth((s) => s.session?.user.id ?? null);
