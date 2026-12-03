import { z } from "zod";

// Shared by the server (adapter contracts) and the browser (AnimationDirector, P4).
// Times are in milliseconds from the start of the audio.

/** The 15 Oculus/Meta visemes. Morph targets are named `viseme_<id>` in the GLB. */
export const VISEMES = [
  "sil",
  "PP",
  "FF",
  "TH",
  "DD",
  "kk",
  "CH",
  "SS",
  "nn",
  "RR",
  "aa",
  "E",
  "I",
  "O",
  "U",
] as const;
export type Viseme = (typeof VISEMES)[number];

export const visemeMorphName = (v: Viseme) => `viseme_${v}`;
export const VISEME_MORPH_TARGETS = VISEMES.map(visemeMorphName);

/**
 * Rhubarb Lip Sync mouth shapes → visemes, for an aligner adapter built on
 * Rhubarb (or any tool using the Preston Blair set).
 */
export const RHUBARB_TO_VISEME: Record<string, Viseme> = {
  A: "PP", // closed: M, B, P
  B: "kk", // slightly open, teeth together: K, S, T, EE
  C: "E", // open: EH, AE
  D: "aa", // wide open: AA
  E: "O", // rounded: AO, ER
  F: "U", // puckered: UW, OW, W
  G: "FF", // F, V
  H: "nn", // L
  X: "sil", // idle
};

/** The 52 ARKit face blendshapes, exact names (case-sensitive). */
export const ARKIT_BLENDSHAPES = [
  "eyeBlinkLeft",
  "eyeLookDownLeft",
  "eyeLookInLeft",
  "eyeLookOutLeft",
  "eyeLookUpLeft",
  "eyeSquintLeft",
  "eyeWideLeft",
  "eyeBlinkRight",
  "eyeLookDownRight",
  "eyeLookInRight",
  "eyeLookOutRight",
  "eyeLookUpRight",
  "eyeSquintRight",
  "eyeWideRight",
  "jawForward",
  "jawLeft",
  "jawRight",
  "jawOpen",
  "mouthClose",
  "mouthFunnel",
  "mouthPucker",
  "mouthLeft",
  "mouthRight",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "mouthDimpleLeft",
  "mouthDimpleRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthRollLower",
  "mouthRollUpper",
  "mouthShrugLower",
  "mouthShrugUpper",
  "mouthPressLeft",
  "mouthPressRight",
  "mouthLowerDownLeft",
  "mouthLowerDownRight",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "cheekPuff",
  "cheekSquintLeft",
  "cheekSquintRight",
  "noseSneerLeft",
  "noseSneerRight",
  "tongueOut",
] as const;
export type ArkitBlendshape = (typeof ARKIT_BLENDSHAPES)[number];

/** Every morph target an avatar GLB must expose. */
export const REQUIRED_MORPH_TARGETS: string[] = [...ARKIT_BLENDSHAPES, ...VISEME_MORPH_TARGETS];

/**
 * Humanoid bones an avatar must have, Mixamo names without the `mixamorig:`
 * prefix (exporters vary: `mixamorig:`, `mixamorig1:`, none). Fingers are optional.
 */
export const MIXAMO_REQUIRED_BONES = [
  "Hips",
  "Spine",
  "Spine1",
  "Spine2",
  "Neck",
  "Head",
  "LeftShoulder",
  "LeftArm",
  "LeftForeArm",
  "LeftHand",
  "RightShoulder",
  "RightArm",
  "RightForeArm",
  "RightHand",
  "LeftUpLeg",
  "LeftLeg",
  "LeftFoot",
  "LeftToeBase",
  "RightUpLeg",
  "RightLeg",
  "RightFoot",
  "RightToeBase",
] as const;

export function normalizeBoneName(name: string): string {
  return name.replace(/^mixamorig\d*[:_]?/i, "");
}

// ── Timings ──────────────────────────────────────────────────────────────────

const ms = z.number().finite().min(0);

export const wordTimingSchema = z
  .object({
    word: z.string().min(1),
    start: ms,
    end: ms,
    confidence: z.number().min(0).max(1).optional(),
  })
  .refine((w) => w.end >= w.start, "end < start");
export type WordTiming = z.infer<typeof wordTimingSchema>;

export const phonemeCueSchema = z
  .object({ phoneme: z.string().min(1), start: ms, end: ms })
  .refine((p) => p.end >= p.start, "end < start");
export type PhonemeCue = z.infer<typeof phonemeCueSchema>;

export const visemeCueSchema = z
  .object({
    viseme: z.enum(VISEMES),
    start: ms,
    end: ms,
    weight: z.number().min(0).max(1).optional(),
  })
  .refine((v) => v.end >= v.start, "end < start");
export type VisemeCue = z.infer<typeof visemeCueSchema>;

/** Where viseme timings come from: the TTS itself, an aligner run on the audio, or a text estimate. */
export const TIMING_SOURCES = ["provider", "aligned", "estimated"] as const;
export type TimingSource = (typeof TIMING_SOURCES)[number];

/**
 * Checks a list of cues is ordered, does not overlap and stays inside the
 * audio. Returns the problems found (empty when valid).
 */
export function timelineProblems(
  cues: { start: number; end: number }[],
  durationMs: number,
  toleranceMs = 50,
): string[] {
  const problems: string[] = [];
  let previousEnd = 0;
  cues.forEach((cue, i) => {
    if (cue.start + 1 < previousEnd)
      problems.push(`#${i} chevauche le précédent (${cue.start} < ${previousEnd})`);
    if (cue.end > durationMs + toleranceMs)
      problems.push(`#${i} dépasse la fin de l'audio (${cue.end} > ${durationMs})`);
    previousEnd = Math.max(previousEnd, cue.end);
  });
  return problems;
}
