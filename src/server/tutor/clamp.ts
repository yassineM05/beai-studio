import type { MannerProfile } from "../../lib/ai/manner-profile.ts";
import { GESTURE_TYPES, type Emotion, type TutorSegment } from "../../lib/ai/tutor-response.ts";

// Post-processing of the model's answer: whatever the model proposes, the
// avatar stays within its teacher's MannerProfile ("a calm teacher doesn't
// make big gestures"). Every change is recorded, sent to the admin preview
// and stored with the answer.

export type Correction = {
  segment: number;
  field: string;
  from: unknown;
  to: unknown;
  rule: string;
};

/** What the previous segments of the same answer used. */
export type ClampState = { elapsedMs: number; gestures: number; catchphrases: number };

export function newClampState(): ClampState {
  return { elapsedMs: 0, gestures: 0, catchphrases: 0 };
}

const round = (x: number, digits = 2) => Math.round(x * 10 ** digits) / 10 ** digits;
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[«»"“”.!?…,;:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Folded words of a text, elided forms included: "l'hypoténuse" also gives "hypotenuse". */
function wordSet(text: string): Set<string> {
  const set = new Set<string>();
  for (const w of words(text)) {
    set.add(fold(w));
    for (const part of w.split(/['’-]/)) if (part) set.add(fold(part));
  }
  return set;
}

/** Speaking-rate band allowed around the teacher's usual rate, by intonation. */
export function rateBand(m: MannerProfile): [number, number] {
  const band = { flat: [0.9, 1.1], moderate: [0.85, 1.2], expressive: [0.75, 1.35] }[
    m.audio.intonation
  ] as [number, number];
  // Never below 80 or above 220 words per minute.
  return [
    Math.max(band[0], 80 / m.audio.speechRateWpm),
    Math.min(band[1], 220 / m.audio.speechRateWpm),
  ];
}

export function volumeBand(m: MannerProfile): [number, number] {
  return [0.6, round(1 + m.audio.energy * 0.05)];
}

export function pitchLimit(m: MannerProfile): number {
  return Math.min(12, m.audio.pitch.rangeSemitones / 2);
}

/** Estimated spoken duration of a segment, pause included. */
export function segmentDurationMs(segment: TutorSegment, m: MannerProfile): number {
  const wpm = m.audio.speechRateWpm * segment.prosody.rate;
  return (words(segment.text).length / wpm) * 60_000 + segment.pause_after_ms;
}

function dominantFamily(m: MannerProfile): (typeof GESTURE_TYPES)[number] {
  return [...GESTURE_TYPES].sort((a, b) => m.body.gestureTypes[b] - m.body.gestureTypes[a])[0];
}

function lowered(e: Emotion, m: MannerProfile): Emotion {
  if (e === "enthusiastic" && (m.emotion.enthusiasm <= 3 || m.emotion.energy <= 3))
    return "encouraging";
  if (e === "amused" && m.verbal.humor <= 2) return "neutral";
  if (e === "joyful" && m.emotion.warmth <= 2) return "neutral";
  if (e === "surprised" && m.emotion.energy <= 2) return "curious";
  return e;
}

/** The answer's overall emotion, with the same limits as segments. */
export function clampEmotion(e: Emotion, m: MannerProfile): Emotion {
  return lowered(e, m);
}

function removePhrase(text: string, phrase: string): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const out = text
    .replace(new RegExp(`\\s*[«"]?\\s*${escaped}\\s*[»"]?`, "i"), "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out.length > 0 ? out : text;
}

export function clampSegment(
  input: TutorSegment,
  index: number,
  m: MannerProfile,
  state: ClampState,
  options: { teacherKind?: "REAL" | "HISTORICAL" } = {},
): { segment: TutorSegment; corrections: Correction[] } {
  const s: TutorSegment = structuredClone(input);
  const corrections: Correction[] = [];
  const fix = (field: string, from: unknown, to: unknown, rule: string) => {
    corrections.push({ segment: index, field, from, to, rule });
  };

  // ── Voice ──
  const [rMin, rMax] = rateBand(m);
  const rate = round(clamp(s.prosody.rate, rMin, rMax));
  if (rate !== s.prosody.rate) {
    fix(
      "prosody.rate",
      s.prosody.rate,
      rate,
      `débit limité à ${round(rMin)}–${round(rMax)} × le débit habituel (intonation ${m.audio.intonation})`,
    );
    s.prosody.rate = rate;
  }
  const pMax = pitchLimit(m);
  const pitch = round(clamp(s.prosody.pitch, -pMax, pMax), 1);
  if (pitch !== s.prosody.pitch) {
    fix(
      "prosody.pitch",
      s.prosody.pitch,
      pitch,
      `écart de hauteur limité à ±${round(pMax, 1)} demi-tons`,
    );
    s.prosody.pitch = pitch;
  }
  const [vMin, vMax] = volumeBand(m);
  const volume = round(clamp(s.prosody.volume, vMin, vMax));
  if (volume !== s.prosody.volume) {
    fix(
      "prosody.volume",
      s.prosody.volume,
      volume,
      `volume limité à ${vMin}–${vMax} (énergie de la voix ${m.audio.energy}/10)`,
    );
    s.prosody.volume = volume;
  }
  const textWords = wordSet(s.text);
  const emphasis = s.prosody.emphasis_words.filter((w) => textWords.has(fold(w)));
  if (emphasis.length !== s.prosody.emphasis_words.length) {
    fix(
      "prosody.emphasis_words",
      s.prosody.emphasis_words,
      emphasis,
      "mot à souligner absent du texte",
    );
    s.prosody.emphasis_words = emphasis;
  }
  const maxPause = Math.max(1200, m.audio.pauses.meanDurationMs * 3);
  if (s.pause_after_ms > maxPause) {
    fix("pause_after_ms", s.pause_after_ms, maxPause, `pause limitée à ${maxPause} ms`);
    s.pause_after_ms = maxPause;
  }

  // ── Face, gaze, head ──
  const blink = round(clamp(s.face.blink_rate_modifier, 0.5, 1.5));
  if (blink !== s.face.blink_rate_modifier) {
    fix(
      "face.blink_rate_modifier",
      s.face.blink_rate_modifier,
      blink,
      "clignements gardés entre 0,5 et 1,5 × le rythme du professeur",
    );
    s.face.blink_rate_modifier = blink;
  }
  if (
    (s.face.eyebrows === "raised" || s.face.eyebrows === "one_raised") &&
    m.face.eyebrowRaisesPerMinute < 1
  ) {
    fix("face.eyebrows", s.face.eyebrows, "neutral", "le professeur ne hausse pas les sourcils");
    s.face.eyebrows = "neutral";
  }
  if (
    s.face.expression === "broad_smile" &&
    (m.face.smilesPerMinute < 1 || m.emotion.warmth <= 3)
  ) {
    fix("face.expression", "broad_smile", "smile", "grand sourire inhabituel pour ce professeur");
    s.face.expression = "smile";
  }
  if (s.face.expression === "playful" && m.verbal.humor <= 2) {
    fix("face.expression", "playful", "neutral", "professeur peu enclin à l'humour");
    s.face.expression = "neutral";
  }
  const emotion = lowered(s.emotion, m);
  if (emotion !== s.emotion) {
    fix("emotion", s.emotion, emotion, "émotion plus marquée que le tempérament du professeur");
    s.emotion = emotion;
  }
  const thinking = { up: "thinking_up", side: "thinking_side", down: "down" }[
    m.face.gaze.thinking
  ] as TutorSegment["gaze"];
  if ((s.gaze === "thinking_up" || s.gaze === "thinking_side") && s.gaze !== thinking) {
    fix("gaze", s.gaze, thinking, "regard de réflexion propre au professeur");
    s.gaze = thinking;
  }
  if (s.gaze === "board" && m.face.gaze.towardBoard < 0.05 && !s.board_action) {
    fix("gaze", "board", "student", "le professeur regarde peu le tableau");
    s.gaze = "student";
  }
  if (s.head === "nod" && m.face.head.nodsPerMinute < 1) {
    fix("head", "nod", "still", "le professeur ne hoche pas la tête");
    s.head = "still";
  }
  if ((s.head === "tilt_left" || s.head === "tilt_right") && m.face.head.tiltsPerMinute < 1) {
    fix("head", s.head, "still", "le professeur n'incline pas la tête");
    s.head = "still";
  }

  // ── Gesture ──
  const durationMs = segmentDurationMs(s, m);
  if (s.gesture) {
    const g = s.gesture;
    if (m.body.gesturesPerMinute <= 0) {
      fix("gesture", g.type, null, "le professeur ne fait pas de gestes en parlant");
      s.gesture = null;
    } else {
      // One gesture is always allowed at the start; then the profile's rate.
      const budget =
        Math.floor((m.body.gesturesPerMinute * (state.elapsedMs + durationMs)) / 60_000) + 1;
      if (state.gestures + 1 > budget) {
        fix(
          "gesture",
          g.type,
          null,
          `trop de gestes pour ce professeur (${m.body.gesturesPerMinute} par minute)`,
        );
        s.gesture = null;
      } else {
        if (m.body.gestureTypes[g.type] < 0.05) {
          const family = dominantFamily(m);
          fix("gesture.type", g.type, family, "famille de gestes absente du profil");
          g.type = family;
        }
        const amplitude = round(clamp(g.amplitude, m.body.amplitude.min, m.body.amplitude.max));
        if (amplitude !== g.amplitude) {
          fix(
            "gesture.amplitude",
            g.amplitude,
            amplitude,
            `amplitude limitée à ${m.body.amplitude.min}–${m.body.amplitude.max}`,
          );
          g.amplitude = amplitude;
        }
        if (!textWords.has(fold(g.start_word))) {
          const first = words(s.text)[0] ?? g.start_word;
          fix("gesture.start_word", g.start_word, first, "mot de départ absent du texte");
          g.start_word = first;
        }
      }
    }
  }

  // ── Catchphrase ──
  if (s.catchphrase_used) {
    const used = s.catchphrase_used;
    const own = m.verbal.catchphrases.find((c) => fold(c) === fold(used));
    if (!own) {
      fix("catchphrase_used", used, null, "expression qui n'appartient pas au professeur");
      s.text = removePhrase(s.text, used);
      s.catchphrase_used = null;
    } else if (state.catchphrases >= 1) {
      fix("catchphrase_used", used, null, "une seule expression favorite par réponse");
      s.text = removePhrase(s.text, used);
      s.catchphrase_used = null;
    } else {
      s.catchphrase_used = own;
    }
  }

  // ── Modern note ── only a historical figure's knowledge can be outdated.
  if (options.teacherKind === "REAL" && s.modern_note) {
    fix("modern_note", s.modern_note, null, "note moderne réservée aux figures historiques");
    s.modern_note = null;
  }

  state.elapsedMs += segmentDurationMs(s, m);
  if (s.gesture) state.gestures += 1;
  if (s.catchphrase_used) state.catchphrases += 1;
  return { segment: s, corrections };
}
