import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_MANNER_PROFILE, type MannerProfile } from "../../src/lib/ai/manner-profile.ts";
import { estimateTimings } from "../../src/lib/ai/text-timing.ts";
import { tutorSegmentSchema, type TutorSegment, type TutorSegmentInput } from "../../src/lib/ai/tutor-response.ts";
import type { VisemeCue } from "../../src/lib/ai/visemes.ts";
import {
  AnimationDirector,
  IDENTITY,
  applyBoardAction,
  emptyBoard,
  highlightLevel,
  latexToText,
  mul,
  rotate,
  shapeOf,
  writeProgress,
  type Frame,
  type Quat,
  type SpeechTimings,
} from "../../src/lib/animation/index.ts";
import { jointPositions } from "../animation-helpers.ts";

// P4: the animation engine, tested without React, three.js or any AI model.

const FPS = 60;
const STEP = 1000 / FPS;

function seg(text: string, extra: Partial<TutorSegmentInput> = {}): TutorSegment {
  return tutorSegmentSchema.parse({
    text,
    prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
    pause_after_ms: 300,
    emotion: "neutral",
    face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 1 },
    gaze: "student",
    head: "still",
    ...extra,
  });
}

function speech(text: string, rate = 1): SpeechTimings {
  const t = estimateTimings(text, { rate, leadMs: 60 });
  return { durationMs: t.durationMs + 120, words: t.words, visemes: t.visemes };
}

function profile(patch: (m: MannerProfile) => void): MannerProfile {
  const m = structuredClone(DEFAULT_MANNER_PROFILE);
  patch(m);
  return m;
}

function director(manner: MannerProfile = DEFAULT_MANNER_PROFILE, seed = 7) {
  return new AnimationDirector({ manner, seed, boardSide: 1 });
}

/** Runs the director at 60 fps from `from` to `to`, returning every frame. */
function run(d: AnimationDirector, from: number, to: number): Frame[] {
  const frames: Frame[] = [];
  for (let t = from; t <= to; t += STEP) frames.push(d.update(t));
  return frames;
}

const CHAIN = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"] as const;

/** Where the face points, in character space. */
function facing(f: Frame) {
  let q: Quat = IDENTITY;
  for (const b of CHAIN) q = mul(q, f.bones[b]);
  return rotate(q, [0, 0, 1]);
}

const hands = (f: Frame) => {
  const p = jointPositions(f.bones, f.hipsOffset);
  return { left: p.LeftHand, right: p.RightHand };
};
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Counts closed-eye events (eyeBlinkLeft rising above 0.8). */
function blinkCount(frames: Frame[]): number {
  let n = 0;
  let closed = false;
  for (const f of frames) {
    const v = f.morphs.eyeBlinkLeft ?? 0;
    if (!closed && v > 0.8) n++;
    closed = v > 0.8 ? true : v < 0.3 ? false : closed;
  }
  return n;
}

describe("moteur d'animation", () => {
  it("ne dépend ni de React, ni de three.js, ni d'un modèle d'IA", () => {
    const dir = path.join(process.cwd(), "src/lib/animation");
    for (const file of readdirSync(dir)) {
      const source = readFileSync(path.join(dir, file), "utf8");
      const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
      for (const spec of imports) {
        expect(spec, `${file} importe ${spec}`).toMatch(/^\.\/[\w-]+\.ts$|^\.\.\/ai\/(manner-profile|tutor-response|visemes|text-timing)\.ts$/);
      }
    }
  });
});

describe("visèmes", () => {
  const cues: VisemeCue[] = [
    { viseme: "sil", start: 0, end: 100 },
    { viseme: "aa", start: 100, end: 300 },
    { viseme: "PP", start: 300, end: 380 },
    { viseme: "O", start: 380, end: 600 },
    { viseme: "sil", start: 600, end: 700 },
  ];
  const timings: SpeechTimings = {
    durationMs: 700,
    words: [
      { word: "ah", start: 100, end: 300 },
      { word: "po", start: 300, end: 600 },
    ],
    visemes: cues,
  };

  it("suivent l'audio : la bonne bouche au bon moment, rien en dehors", () => {
    const d = director();
    const { start } = d.enqueue({ segment: seg("Ah po."), speech: timings, at: 1000 });
    expect(start).toBe(1000);
    expect(d.update(990).morphs.viseme_aa ?? 0).toBe(0);
    // The lips lead the sound by 30 ms.
    expect(d.update(1000 + 200 - 30).morphs.viseme_aa).toBeCloseTo(0.9, 1);
    expect(d.update(1000 + 340 - 30).morphs.viseme_PP).toBeGreaterThan(0.5);
    const mid = d.update(1000 + 490 - 30);
    expect(mid.morphs.viseme_O).toBeCloseTo(0.9, 1);
    expect(mid.morphs.viseme_aa ?? 0).toBe(0);
    const after = d.update(1000 + 750);
    expect(Object.keys(after.morphs).filter((k) => k.startsWith("viseme_") && after.morphs[k] > 0.01)).toEqual([]);
  });

  it("passent d'une bouche à l'autre en fondu, sans saut", () => {
    const d = director();
    d.enqueue({ segment: seg("Ah po."), speech: timings, at: 0 });
    let previous: Frame | null = null;
    for (let t = 0; t < 800; t += STEP) {
      const f = d.update(t);
      const visemes = Object.entries(f.morphs).filter(([k]) => k.startsWith("viseme_"));
      expect(visemes.reduce((s, [, v]) => s + v, 0)).toBeLessThan(1.15);
      if (previous) {
        for (const [k, v] of visemes) expect(Math.abs(v - (previous.morphs[k] ?? 0))).toBeLessThan(0.4);
      }
      previous = f;
    }
  });

  it("une réponse sans audio garde la bouche fermée mais suit le rythme du professeur", () => {
    const d = director(profile((m) => (m.audio.speechRateWpm = 100)));
    const slow = d.enqueue({ segment: seg("Une phrase de huit mots assez simple à lire."), at: 0 });
    const fast = director(profile((m) => (m.audio.speechRateWpm = 200))).enqueue({
      segment: seg("Une phrase de huit mots assez simple à lire."),
      at: 0,
    });
    expect(slow.end - slow.start).toBeGreaterThan((fast.end - fast.start) * 1.6);
    const frames = run(d, 0, slow.end);
    expect(frames.some((f) => Object.keys(f.morphs).some((k) => k.startsWith("viseme_")))).toBe(false);
    expect(frames.at(-2)!.speaking).toMatchObject({ id: slow.id });
  });
});

describe("enchaînement des segments", () => {
  it("place chaque segment après le précédent et sa pause, et suit le mot prononcé", () => {
    const d = director();
    const a = d.enqueue({ id: "a", segment: seg("Premier segment ici.", { pause_after_ms: 500 }), speech: speech("Premier segment ici."), at: 100 });
    const b = d.enqueue({ id: "b", segment: seg("Second."), speech: speech("Second."), at: 200 });
    expect(b.start).toBe(a.end + 500);
    expect(d.busyUntil()).toBe(b.pauseEnd);
    const words = speech("Premier segment ici.").words;
    expect(d.update(100 + words[1].start + 5).speaking).toEqual({ id: "a", word: 1 });
    expect(d.update(a.end + 100).speaking).toBeNull();
    expect(d.update(b.start + 10).speaking?.id).toBe("b");
    expect(d.isSpeaking(b.end + 50)).toBe(false);
  });

  it("une interruption ferme la bouche, ramène les bras et annule la suite", () => {
    const d = director();
    const gesture = { type: "metaphoric" as const, description: "présente", hand: "both" as const, amplitude: 0.8, start_word: "segment" };
    const a = d.enqueue({ segment: seg("Un long segment qui parle encore longtemps.", { gesture }), speech: speech("Un long segment qui parle encore longtemps."), at: 0 });
    d.enqueue({ segment: seg("Jamais dit."), speech: speech("Jamais dit."), at: 0 });
    run(d, 0, 900);
    d.interrupt(900);
    expect(d.busyUntil()).toBe(900);
    const frames = run(d, 900 + STEP, 2400);
    const later = frames.filter((f) => f.t > 1000);
    expect(later.every((f) => !Object.keys(f.morphs).some((k) => k.startsWith("viseme_") && f.morphs[k] > 0.01))).toBe(true);
    expect(frames.every((f) => f.speaking === null)).toBe(true);
    // Arms back at rest once retracted.
    const rest = hands(director().update(2400));
    expect(dist(hands(frames.at(-1)!).left, rest.left)).toBeLessThan(0.03);
    expect(a.end).toBeGreaterThan(900);
  });

  it("se recale sur une voix dont le minutage n'est connu qu'en direct", () => {
    const d = director();
    const s = speech("Un deux trois quatre.");
    const a = d.enqueue({ id: "a", segment: seg("Un deux trois quatre."), speech: s, at: 0 });
    const b = d.enqueue({ id: "b", segment: seg("Ensuite."), speech: speech("Ensuite."), at: 0 });
    // The browser says "trois" 400 ms later than estimated.
    d.anchorWord("a", 2, s.words[2].start + 400);
    expect(d.update(s.words[2].start + 405).speaking).toEqual({ id: "a", word: 2 });
    d.endSegment("a", a.end + 450);
    expect(d.update(b.start + 450 + 10).speaking?.id).toBe("b");
  });
});

describe("clignements", () => {
  it("au rythme du profil, irréguliers, d'une durée réaliste", () => {
    const d = director(profile((m) => (m.face.blink = { perMinute: 18, meanDurationMs: 180 })));
    const frames = run(d, 0, 60_000);
    const n = blinkCount(frames);
    // 18/min at rest × 0.85, with some double blinks and blinks on gaze shifts.
    expect(n).toBeGreaterThanOrEqual(10);
    expect(n).toBeLessThanOrEqual(28);

    const onsets: number[] = [];
    let closed = false;
    for (const f of frames) {
      const v = f.morphs.eyeBlinkLeft ?? 0;
      if (!closed && v > 0.8) onsets.push(f.t);
      closed = v > 0.8 ? true : v < 0.3 ? false : closed;
    }
    const gaps = onsets.slice(1).map((t, i) => t - onsets[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    expect(sd / mean).toBeGreaterThan(0.25);

    // Eyes more than half closed for roughly half the blink.
    const halfClosed = frames.filter((f) => (f.morphs.eyeBlinkLeft ?? 0) > 0.5).length * STEP;
    expect(halfClosed / n).toBeGreaterThan(50);
    expect(halfClosed / n).toBeLessThan(180);
  });

  it("le modificateur du segment accélère ou ralentit les clignements", () => {
    const long = Array.from({ length: 40 }, () => "parole").join(" ");
    const count = (modifier: number) => {
      const d = director(profile((m) => (m.face.gaze.towardStudent = 1)));
      const s = speech(long, 0.25);
      d.enqueue({ segment: seg(long, { face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: modifier } }), speech: s, at: 0 });
      return blinkCount(run(d, 0, s.durationMs));
    };
    expect(count(2.5)).toBeGreaterThan(count(0.5) * 2);
  });

  it("une même graine rejoue les mêmes mouvements, une autre non", () => {
    const blinks = (seed: number) => run(director(DEFAULT_MANNER_PROFILE, seed), 0, 20_000).map((f) => Math.round((f.morphs.eyeBlinkLeft ?? 0) * 100));
    expect(blinks(3)).toEqual(blinks(3));
    expect(blinks(3)).not.toEqual(blinks(4));
  });
});

describe("regard", () => {
  it("vers l'élève, vers le tableau ou en réfléchissant", () => {
    const steady = profile((m) => (m.face.gaze.towardStudent = 1));
    const d = director(steady);
    const s = speech("Regardons le tableau ensemble maintenant.");
    d.enqueue({ segment: seg("Regardons le tableau ensemble maintenant.", { gaze: "board" }), speech: s, at: 1000 });
    const before = d.update(900);
    expect(facing(before)[2]).toBeGreaterThan(0.97);
    const board = run(d, 900, 1800).at(-1)!;
    // The board is on the character's left (+X).
    expect(facing(board)[0]).toBeGreaterThan(0.6);
    expect(board.morphs.eyeLookOutLeft).toBeGreaterThan(0.3);
    expect(board.gaze).toBe("board");

    const t = director(steady);
    t.setMode("thinking");
    const thinking = run(t, 0, 800).at(-1)!;
    expect(thinking.gaze).toBe("thinking_up");
    expect(thinking.morphs.eyeLookUpLeft).toBeGreaterThan(0.4);
    expect(thinking.morphs.mouthPressLeft).toBeGreaterThan(0.1);
  });

  it("détourne parfois le regard de l'élève selon le profil", () => {
    const glances = (towardStudent: number) => {
      const d = director(profile((m) => ((m.face.gaze.towardStudent = towardStudent), (m.face.gaze.towardBoard = 0))));
      return run(d, 0, 60_000).filter((f) => f.gaze !== "student").length;
    };
    expect(glances(0.3)).toBeGreaterThan(glances(0.95));
  });
});

describe("gestes", () => {
  const text = "Imaginez toute cette énergie qui circule dans le fil.";
  const gesture = (extra: Partial<NonNullable<TutorSegment["gesture"]>> = {}) => ({
    type: "metaphoric" as const,
    description: "mains ouvertes",
    hand: "left" as const,
    amplitude: 0.8,
    start_word: "énergie",
    ...extra,
  });

  /** Two directors with the same seed, with and without the gesture: only the gesture differs. */
  function twin(manner: MannerProfile, g: TutorSegment["gesture"], extra: Partial<TutorSegmentInput> = {}) {
    const s = speech(text);
    const withG = director(manner);
    const without = director(manner);
    withG.enqueue({ segment: seg(text, { gesture: g, ...extra }), speech: s, at: 0 });
    without.enqueue({ segment: seg(text, extra), speech: s, at: 0 });
    const stroke = s.words.find((w) => w.word === "énergie")!.start;
    const at = (t: number) => {
      run(withG, withG.update(0).t, t);
      run(without, without.update(0).t, t);
      return { g: hands(withG.update(t)), rest: hands(without.update(t)) };
    };
    return { s, stroke, withG, without, at };
  }

  it("part sur le mot prévu, avec la main demandée, puis revient au repos", () => {
    const { stroke, s, withG, without } = twin(DEFAULT_MANNER_PROFILE, gesture());
    const frames = run(withG, 0, s.durationMs + 1500);
    const plain = run(without, 0, s.durationMs + 1500);
    const at = (t: number) => frames.findIndex((f) => f.t >= t);
    const moved = (i: number, side: "left" | "right") => dist(hands(frames[i])[side], hands(plain[i])[side]);
    // Nothing before the preparation phase.
    expect(moved(at(stroke - 600), "left")).toBeLessThan(0.005);
    // Well under way at the stroke, fully there just after.
    expect(moved(at(stroke), "left")).toBeGreaterThan(0.05);
    expect(moved(at(stroke + 300), "left")).toBeGreaterThan(0.12);
    expect(moved(at(stroke + 300), "right")).toBeLessThan(0.005);
    // Back at rest after the retraction.
    expect(moved(frames.length - 1, "left")).toBeLessThan(0.005);
    // Smooth: hands never jump between frames.
    for (let i = 1; i < frames.length; i++) {
      expect(dist(hands(frames[i]).left, hands(frames[i - 1]).left)).toBeLessThan(0.03);
    }
  });

  it("l'amplitude agrandit le geste", () => {
    // How far the hand goes from the torso's vertical axis.
    const reach = (amplitude: number) => {
      const { stroke, withG } = twin(DEFAULT_MANNER_PROFILE, gesture({ amplitude }));
      const [x, , z] = hands(run(withG, 0, stroke + 400).at(-1)!).left;
      return Math.hypot(x, z);
    };
    expect(reach(1)).toBeGreaterThan(reach(0.2) * 1.3);
  });

  it("« main dominante » suit le profil ; montrer le tableau lève le bras côté tableau", () => {
    const lefty = profile((m) => (m.body.dominantHand = "left"));
    const { stroke, withG, without } = twin(lefty, gesture({ hand: "dominant" }));
    const g = run(withG, 0, stroke + 400).at(-1)!;
    const r = run(without, 0, stroke + 400).at(-1)!;
    expect(dist(hands(g).left, hands(r).left)).toBeGreaterThan(0.1);
    expect(dist(hands(g).right, hands(r).right)).toBeLessThan(0.005);

    const point = twin(DEFAULT_MANNER_PROFILE, gesture({ type: "deictic", hand: "right", amplitude: 1, description: "montre" }), { gaze: "board" });
    const f = run(point.withG, 0, point.stroke + 500).at(-1)!;
    const hand = hands(f).left;
    // Board side (+X), arm raised to shoulder height, not in front of the body.
    expect(hand[0]).toBeGreaterThan(0.45);
    expect(hand[1]).toBeGreaterThan(1.3);
  });

  it("un salut de la main lève l'avant-bras près de la tête", () => {
    const { stroke, withG } = twin(DEFAULT_MANNER_PROFILE, gesture({ type: "iconic", description: "salut de la main", hand: "dominant" }));
    const f = run(withG, 0, stroke + 500).at(-1)!;
    expect(hands(f).right[1]).toBeGreaterThan(1.55);
  });
});

describe("repos et expressions", () => {
  it("entre deux réponses : mains au repos du profil, respiration et balancement", () => {
    const clasped = director(profile((m) => (m.body.restingHands = "clasped_front")));
    const h = hands(clasped.update(0));
    expect(Math.abs(h.left[0])).toBeLessThan(0.1);
    expect(h.left[2]).toBeGreaterThan(0.08);
    const sides = hands(director(profile((m) => (m.body.restingHands = "by_sides"))).update(0));
    expect(Math.abs(sides.left[0])).toBeGreaterThan(0.2);

    const sway = (value: number) => {
      const frames = run(director(profile((m) => ((m.body.sway = value), (m.body.movement = "stationary")))), 0, 20_000);
      return Math.max(...frames.map((f) => Math.abs(f.hipsOffset[0])));
    };
    expect(sway(1)).toBeGreaterThan(sway(0) * 3);
    // Breathing never stops.
    const frames = run(director(), 0, 5000);
    const spine = frames.map((f) => f.bones.Spine[0]);
    expect(Math.max(...spine) - Math.min(...spine)).toBeGreaterThan(0.001);
  });

  it("l'expression et les sourcils du segment s'installent en douceur puis s'effacent", () => {
    const d = director(profile((m) => (m.face.neutralExpression = "neutral")));
    const s = speech("Bravo, vous avez parfaitement compris !");
    d.enqueue({
      segment: seg("Bravo, vous avez parfaitement compris !", {
        emotion: "joyful",
        face: { expression: "broad_smile", eyebrows: "raised", blink_rate_modifier: 1 },
      }),
      speech: s,
      at: 500,
    });
    const frames = run(d, 0, 500 + s.durationMs + 2000);
    const at = (t: number) => frames.find((f) => f.t >= t)!;
    expect(at(400).morphs.mouthSmileLeft ?? 0).toBeLessThan(0.05);
    expect(at(500 + s.durationMs / 2).morphs.mouthSmileLeft).toBeGreaterThan(0.6);
    expect(at(500 + s.durationMs / 2).morphs.browOuterUpLeft).toBeGreaterThan(0.3);
    for (let i = 1; i < frames.length; i++) {
      expect(Math.abs((frames[i].morphs.mouthSmileLeft ?? 0) - (frames[i - 1].morphs.mouthSmileLeft ?? 0))).toBeLessThan(0.15);
    }
    expect(frames.at(-1)!.morphs.mouthSmileLeft ?? 0).toBeLessThan(0.1);
  });

  it("hoche la tête au début d'un segment « nod »", () => {
    const nod = director();
    const still = director();
    const s = speech("Oui, exactement.");
    nod.enqueue({ segment: seg("Oui, exactement.", { head: "nod" }), speech: s, at: 0 });
    still.enqueue({ segment: seg("Oui, exactement."), speech: s, at: 0 });
    const a = run(nod, 0, 900).map((f) => facing(f)[1]);
    const b = run(still, 0, 900).map((f) => facing(f)[1]);
    // The face dips (looks down) more while nodding.
    expect(Math.min(...a)).toBeLessThan(Math.min(...b) - 0.05);
  });
});

describe("tableau", () => {
  it("écrit au moment du segment, progressivement, puis efface", () => {
    const d = director();
    const s = speech("La deuxième loi de Newton.");
    d.enqueue({
      segment: seg("La deuxième loi de Newton.", { board_action: { type: "write", content: "\\vec{F} = m \\times \\vec{a}", format: "latex" } }),
      speech: s,
      at: 1000,
    });
    expect(d.update(1000).board.items).toEqual([]);
    const f = run(d, 1000, 1400).at(-1)!;
    expect(f.board.items).toHaveLength(1);
    const item = f.board.items[0];
    expect(item).toMatchObject({ kind: "formula", text: "F⃗ = m × a⃗" });
    expect(writeProgress(item, 1400)).toBeGreaterThan(0);
    expect(writeProgress(item, item.at + item.writeMs)).toBe(1);

    d.enqueue({ segment: seg("On efface.", { board_action: { type: "clear", content: "", format: "text" } }), speech: speech("On efface."), at: 0 });
    expect(run(d, 1400, 1000 + s.durationMs + 1500).at(-1)!.board.items).toEqual([]);
  });

  it("surligne, dessine et convertit les formules", () => {
    let b = applyBoardAction(emptyBoard(), { type: "write", content: "a² + b² = c²", format: "text" }, 0);
    b = applyBoardAction(b, { type: "draw", content: "triangle rectangle ABC", format: "shape" }, 100);
    expect(b.items.map((i) => [i.kind, i.shape])).toEqual([
      ["text", null],
      ["shape", "right_triangle"],
    ]);
    b = applyBoardAction(b, { type: "highlight", content: "a² + b²", format: "text" }, 2000);
    expect(highlightLevel(b.items[0], 2100)).toBe(1);
    expect(highlightLevel(b.items[1], 2100)).toBe(0);
    expect(highlightLevel(b.items[0], 6000)).toBe(0);

    expect(latexToText("\\frac{1}{2} m v^2")).toBe("1/2 m v²");
    expect(latexToText("\\sqrt{a^2+b^2}")).toBe("√(a²+b²)");
    expect(latexToText("x_{n+1} = \\alpha x_n")).toBe("xₙ₊₁ = α xₙ");
    expect(latexToText("$\\Delta t \\leq \\pi$")).toBe("Δ t ≤ π");
    expect(latexToText("E = mc^{2}")).toBe("E = mc²");
    expect(latexToText("\\frac{a+b}{2}")).toBe("(a+b)/2");
    expect(shapeOf("un cercle de rayon r")).toBe("circle");
    expect(shapeOf("vecteur force")).toBe("arrow");
    expect(shapeOf("du texte")).toBeNull();
  });
});
