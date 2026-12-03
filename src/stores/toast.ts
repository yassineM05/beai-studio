"use client";

import { create } from "zustand";
import type { ReactNode } from "react";

export type ToastVariant = "success" | "error" | "info" | "loading" | "warning";

export interface Toast {
  id: string;
  title: string;
  description?: ReactNode;
  variant: ToastVariant;
  duration: number;
  action?: { label: string; onClick: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, "id" | "duration"> & { id?: string; duration?: number }) => string;
  update: (id: string, patch: Partial<Toast>) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (t) => {
    const id = t.id ?? Math.random().toString(36).slice(2);
    const toast: Toast = { duration: t.variant === "loading" ? Infinity : 4200, ...t, id };
    set((s) => ({ toasts: [...s.toasts.filter((x) => x.id !== id), toast].slice(-4) }));
    return id;
  },
  update: (id, patch) =>
    set((s) => ({
      toasts: s.toasts.map((t) =>
        t.id === id
          ? { ...t, ...patch, duration: patch.duration ?? (patch.variant && patch.variant !== "loading" ? 4200 : t.duration) }
          : t,
      ),
    })),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

type Opts = { description?: ReactNode; action?: Toast["action"]; id?: string; duration?: number };

const push = (variant: ToastVariant) => (title: string, opts: Opts = {}) =>
  useToastStore.getState().push({ title, variant, ...opts });

export const toast = {
  success: push("success"),
  error: push("error"),
  info: push("info"),
  warning: push("warning"),
  loading: push("loading"),
  update: (id: string, patch: Partial<Toast>) => useToastStore.getState().update(id, patch),
  dismiss: (id: string) => useToastStore.getState().dismiss(id),
  /** Runs a promise with loading → success/error transitions. */
  promise: async <T,>(
    p: Promise<T>,
    msgs: { loading: string; success: string | ((v: T) => string); error?: string | ((e: unknown) => string) },
  ) => {
    const id = push("loading")(msgs.loading);
    try {
      const v = await p;
      useToastStore.getState().update(id, {
        variant: "success",
        title: typeof msgs.success === "function" ? msgs.success(v) : msgs.success,
      });
      return v;
    } catch (e) {
      const fallback = e instanceof Error ? e.message : "Une erreur est survenue";
      useToastStore.getState().update(id, {
        variant: "error",
        title: msgs.error ? (typeof msgs.error === "function" ? msgs.error(e) : msgs.error) : fallback,
      });
      throw e;
    }
  },
};
