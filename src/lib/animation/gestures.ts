import type { MannerProfile } from "../ai/manner-profile.ts";
import type { TutorSegment } from "../ai/tutor-response.ts";
import { clamp, smoothstep } from "./math.ts";
import { arm, blendArm, type ArmPose } from "./pose.ts";

// Gesture clips authored in code (no third-party animation files): each clip
// gives arm targets for the LEFT arm (mirrored for the right) between a low
// and a high key pose, blended by the gesture's amplitude, with motion over
// time. Mixamo clips can replace them later through the same interface.

export const CLIPS = ["beat", "offer", "shape", "wave", "point_board", "point_student"] as const;
export type ClipName = (typeof CLIPS)[number];

type Gesture = NonNullable<TutorSegment["gesture"]>;

type ClipDef = {
  low: ArmPose;
  high: ArmPose;
  /** Motion on top of the key pose. `ms` = time since the stroke, `beats` = times since each beat. */
  motion?: (pose: ArmPose, ms: number, amplitude: number, beats: number[]) => ArmPose;
};

const pulse = (ms: number, width: number) => Math.exp(-((ms / width) ** 2));

export const CLIP_DEFS: Record<ClipName, ClipDef> = {
  // Rhythmic beat: hand in front, flicking down on stressed words.
  beat: {
    low: arm([0.12, -1, 0.12], 60, { roll: 20 }),
    high: arm([0.3, -0.75, 0.55], 90, { roll: 35 }),
    motion: (p, _ms, a, beats) => {
      let k = 0;
      for (const b of beats) k = Math.max(k, pulse(b - 60, 110));
      return { ...p, elbow: p.elbow - 16 * (0.5 + a) * k, wrist: p.wrist + 14 * k };
    },
  },
  // Metaphoric: open palms up, presenting an idea, opening slightly.
  offer: {
    low: arm([0.1, -1, 0.12], 55, { roll: 50 }),
    high: arm([0.55, -0.62, 0.55], 62, { roll: 85, wrist: -10 }),
    motion: (p, ms, a) => {
      const open = smoothstep(ms / 700);
      return { ...p, dir: [p.dir[0] + 0.12 * a * open, p.dir[1], p.dir[2]], roll: p.roll + 8 * open };
    },
  },
  // Iconic: hands facing each other, outlining a shape (opening then closing).
  shape: {
    low: arm([0.12, -1, 0.15], 65, { twist: 25, roll: 40 }),
    high: arm([0.45, -0.6, 0.6], 70, { twist: 5, roll: 45 }),
    motion: (p, ms, a) => {
      const swing = Math.sin(clamp(ms / 1100) * Math.PI);
      return { ...p, dir: [p.dir[0] + 0.18 * a * swing, p.dir[1] + 0.05 * swing, p.dir[2]] };
    },
  },
  // Iconic greeting: forearm up beside the head, hand waving.
  wave: {
    low: arm([0.75, -0.35, 0.3], 100, { twist: -80 }),
    high: arm([0.85, -0.1, 0.3], 95, { twist: -85 }),
    motion: (p, ms, a) => ({ ...p, elbow: p.elbow + (10 + 10 * a) * Math.sin((ms / 380) * 2 * Math.PI) }),
  },
  // Deictic toward the board, behind and to the side: arm nearly straight.
  point_board: {
    low: arm([0.7, -0.4, -0.3], 20),
    high: arm([1, 0.15, -0.35], 12),
  },
  // Deictic toward the student: open hand forward, palm up.
  point_student: {
    low: arm([0.18, -0.9, 0.35], 45, { roll: 40 }),
    high: arm([0.25, -0.25, 1], 20, { roll: 40 }),
  },
};

const GREETING = /salu|coucou|bonjour|au revoir|wave|hello/i;
const BOARD = /tableau|board|écrit|schéma|figure/i;

/** Which clip a gesture from the answer plays. */
export function clipFor(gesture: Gesture, segment: Pick<TutorSegment, "gaze" | "board_action">): ClipName {
  switch (gesture.type) {
    case "rhythmic":
      return "beat";
    case "metaphoric":
      return "offer";
    case "iconic":
      return GREETING.test(gesture.description) ? "wave" : "shape";
    case "deictic":
      return segment.gaze === "board" || segment.board_action || BOARD.test(gesture.description) ? "point_board" : "point_student";
  }
}

/**
 * Which arms move. "dominant" follows the profile. Pointing at the board uses
 * the arm on the board's side, and a wave a single arm.
 */
export function handsFor(
  gesture: Gesture,
  clip: ClipName,
  manner: MannerProfile,
  boardSide: 1 | -1,
): { left: boolean; right: boolean } {
  if (clip === "point_board") return { left: boardSide === 1, right: boardSide === -1 };
  let hand: "left" | "right" | "both" = gesture.hand === "dominant" ? manner.body.dominantHand : gesture.hand;
  if (clip === "wave" && hand === "both") hand = manner.body.dominantHand === "left" ? "left" : "right";
  return { left: hand !== "right", right: hand !== "left" };
}

/** Arm pose of a clip `ms` after its stroke. */
export function clipArm(clip: ClipName, amplitude: number, ms: number, beats: number[]): ArmPose {
  const def = CLIP_DEFS[clip];
  const key = blendArm(def.low, def.high, clamp(amplitude));
  return def.motion ? def.motion(key, ms, clamp(amplitude), beats) : key;
}

/** Preparation before the stroke and retraction after, in ms. */
export function gestureTiming(amplitude: number): { prepareMs: number; retractMs: number; holdMs: number } {
  return { prepareMs: 260 + 160 * amplitude, retractMs: 450, holdMs: 1300 + 900 * amplitude };
}

/** 0 → 1 → 0 weight of a gesture: rises before the stroke, holds, retracts. */
export function gestureWeight(t: number, stroke: number, end: number, prepareMs: number, retractMs: number): number {
  if (t < stroke - prepareMs || t > end + retractMs) return 0;
  const rise = smoothstep((t - (stroke - prepareMs)) / prepareMs);
  const fall = 1 - smoothstep((t - end) / retractMs);
  return Math.min(rise, fall);
}
