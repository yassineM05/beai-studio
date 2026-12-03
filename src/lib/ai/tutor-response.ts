import { z } from "zod";

// The answer TutorLLM must produce: never free text, always this structure,
// streamed segment by segment so speech and animation can start on the first
// one. Keys are snake_case because the object is written by the LLM itself.
// The JSON Schema given to providers with structured output is generated from
// these Zod schemas (tutorResponseJsonSchema).

export const TUTOR_RESPONSE_SCHEMA_VERSION = "1.0";

export const EMOTIONS = [
  "neutral",
  "joyful",
  "enthusiastic",
  "curious",
  "thoughtful",
  "encouraging",
  "concerned",
  "surprised",
  "serious",
  "amused",
] as const;
export const FACE_EXPRESSIONS = [
  "neutral",
  "smile",
  "broad_smile",
  "thinking",
  "surprised",
  "concerned",
  "serious",
  "playful",
] as const;
export const EYEBROWS = ["neutral", "raised", "furrowed", "inner_up", "one_raised"] as const;
export const GAZE_TARGETS = ["student", "board", "thinking_up", "thinking_side", "down"] as const;
export const HEAD_MOVES = [
  "still",
  "nod",
  "shake",
  "tilt_left",
  "tilt_right",
  "lean_forward",
] as const;
/** McNeill's gesture families. */
export const GESTURE_TYPES = ["rhythmic", "deictic", "iconic", "metaphoric"] as const;
export const GESTURE_HANDS = ["left", "right", "both", "dominant"] as const;
export const BOARD_ACTIONS = ["write", "draw", "highlight", "point", "clear"] as const;
export const BOARD_FORMATS = ["text", "latex", "shape"] as const;

export type Emotion = (typeof EMOTIONS)[number];

export const prosodySchema = z.object({
  /** Speaking rate multiplier, 1 = the teacher's usual rate. */
  rate: z.number().min(0.5).max(2).default(1),
  /** Pitch shift in semitones from the teacher's mean pitch. */
  pitch: z.number().min(-12).max(12).default(0),
  /** Loudness multiplier, 1 = usual. */
  volume: z.number().min(0.2).max(2).default(1),
  /** Words of `text` to stress. */
  emphasis_words: z.array(z.string().min(1)).max(10).default([]),
});
export type Prosody = z.infer<typeof prosodySchema>;

export const gestureSchema = z.object({
  type: z.enum(GESTURE_TYPES),
  description: z.string().max(200),
  hand: z.enum(GESTURE_HANDS),
  /** 0 = barely visible, 1 = arms fully extended. Clamped to the MannerProfile range. */
  amplitude: z.number().min(0).max(1),
  /** Word of `text` on which the gesture stroke starts. */
  start_word: z.string().min(1),
});

export const boardActionSchema = z.object({
  type: z.enum(BOARD_ACTIONS),
  /** Text, LaTeX formula or shape description, depending on `format`. */
  content: z.string().max(500),
  format: z.enum(BOARD_FORMATS).default("text"),
});

export const citationSchema = z.object({
  /** KnowledgeDoc id of the course excerpt used. */
  doc_id: z.string().min(1),
  quote: z.string().max(500),
});

export const tutorSegmentSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  prosody: prosodySchema,
  pause_after_ms: z.number().int().min(0).max(5000).default(300),
  emotion: z.enum(EMOTIONS),
  face: z.object({
    expression: z.enum(FACE_EXPRESSIONS),
    eyebrows: z.enum(EYEBROWS),
    /** Multiplies the profile's blink rate (0 = no blink, 3 = three times more). */
    blink_rate_modifier: z.number().min(0).max(3).default(1),
  }),
  gaze: z.enum(GAZE_TARGETS),
  head: z.enum(HEAD_MOVES),
  gesture: gestureSchema.nullable().default(null),
  board_action: boardActionSchema.nullable().default(null),
  /** The catchphrase used in this segment, if any (frequency is capped in post-processing). */
  catchphrase_used: z.string().nullable().default(null),
  /** Historical figures: what we know today when the figure's knowledge is outdated. */
  modern_note: z.string().max(600).nullable().default(null),
  citations: z.array(citationSchema).max(5).default([]),
});
export type TutorSegment = z.infer<typeof tutorSegmentSchema>;
export type TutorSegmentInput = z.input<typeof tutorSegmentSchema>;

export const tutorResponseSchema = z.object({
  schema_version: z.literal(TUTOR_RESPONSE_SCHEMA_VERSION),
  segments: z.array(tutorSegmentSchema).min(1).max(24),
  /** A short question to the student to check understanding, or null. */
  check_understanding: z.string().max(300).nullable(),
  global_emotion: z.enum(EMOTIONS),
});
export type TutorResponse = z.infer<typeof tutorResponseSchema>;

/** JSON Schema of the full answer, for providers supporting structured output. */
export function tutorResponseJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(tutorResponseSchema, { io: "input" }) as Record<string, unknown>;
}

/** JSON Schema of one segment, for providers that stream one object per line. */
export function tutorSegmentJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(tutorSegmentSchema, { io: "input" }) as Record<string, unknown>;
}
