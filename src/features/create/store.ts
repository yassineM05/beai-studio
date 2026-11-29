"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ID, PersonaDraft, PersonaPath } from "@/types/domain";
import { DEFAULT_RETRIEVAL } from "@/mocks/seed";
import { useSettingsStore } from "@/stores/settings";

/**
 * Wizard state lives outside the step components so Back/Continue, the
 * browser back button and even a page refresh never lose work. Object URLs
 * (local media previews) are session-only and excluded from persistence.
 */

export type StepId = "path" | "source" | "voice" | "persona" | "knowledge" | "generate" | "review" | "publish";

export interface CaptureState {
  method: "upload" | "live" | null;
  fileName?: string;
  fileKind?: "image" | "video";
  fileSize?: number;
  /** Session-only blob URL for the local preview — not persisted. */
  previewUrl?: string;
  ownership: boolean;
  consent: boolean;
  liveness: "idle" | "running" | "passed";
  /** Twin avatar created from this capture (so Continue never uploads twice). */
  avatarId?: ID;
  uploadedFor?: string;
}

export interface PublishState {
  visibility: "private" | "team" | "public";
  disclosure: boolean;
  allowDownload: boolean;
  allowedDomains: string[];
  publishedAt?: string;
  agentId?: ID;
}

export interface WizardState {
  draft: PersonaDraft;
  capture: CaptureState;
  jobId?: ID;
  projectId?: ID;
  /** Draft fingerprint the current render was produced from — detects edits after generation. */
  renderedFrom?: string;
  approved: boolean;
  publish: PublishState;
  touchedAt?: string;

  setPath: (p: PersonaPath) => void;
  patchDraft: (patch: Partial<PersonaDraft>) => void;
  patchCapture: (patch: Partial<CaptureState>) => void;
  patchPublish: (patch: Partial<PublishState>) => void;
  setJob: (jobId: ID | undefined, projectId?: ID, renderedFrom?: string) => void;
  setApproved: (v: boolean) => void;
  reset: (path?: PersonaPath) => void;
}

export function initialDraft(path: PersonaPath = "agent"): PersonaDraft {
  return {
    path,
    name: "",
    avatarId: undefined,
    voiceId: undefined,
    voiceSettings: { speed: 1, pitch: 0, stability: 60 },
    deliveryMode: path === "agent" ? "live" : "video",
    script: "",
    language: useSettingsStore.getState().defaultLanguage || "en",
    expression: "warm",
    personality: {
      role: "",
      tone: "friendly",
      responseStyle: "balanced",
      greeting: "",
      instructions: "",
      boundaries: "",
    },
    knowledge: [],
    retrieval: DEFAULT_RETRIEVAL,
  };
}

const initialCapture: CaptureState = { method: null, ownership: false, consent: false, liveness: "idle" };
const initialPublish: PublishState = { visibility: "team", disclosure: true, allowDownload: true, allowedDomains: [] };

export const useWizard = create<WizardState>()(
  persist(
    (set) => ({
      draft: initialDraft(),
      capture: initialCapture,
      approved: false,
      publish: initialPublish,

      setPath: (path) =>
        set((s) =>
          s.draft.path === path
            ? s
            : {
                // Switching path keeps what still applies (name, script, language).
                draft: {
                  ...initialDraft(path),
                  name: s.draft.name,
                  script: s.draft.script,
                  language: s.draft.language,
                  personality: s.draft.personality,
                },
                capture: initialCapture,
                jobId: undefined,
                projectId: undefined,
                renderedFrom: undefined,
                approved: false,
                touchedAt: new Date().toISOString(),
              },
        ),
      patchDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch }, touchedAt: new Date().toISOString() })),
      patchCapture: (patch) => set((s) => ({ capture: { ...s.capture, ...patch }, touchedAt: new Date().toISOString() })),
      patchPublish: (patch) => set((s) => ({ publish: { ...s.publish, ...patch } })),
      setJob: (jobId, projectId, renderedFrom) => set((s) => ({ jobId, projectId: projectId ?? s.projectId, renderedFrom: renderedFrom ?? s.renderedFrom, approved: false })),
      setApproved: (approved) => set({ approved }),
      reset: (path = "agent") =>
        set({
          draft: initialDraft(path),
          capture: initialCapture,
          jobId: undefined,
          projectId: undefined,
          renderedFrom: undefined,
          approved: false,
          publish: initialPublish,
          touchedAt: undefined,
        }),
    }),
    {
      name: "beai.wizard",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        draft: s.draft,
        capture: { ...s.capture, previewUrl: undefined, liveness: s.capture.liveness === "running" ? "idle" : s.capture.liveness },
        jobId: s.jobId,
        projectId: s.projectId,
        renderedFrom: s.renderedFrom,
        approved: s.approved,
        publish: s.publish,
        touchedAt: s.touchedAt,
      }),
    },
  ),
);

/** What a render depends on — if this changes after generation, the result is stale. */
export function draftFingerprint(d: PersonaDraft) {
  return JSON.stringify([d.avatarId, d.voiceId, d.voiceSettings, d.deliveryMode, d.script.trim(), d.language, d.expression, d.name.trim()]);
}

export interface StepDef {
  id: StepId;
  label: string;
  short: string;
}

export function stepsFor(d: PersonaDraft): StepDef[] {
  const steps: StepDef[] = [
    { id: "path", label: "Choose a path", short: "Path" },
    d.path === "clone"
      ? { id: "source", label: "Capture & consent", short: "Capture" }
      : { id: "source", label: "Avatar", short: "Avatar" },
    { id: "voice", label: "Voice", short: "Voice" },
    { id: "persona", label: "Persona", short: "Persona" },
  ];
  if (d.deliveryMode === "live") steps.push({ id: "knowledge", label: "Knowledge", short: "Knowledge" });
  steps.push(
    { id: "generate", label: "Generate", short: "Generate" },
    { id: "review", label: "Review & refine", short: "Review" },
    { id: "publish", label: "Publish & deploy", short: "Publish" },
  );
  return steps;
}

export const SCRIPT_MAX = 5000;

/** Returns a human message describing what blocks leaving `step`, or null when complete. */
export function stepBlocker(step: StepId, s: Pick<WizardState, "draft" | "capture" | "jobId" | "approved">, jobDone: boolean): string | null {
  const d = s.draft;
  switch (step) {
    case "path":
      return null;
    case "source":
      if (d.path === "clone") {
        if (!s.capture.method) return "Upload a photo or video, or record yourself live.";
        if (!s.capture.avatarId && !getCaptureFile()) return "Re-select your source media — local files aren't kept after a page refresh.";
        if (!s.capture.ownership) return "Confirm that the likeness is yours.";
        if (!s.capture.consent) return "Give consent to create your digital twin.";
        if (s.capture.liveness !== "passed") return "Complete the liveness check.";
        return null;
      }
      return d.avatarId ? null : "Choose an avatar for your agent.";
    case "voice":
      return d.voiceId ? null : "Pick a voice — or clone your own.";
    case "persona":
      if (d.name.trim().length < 2) return "Give your persona a name.";
      if (d.deliveryMode === "video") {
        if (d.script.trim().length < 20) return "Write a script of at least 20 characters.";
        if (d.script.length > SCRIPT_MAX) return `Scripts are limited to ${SCRIPT_MAX.toLocaleString("en-US")} characters.`;
      } else {
        if (!d.personality?.role?.trim()) return "Describe the agent's role.";
        if (!d.personality?.greeting?.trim()) return "Add an opening greeting.";
      }
      return null;
    case "knowledge":
      return null;
    case "generate":
      return jobDone ? null : "Generation must finish before review.";
    case "review":
      return s.approved ? null : "Approve the result to continue.";
    case "publish":
      return null;
  }
}

/** The raw captured file for the clone path. Kept in memory only — never persisted. */
let capturedFile: File | null = null;
export const getCaptureFile = () => capturedFile;
export const setCaptureFile = (f: File | null) => {
  capturedFile = f;
};
