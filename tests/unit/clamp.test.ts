import { describe, expect, it } from "vitest";
import { DEFAULT_MANNER_PROFILE, type MannerProfile } from "../../src/lib/ai/manner-profile.ts";
import {
  tutorSegmentSchema,
  type TutorSegment,
  type TutorSegmentInput,
} from "../../src/lib/ai/tutor-response.ts";
import {
  clampEmotion,
  clampSegment,
  newClampState,
  rateBand,
  volumeBand,
} from "../../src/server/tutor/clamp.ts";

// The MannerProfile clamp: whatever the model proposes, the avatar stays within
// its teacher's ranges, and every change is recorded.

function profile(patch: (m: MannerProfile) => void = () => {}): MannerProfile {
  const m = structuredClone(DEFAULT_MANNER_PROFILE);
  patch(m);
  return m;
}

function segment(overrides: Partial<TutorSegmentInput> = {}): TutorSegment {
  return tutorSegmentSchema.parse({
    text: "Prenons un triangle rectangle : le plus grand côté est l'hypoténuse.",
    prosody: {},
    emotion: "neutral",
    face: { expression: "neutral", eyebrows: "neutral" },
    gaze: "student",
    head: "still",
    ...overrides,
  });
}

const fields = (r: { corrections: { field: string }[] }) => r.corrections.map((c) => c.field);

describe("plafonnement par le profil de manières", () => {
  it("laisse intact un segment conforme", () => {
    const s = segment({
      prosody: { rate: 1, pitch: 1, volume: 1, emphasis_words: ["hypoténuse"] },
      gesture: {
        type: "deictic",
        description: "montre le tableau",
        hand: "right",
        amplitude: 0.4,
        start_word: "triangle",
      },
      catchphrase_used: null,
    });
    const r = clampSegment(s, 0, profile(), newClampState());
    expect(r.corrections).toEqual([]);
    expect(r.segment).toEqual(s);
  });

  it("ramène le débit, la hauteur et le volume dans les plages du professeur", () => {
    const r = clampSegment(
      segment({ prosody: { rate: 1.8, pitch: 9, volume: 1.9, emphasis_words: [] } }),
      0,
      profile(),
      newClampState(),
    );
    // Default profile: moderate intonation (0.85–1.2), ±3.5 semitones, energy 6 → volume ≤ 1.3.
    expect(r.segment.prosody).toMatchObject({ rate: 1.2, pitch: 3.5, volume: 1.3 });
    expect(fields(r)).toEqual(["prosody.rate", "prosody.pitch", "prosody.volume"]);
    expect(r.corrections[0]).toMatchObject({ segment: 0, from: 1.8, to: 1.2 });
  });

  it("adapte la plage de débit à l'intonation et aux bornes 80–220 mots/min", () => {
    expect(rateBand(profile((m) => (m.audio.intonation = "flat")))).toEqual([0.9, 1.1]);
    // 200 words/min × 1.35 would exceed 220.
    const [, max] = rateBand(
      profile((m) => ((m.audio.intonation = "expressive"), (m.audio.speechRateWpm = 200))),
    );
    expect(max).toBeCloseTo(1.1);
    expect(volumeBand(profile((m) => (m.audio.energy = 2)))).toEqual([0.6, 1.1]);
  });

  it("retire les mots soulignés absents du texte, élisions comprises", () => {
    const r = clampSegment(
      segment({
        prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: ["hypoténuse", "cathète"] },
      }),
      0,
      profile(),
      newClampState(),
    );
    expect(r.segment.prosody.emphasis_words).toEqual(["hypoténuse"]);
    expect(r.corrections).toEqual([
      expect.objectContaining({
        field: "prosody.emphasis_words",
        rule: "mot à souligner absent du texte",
      }),
    ]);
  });

  it("supprime tout geste quand le professeur ne bouge pas les mains", () => {
    const calm = profile((m) => (m.body.gesturesPerMinute = 0));
    const r = clampSegment(
      segment({
        gesture: {
          type: "iconic",
          description: "grand cercle",
          hand: "both",
          amplitude: 0.9,
          start_word: "triangle",
        },
      }),
      0,
      calm,
      newClampState(),
    );
    expect(r.segment.gesture).toBeNull();
    expect(r.corrections[0]).toMatchObject({ field: "gesture", from: "iconic", to: null });
  });

  it("borne l'amplitude, la famille et le mot de départ du geste", () => {
    const m = profile(
      (p) => (p.body.gestureTypes = { rhythmic: 0.7, deictic: 0.3, iconic: 0, metaphoric: 0 }),
    );
    const r = clampSegment(
      segment({
        gesture: {
          type: "iconic",
          description: "dessine",
          hand: "right",
          amplitude: 0.95,
          start_word: "carré",
        },
      }),
      0,
      m,
      newClampState(),
    );
    expect(r.segment.gesture).toMatchObject({
      type: "rhythmic",
      amplitude: 0.6,
      start_word: "Prenons",
    });
    expect(fields(r)).toEqual(["gesture.type", "gesture.amplitude", "gesture.start_word"]);
  });

  it("respecte le nombre de gestes par minute sur toute la réponse", () => {
    const m = profile((p) => (p.body.gesturesPerMinute = 2));
    const state = newClampState();
    const g = {
      type: "deictic" as const,
      description: "montre",
      hand: "right" as const,
      amplitude: 0.4,
      start_word: "triangle",
    };
    const first = clampSegment(segment({ gesture: g }), 0, m, state);
    const second = clampSegment(segment({ gesture: g }), 1, m, state);
    expect(first.segment.gesture).not.toBeNull();
    expect(second.segment.gesture).toBeNull();
    expect(second.corrections[0].rule).toMatch(/2 par minute/);
  });

  it("n'accepte qu'une expression favorite du professeur, une seule fois", () => {
    const state = newClampState();
    const own = clampSegment(
      segment({ text: "Vous me suivez ? On continue.", catchphrase_used: "vous me suivez" }),
      0,
      profile(),
      state,
    );
    expect(own.segment.catchphrase_used).toBe("Vous me suivez ?");
    expect(own.corrections).toEqual([]);

    const again = clampSegment(
      segment({
        text: "On avance. Prenons un exemple concret.",
        catchphrase_used: "Prenons un exemple concret.",
      }),
      1,
      profile(),
      state,
    );
    expect(again.segment.catchphrase_used).toBeNull();
    expect(again.segment.text).toBe("On avance.");
    expect(again.corrections[0].rule).toBe("une seule expression favorite par réponse");

    const foreign = clampSegment(
      segment({ text: "« Eurêka ! » Le carré de l'hypoténuse.", catchphrase_used: "Eurêka !" }),
      0,
      profile(),
      newClampState(),
    );
    expect(foreign.segment.catchphrase_used).toBeNull();
    expect(foreign.segment.text).toBe("Le carré de l'hypoténuse.");
    expect(foreign.corrections[0].rule).toBe("expression qui n'appartient pas au professeur");
  });

  it("tempère les émotions, le visage et la tête selon le tempérament", () => {
    const reserved = profile((m) => {
      m.emotion.enthusiasm = 2;
      m.emotion.warmth = 2;
      m.verbal.humor = 1;
      m.face.eyebrowRaisesPerMinute = 0;
      m.face.head.nodsPerMinute = 0;
      m.face.gaze.thinking = "down";
    });
    const r = clampSegment(
      segment({
        emotion: "enthusiastic",
        face: { expression: "broad_smile", eyebrows: "raised", blink_rate_modifier: 2.5 },
        gaze: "thinking_up",
        head: "nod",
      }),
      0,
      reserved,
      newClampState(),
    );
    expect(r.segment).toMatchObject({
      emotion: "encouraging",
      face: { expression: "smile", eyebrows: "neutral", blink_rate_modifier: 1.5 },
      gaze: "down",
      head: "still",
    });
    expect(clampEmotion("amused", reserved)).toBe("neutral");
    expect(clampEmotion("curious", reserved)).toBe("curious");
  });

  it("retire la note moderne d'un professeur réel, la garde pour une figure historique", () => {
    const s = segment({ modern_note: "Aujourd'hui, on sait que…" });
    const real = clampSegment(s, 2, profile(), newClampState(), { teacherKind: "REAL" });
    expect(real.segment.modern_note).toBeNull();
    expect(real.corrections).toEqual([
      expect.objectContaining({ segment: 2, field: "modern_note", rule: "note moderne réservée aux figures historiques" }),
    ]);
    const historical = clampSegment(s, 2, profile(), newClampState(), { teacherKind: "HISTORICAL" });
    expect(historical.segment.modern_note).toBe("Aujourd'hui, on sait que…");
    expect(historical.corrections).toEqual([]);
  });

  it("limite les pauses trop longues", () => {
    const r = clampSegment(segment({ pause_after_ms: 4800 }), 0, profile(), newClampState());
    expect(r.segment.pause_after_ms).toBe(1950); // 3 × 650 ms
  });
});
