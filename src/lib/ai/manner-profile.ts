import { z } from "zod";

// MannerProfile: how a teacher speaks, looks and moves while explaining.
// Produced by a MannerExtractor (video + voice of a real teacher), generated
// from a biography (historical figure) or written by an admin. It is the only
// thing kept from the teaching video: the raw video is deleted after extraction.
//
// Versioned: bump MANNER_SCHEMA_VERSION on any breaking change and migrate the
// stored profiles. Field bounds below double as clamping ranges (P3) and as the
// editor's limits; read them with `.minValue` / `.maxValue`.

export const MANNER_SCHEMA_VERSION = "1.0";

const score = z.number().int().min(0).max(10);
const ratio = z.number().min(0).max(1);
const frequency = (max: number) => z.number().min(0).max(max);
const phrase = z.string().trim().min(1).max(80);

export const INTONATIONS = ["flat", "moderate", "expressive"] as const;
export const EMPHASIS_STYLES = ["volume", "pitch", "slowdown", "pause", "repetition"] as const;
export const NEUTRAL_EXPRESSIONS = ["neutral", "slight_smile", "serious", "attentive"] as const;
export const THINKING_GAZE = ["up", "side", "down"] as const;
export const HANDS = ["left", "right", "both"] as const;
export const RESTING_HANDS = [
  "by_sides",
  "clasped_front",
  "on_desk",
  "holding_marker",
  "in_pockets",
] as const;
export const POSTURES = ["upright", "relaxed", "leaning_forward"] as const;
export const MOVEMENTS = ["stationary", "paces", "moves_to_board"] as const;
export const EXPLANATION_STRUCTURES = [
  "example_first",
  "rule_first",
  "question_led",
  "step_by_step",
] as const;
export const HABIT_FREQUENCIES = ["rare", "sometimes", "often"] as const;
export const ADDRESS_FORMS = ["tu", "vous"] as const;

export const mannerProfileSchema = z.object({
  schemaVersion: z.literal(MANNER_SCHEMA_VERSION),

  audio: z.object({
    /** Words per minute while explaining. */
    speechRateWpm: z.number().min(80).max(220),
    pauses: z.object({
      perMinute: frequency(40),
      meanDurationMs: z.number().min(100).max(3000),
    }),
    fillerWords: z.object({
      words: z.array(phrase).max(10),
      perMinute: frequency(20),
    }),
    pitch: z.object({
      meanHz: z.number().min(60).max(400),
      /** Typical pitch excursion, in semitones. */
      rangeSemitones: z.number().min(0).max(24),
    }),
    intonation: z.enum(INTONATIONS),
    energy: score,
    emphasisStyles: z.array(z.enum(EMPHASIS_STYLES)).max(EMPHASIS_STYLES.length),
  }),

  face: z.object({
    blink: z.object({
      perMinute: z.number().min(2).max(40),
      meanDurationMs: z.number().min(80).max(400),
    }),
    eyebrowRaisesPerMinute: frequency(30),
    smilesPerMinute: frequency(20),
    gaze: z.object({
      /** Share of speaking time looking at the student / at the board (sum ≤ 1). */
      towardStudent: ratio,
      towardBoard: ratio,
      thinking: z.enum(THINKING_GAZE),
    }),
    head: z.object({
      nodsPerMinute: frequency(30),
      tiltsPerMinute: frequency(20),
    }),
    neutralExpression: z.enum(NEUTRAL_EXPRESSIONS),
  }),

  body: z.object({
    dominantHand: z.enum(HANDS),
    gesturesPerMinute: frequency(40),
    /** Gesture amplitude range (0 = still, 1 = arms fully extended). */
    amplitude: z.object({ min: ratio, max: ratio }),
    /** Share of each gesture family (McNeill), sum ≈ 1. */
    gestureTypes: z.object({ rhythmic: ratio, deictic: ratio, iconic: ratio, metaphoric: ratio }),
    restingHands: z.enum(RESTING_HANDS),
    selfTouchPerMinute: frequency(10),
    posture: z.enum(POSTURES),
    movement: z.enum(MOVEMENTS),
    /** Idle body sway (0 = none, 1 = pronounced). */
    sway: ratio,
  }),

  verbal: z.object({
    catchphrases: z.array(phrase).max(12),
    explanationStructure: z.enum(EXPLANATION_STRUCTURES),
    comprehensionChecks: z.enum(HABIT_FREQUENCIES),
    analogies: z.enum(HABIT_FREQUENCIES),
    rhetoricalQuestions: z.enum(HABIT_FREQUENCIES),
    humor: score,
    address: z.enum(ADDRESS_FORMS),
    encouragements: z.array(phrase).max(12),
  }),

  /** Baseline emotional profile, 0–10. */
  emotion: z.object({
    energy: score,
    enthusiasm: score,
    patience: score,
    strictness: score,
    warmth: score,
  }),
});

export type MannerProfile = z.infer<typeof mannerProfileSchema>;

/**
 * Realistic default for a calm, clear secondary-school teacher. Starting point
 * of the editor and of the mock extractor.
 */
export const DEFAULT_MANNER_PROFILE: MannerProfile = {
  schemaVersion: MANNER_SCHEMA_VERSION,
  audio: {
    speechRateWpm: 145,
    pauses: { perMinute: 12, meanDurationMs: 650 },
    fillerWords: { words: ["donc", "alors", "bon"], perMinute: 3 },
    pitch: { meanHz: 160, rangeSemitones: 7 },
    intonation: "moderate",
    energy: 6,
    emphasisStyles: ["slowdown", "pause"],
  },
  face: {
    blink: { perMinute: 17, meanDurationMs: 160 },
    eyebrowRaisesPerMinute: 6,
    smilesPerMinute: 3,
    gaze: { towardStudent: 0.65, towardBoard: 0.25, thinking: "up" },
    head: { nodsPerMinute: 8, tiltsPerMinute: 3 },
    neutralExpression: "attentive",
  },
  body: {
    dominantHand: "right",
    gesturesPerMinute: 12,
    amplitude: { min: 0.2, max: 0.6 },
    gestureTypes: { rhythmic: 0.35, deictic: 0.3, iconic: 0.2, metaphoric: 0.15 },
    restingHands: "clasped_front",
    selfTouchPerMinute: 1,
    posture: "upright",
    movement: "moves_to_board",
    sway: 0.3,
  },
  verbal: {
    catchphrases: ["Vous me suivez ?", "Prenons un exemple concret."],
    explanationStructure: "example_first",
    comprehensionChecks: "often",
    analogies: "sometimes",
    rhetoricalQuestions: "sometimes",
    humor: 3,
    address: "vous",
    encouragements: ["Très bonne question.", "Vous y êtes presque."],
  },
  emotion: { energy: 6, enthusiasm: 6, patience: 8, strictness: 4, warmth: 7 },
};

/**
 * Cross-field rules the per-field bounds can't express. Checked when an admin
 * saves a profile; adapters' drafts may break them and are fixed in review.
 */
export function mannerProfileIssues(p: MannerProfile): { path: string[]; message: string }[] {
  const issues: { path: string[]; message: string }[] = [];
  if (p.body.amplitude.min > p.body.amplitude.max) {
    issues.push({
      path: ["body", "amplitude", "min"],
      message: "L'amplitude minimale dépasse l'amplitude maximale.",
    });
  }
  if (p.face.gaze.towardStudent + p.face.gaze.towardBoard > 1.0001) {
    issues.push({
      path: ["face", "gaze", "towardBoard"],
      message: "Regard vers l'élève + vers le tableau ne peut pas dépasser 100 %.",
    });
  }
  const t = p.body.gestureTypes;
  const sum = t.rhythmic + t.deictic + t.iconic + t.metaphoric;
  if (p.body.gesturesPerMinute > 0 && Math.abs(sum - 1) > 0.05) {
    issues.push({
      path: ["body", "gestureTypes", "rhythmic"],
      message: `Les familles de gestes doivent totaliser 100 % (actuellement ${Math.round(sum * 100)} %).`,
    });
  }
  return issues;
}

/** mannerProfileSchema plus the cross-field rules: what an admin may save. */
export const validMannerProfileSchema = mannerProfileSchema.superRefine((profile, ctx) => {
  for (const issue of mannerProfileIssues(profile)) {
    ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
});
