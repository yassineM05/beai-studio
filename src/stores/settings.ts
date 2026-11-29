"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Client-side preferences. These would sync to the account service once it
 * exposes a preferences endpoint; until then they live in this browser only.
 */
export type NotificationKey =
  "renderComplete" | "renderFailed" | "agentDigest" | "creditsLow" | "productNews" | "inAppJobs";

interface SettingsState {
  notifications: Record<NotificationKey, boolean>;
  digest: "daily" | "weekly";
  /** Pre-selected language for new personas and videos. */
  defaultLanguage: string;
  reduceMotion: "system" | "always";
  setNotification: (k: NotificationKey, v: boolean) => void;
  setDigest: (v: SettingsState["digest"]) => void;
  setDefaultLanguage: (v: string) => void;
  setReduceMotion: (v: SettingsState["reduceMotion"]) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      notifications: {
        renderComplete: true,
        renderFailed: true,
        agentDigest: true,
        creditsLow: true,
        productNews: false,
        inAppJobs: true,
      },
      digest: "weekly",
      defaultLanguage: "en",
      reduceMotion: "system",
      setNotification: (k, v) => set((s) => ({ notifications: { ...s.notifications, [k]: v } })),
      setDigest: (digest) => set({ digest }),
      setDefaultLanguage: (defaultLanguage) => set({ defaultLanguage }),
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
    }),
    { name: "beai.settings" },
  ),
);
