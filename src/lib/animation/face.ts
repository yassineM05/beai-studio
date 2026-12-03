import type { MannerProfile } from "../ai/manner-profile.ts";
import type { TutorSegment } from "../ai/tutor-response.ts";
import type { Angles } from "./pose.ts";

// Face layers as ARKit blendshape weights (0–1): expressions, eyebrows,
// emotions and gaze. Visemes and blinks are timed by the director.

export type Morphs = Record<string, number>;
type Expression = TutorSegment["face"]["expression"];
type Eyebrows = TutorSegment["face"]["eyebrows"];
type Emotion = TutorSegment["emotion"];
export type GazeTarget = TutorSegment["gaze"];

const both = (base: string, w: number): Morphs => ({ [`${base}Left`]: w, [`${base}Right`]: w });

export const EXPRESSIONS: Record<Expression, Morphs> = {
  neutral: {},
  smile: { ...both("mouthSmile", 0.45), ...both("cheekSquint", 0.18) },
  broad_smile: {
    ...both("mouthSmile", 0.8),
    ...both("cheekSquint", 0.45),
    ...both("eyeSquint", 0.25),
    ...both("mouthDimple", 0.2),
    jawOpen: 0.06,
  },
  thinking: { ...both("mouthPress", 0.25), mouthLeft: 0.15, ...both("eyeSquint", 0.12), browDownLeft: 0.12 },
  surprised: { ...both("eyeWide", 0.5), browInnerUp: 0.5, ...both("browOuterUp", 0.4), jawOpen: 0.14 },
  concerned: { browInnerUp: 0.5, ...both("mouthFrown", 0.25), ...both("mouthPress", 0.1) },
  serious: { ...both("browDown", 0.2), ...both("mouthPress", 0.2) },
  // Lopsided grin, one brow up.
  playful: { mouthSmileLeft: 0.55, mouthSmileRight: 0.28, browOuterUpLeft: 0.3, eyeSquintRight: 0.2, ...both("cheekSquint", 0.15) },
};

export const EYEBROWS: Record<Eyebrows, Morphs> = {
  neutral: {},
  raised: { browInnerUp: 0.45, ...both("browOuterUp", 0.45) },
  furrowed: { ...both("browDown", 0.5) },
  inner_up: { browInnerUp: 0.6 },
  one_raised: { browOuterUpLeft: 0.6, browDownRight: 0.15 },
};

/** The face at rest, from the manner profile. */
export const NEUTRAL_FACE: Record<MannerProfile["face"]["neutralExpression"], Morphs> = {
  neutral: {},
  slight_smile: { ...both("mouthSmile", 0.16), ...both("cheekSquint", 0.05) },
  serious: { ...both("browDown", 0.1), ...both("mouthPress", 0.12) },
  attentive: { ...both("eyeWide", 0.1), browInnerUp: 0.12 },
};

/** Small additions on top of the expression, by emotion. */
export const EMOTION_TOUCH: Record<Emotion, Morphs> = {
  neutral: {},
  joyful: both("mouthSmile", 0.1),
  enthusiastic: { ...both("mouthSmile", 0.08), ...both("eyeWide", 0.1), browInnerUp: 0.08 },
  curious: { browInnerUp: 0.12, browOuterUpLeft: 0.1 },
  thoughtful: { ...both("eyeSquint", 0.08), ...both("mouthPress", 0.06) },
  encouraging: { ...both("mouthSmile", 0.12), browInnerUp: 0.06 },
  concerned: { browInnerUp: 0.12 },
  surprised: { ...both("eyeWide", 0.15), ...both("browOuterUp", 0.1) },
  serious: both("browDown", 0.08),
  amused: { ...both("mouthSmile", 0.15), ...both("cheekSquint", 0.1) },
};

/** How much an emotion livens gestures and idle motion. */
export const EMOTION_ENERGY: Record<Emotion, number> = {
  neutral: 1,
  joyful: 1.1,
  enthusiastic: 1.2,
  curious: 1.05,
  thoughtful: 0.85,
  encouraging: 1.05,
  concerned: 0.9,
  surprised: 1.1,
  serious: 0.9,
  amused: 1.05,
};

export type GazeShape = {
  head: Angles;
  /** Spine turn toward the target, degrees. */
  spineYaw: number;
  /** Eye direction: x + = toward the character's left, y + = up (−1…1). */
  eyes: { x: number; y: number };
};

/**
 * Where the avatar looks. `boardSide` is +1 when the board is on the
 * character's left (screen right), −1 otherwise; "thinking" looks away from it.
 */
export function gazeShape(target: GazeTarget, boardSide: 1 | -1): GazeShape {
  const away = -boardSide;
  switch (target) {
    case "student":
      return { head: { pitch: 1, yaw: 0, roll: 0 }, spineYaw: 0, eyes: { x: 0, y: 0 } };
    case "board":
      return { head: { pitch: -3, yaw: 50 * boardSide, roll: 0 }, spineYaw: 20 * boardSide, eyes: { x: 0.5 * boardSide, y: 0.08 } };
    case "thinking_up":
      return { head: { pitch: -9, yaw: 8 * away, roll: 3 * away }, spineYaw: 0, eyes: { x: 0.3 * away, y: 0.7 } };
    case "thinking_side":
      return { head: { pitch: 2, yaw: 15 * away, roll: 0 }, spineYaw: 2 * away, eyes: { x: 0.65 * away, y: 0.05 } };
    case "down":
      return { head: { pitch: 13, yaw: 0, roll: 0 }, spineYaw: 0, eyes: { x: 0, y: -0.55 } };
  }
}

export const THINKING_GAZE: Record<MannerProfile["face"]["gaze"]["thinking"], GazeTarget> = {
  up: "thinking_up",
  side: "thinking_side",
  down: "down",
};

/** Eye direction → ARKit eyeLook* weights (both eyes look the same way). */
export function eyeMorphs(x: number, y: number, out: Morphs): void {
  if (x > 0) {
    out.eyeLookOutLeft = (out.eyeLookOutLeft ?? 0) + x;
    out.eyeLookInRight = (out.eyeLookInRight ?? 0) + x;
  } else if (x < 0) {
    out.eyeLookInLeft = (out.eyeLookInLeft ?? 0) - x;
    out.eyeLookOutRight = (out.eyeLookOutRight ?? 0) - x;
  }
  if (y > 0) {
    out.eyeLookUpLeft = (out.eyeLookUpLeft ?? 0) + y;
    out.eyeLookUpRight = (out.eyeLookUpRight ?? 0) + y;
  } else if (y < 0) {
    out.eyeLookDownLeft = (out.eyeLookDownLeft ?? 0) - y;
    out.eyeLookDownRight = (out.eyeLookDownRight ?? 0) - y;
    // Lids follow a downward look.
    out.eyeBlinkLeft = (out.eyeBlinkLeft ?? 0) - y * 0.25;
    out.eyeBlinkRight = (out.eyeBlinkRight ?? 0) - y * 0.25;
  }
}

/** target += source × k */
export function addMorphs(target: Morphs, source: Morphs, k = 1): void {
  for (const key in source) target[key] = (target[key] ?? 0) + source[key] * k;
}
