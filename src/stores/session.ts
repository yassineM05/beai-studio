"use client";

import * as React from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Session } from "@/types/domain";
import { setAuthToken } from "@/services/http";

interface SessionState {
  session: Session | null;
  /** Email awaiting verification after sign-up. */
  pendingEmail: string | null;
  setSession: (s: Session | null) => void;
  setPendingEmail: (e: string | null) => void;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      pendingEmail: null,
      setSession: (session) => {
        setAuthToken(session?.token ?? null);
        set({ session });
      },
      setPendingEmail: (pendingEmail) => set({ pendingEmail }),
    }),
    {
      name: "beai.session",
      onRehydrateStorage: () => (state) => setAuthToken(state?.session?.token ?? null),
    },
  ),
);

/** True once persisted state has loaded on the client (avoids redirect flicker). */
export function useSessionHydrated() {
  return React.useSyncExternalStore(
    (onChange) => useSessionStore.persist.onFinishHydration(onChange),
    () => useSessionStore.persist.hasHydrated(),
    () => false,
  );
}
