"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Demo controls — only meaningful while NEXT_PUBLIC_API_MODE=mock.
 * Lets presenters show failure and slow-network states on purpose.
 */
interface DemoState {
  simulateFailures: boolean;
  latency: "fast" | "realistic" | "slow";
  setSimulateFailures: (v: boolean) => void;
  setLatency: (v: DemoState["latency"]) => void;
}

export const useDemoStore = create<DemoState>()(
  persist(
    (set) => ({
      simulateFailures: false,
      latency: "realistic",
      setSimulateFailures: (simulateFailures) => set({ simulateFailures }),
      setLatency: (latency) => set({ latency }),
    }),
    { name: "beai.demo" },
  ),
);

export const latencyFactor = () => {
  const l = useDemoStore.getState().latency;
  return l === "fast" ? 0.35 : l === "slow" ? 2.6 : 1;
};
