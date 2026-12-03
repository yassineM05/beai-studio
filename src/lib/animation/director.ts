import type { MannerProfile } from "../ai/manner-profile.ts";
import { estimateTimings } from "../ai/text-timing.ts";
import type { TutorSegment } from "../ai/tutor-response.ts";
import { visemeMorphName, type VisemeCue, type WordTiming } from "../ai/visemes.ts";
import { applyBoardAction, emptyBoard, type BoardState } from "./board.ts";
import {
  EMOTION_ENERGY,
  EMOTION_TOUCH,
  EXPRESSIONS,
  EYEBROWS,
  NEUTRAL_FACE,
  THINKING_GAZE,
  addMorphs,
  eyeMorphs,
  gazeShape,
  type GazeTarget,
  type Morphs,
} from "./face.ts";
import { clipArm, clipFor, gestureTiming, gestureWeight, handsFor, type ClipName } from "./gestures.ts";
import { approach, clamp, smoothstep } from "./math.ts";
import { addAngles, blendArm, clonePose, poseToBones, restPose, type BonePose, type Pose } from "./pose.ts";
import { seededRandom, wobble, type Random } from "./random.ts";

// The AnimationDirector turns an answer (segments + speech timings) into one
// frame per call: morph weights (visemes, expressions, blinks, gaze) and bone
// rotations (head, spine, arms), plus the board. It depends on no renderer and
// no AI model: the classroom feeds it the audio clock and applies the frames.

export type SpeechTimings = { durationMs: number; words: WordTiming[]; visemes: VisemeCue[] };

export type EnqueueInput = {
  /** Caller's id for this segment (transcript highlighting); generated otherwise. */
  id?: string;
  segment: TutorSegment;
  /** Timings of the audio about to play; null/absent: estimated from the text at the teacher's pace. */
  speech?: SpeechTimings | null;
  /** Earliest start, ms on the director's clock. */
  at: number;
  /** Move the lips. Default: true when speech timings are given. */
  mouth?: boolean;
};

export type Scheduled = { id: string; start: number; end: number; pauseEnd: number };

export type DirectorMode = "idle" | "listening" | "thinking";

export type Frame = {
  t: number;
  /** Morph target weights, 0–1; absent names are 0. */
  morphs: Morphs;
  /** Bone rotations from the T-pose rest, character space (see pose.ts). */
  bones: BonePose["bones"];
  /** Hips translation, metres, character space. */
  hipsOffset: BonePose["hipsOffset"];
  /** Segment being said and word index, or null. */
  speaking: { id: string; word: number | null } | null;
  gaze: GazeTarget;
  board: BoardState;
};

export type DirectorOptions = {
  manner: MannerProfile;
  /** Same seed → same blinks, glances and sway. */
  seed?: number;
  /** +1: the board is on the character's left (screen right). */
  boardSide?: 1 | -1;
};

type GestureEvent = {
  clip: ClipName;
  left: boolean;
  right: boolean;
  amplitude: number;
  /** Relative to the item start. */
  stroke: number;
  end: number;
  beats: number[];
  prepareMs: number;
  retractMs: number;
};

type Item = {
  id: string;
  segment: TutorSegment;
  start: number;
  durationMs: number;
  pauseMs: number;
  words: WordTiming[];
  visemes: VisemeCue[];
  mouth: boolean;
  cutAt: number | null;
  gesture: GestureEvent | null;
  /** Stressed words (head beats, gesture beats), relative to the start. */
  stressed: number[];
  /** Eyebrow flashes (stressed words, as often as the profile allows). */
  flashes: number[];
  board: { at: number; done: boolean } | null;
};

type Blink = { at: number; dur: number };

/** Lips lead the sound slightly, as in real speech. */
const VISEME_LEAD_MS = 30;
const VISEME_FADE_MS = 70;
const VISEME_GAIN = 0.9;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

const HEAD_TILT: Partial<Record<TutorSegment["head"], number>> = { tilt_left: -7, tilt_right: 7 };

export class AnimationDirector {
  readonly manner: MannerProfile;
  readonly boardSide: 1 | -1;
  private rng: Random;
  private rest: Pose;
  private phases: [number, number, number][];
  private items: Item[] = [];
  private counter = 0;
  private modeValue: DirectorMode = "idle";
  private boardState: BoardState = emptyBoard();
  private lastT: number | null = null;

  // Smoothed layers.
  private face: Morphs = {};
  private head = { pitch: 0, yaw: 0, roll: 0 };
  private spineYaw = 0;
  private eyes = { x: 0, y: 0 };
  private tilt = 0;
  private lean = 0;
  private lastGaze: GazeTarget = "student";

  // Procedural events.
  private blinks: Blink[] = [];
  private nextBlinkAt = 0;
  private saccade = { x: 0, y: 0 };
  private nextSaccadeAt = 0;
  private glance: { target: GazeTarget; until: number } | null = null;
  private nextGlanceAt = 0;
  private idleSmileUntil = 0;
  private nextIdleSmileAt = 0;
  private lastFlash = -Infinity;
  private listenTiltSide: 1 | -1;

  constructor(options: DirectorOptions) {
    this.manner = options.manner;
    this.boardSide = options.boardSide ?? 1;
    this.rng = seededRandom(options.seed ?? 1);
    this.rest = restPose(this.manner);
    this.phases = Array.from({ length: 8 }, () => [this.rng.range(0, 6.28), this.rng.range(0, 6.28), this.rng.range(0, 6.28)]);
    this.listenTiltSide = this.rng.chance(0.5) ? 1 : -1;
  }

  get mode(): DirectorMode {
    return this.modeValue;
  }

  /** Between answers: idle, listening (the student types or speaks) or thinking (answer on its way). */
  setMode(mode: DirectorMode): void {
    this.modeValue = mode;
  }

  get board(): BoardState {
    return this.boardState;
  }

  clearBoard(): void {
    this.boardState = emptyBoard();
  }

  /** End of everything scheduled (last segment and its pause), or null. */
  busyUntil(): number | null {
    const last = this.items.at(-1);
    return last ? this.itemPauseEnd(last) : null;
  }

  isSpeaking(t: number): boolean {
    return this.items.some((i) => t >= i.start && t < this.itemEnd(i));
  }

  /** Schedules a segment after those already queued. Returns when it plays. */
  enqueue(input: EnqueueInput): Scheduled {
    const { segment } = input;
    const timing = input.speech ?? this.estimate(segment);
    const previous = this.items.at(-1);
    const start = Math.max(input.at, previous ? this.itemPauseEnd(previous) : -Infinity);
    const item: Item = {
      id: input.id ?? `s${++this.counter}`,
      segment,
      start,
      durationMs: Math.max(1, timing.durationMs),
      pauseMs: segment.pause_after_ms,
      words: timing.words,
      visemes: timing.visemes,
      mouth: input.mouth ?? Boolean(input.speech),
      cutAt: null,
      gesture: null,
      stressed: [],
      flashes: [],
      board: null,
    };
    this.planEmphasis(item);
    item.gesture = this.planGesture(item);
    if (segment.board_action) {
      const at = item.gesture?.clip === "point_board" ? item.gesture.stroke : Math.min(200, item.durationMs / 3);
      item.board = { at, done: false };
    }
    this.items.push(item);
    return { id: item.id, start, end: start + item.durationMs, pauseEnd: this.itemPauseEnd(item) };
  }

  /**
   * Stops speaking at t: the mouth closes, gestures retract, queued segments
   * are dropped (a new question, the stop button).
   */
  interrupt(t: number): void {
    this.items = this.items.filter((i) => i.start < t);
    for (const item of this.items) {
      if (t < this.itemEnd(item)) item.cutAt = t;
      if (item.board && !item.board.done && item.start + item.board.at > t) item.board = null;
    }
  }

  /**
   * Re-anchors a segment so that word `wordIndex` starts at t (speech whose
   * timing is only known while it plays, e.g. the browser's voice). Later
   * segments move with it.
   */
  anchorWord(id: string, wordIndex: number, t: number): void {
    const index = this.items.findIndex((i) => i.id === id);
    const item = this.items[index];
    const word = item?.words[wordIndex];
    if (!item || !word) return;
    const delta = t - (item.start + word.start);
    if (Math.abs(delta) < 1) return;
    for (const later of this.items.slice(index)) later.start += delta;
  }

  /** The speech of a segment ended at t (earlier or later than planned). */
  endSegment(id: string, t: number): void {
    const index = this.items.findIndex((i) => i.id === id);
    const item = this.items[index];
    if (!item) return;
    const newDuration = Math.max(1, t - item.start);
    const delta = newDuration - item.durationMs;
    item.durationMs = newDuration;
    for (const later of this.items.slice(index + 1)) later.start += delta;
  }

  update(t: number): Frame {
    const dt = this.lastT === null ? 1e6 : clamp(t - this.lastT, 0, 1000);
    this.lastT = t;
    // Drop items long finished (gestures fully retracted).
    this.items = this.items.filter((i) => this.itemPauseEnd(i) + 2500 > t || i === this.items.at(-1));

    const current = this.currentItem(t);
    const speaking = current && t < this.itemEnd(current) ? current : null;
    const active = current && t < this.itemPauseEnd(current) ? current : null;
    const segment = active?.segment ?? null;

    this.runBoard(t);

    // ── Gaze ──
    let gaze: GazeTarget = segment
      ? segment.gaze
      : this.modeValue === "thinking"
        ? THINKING_GAZE[this.manner.face.gaze.thinking]
        : "student";
    this.scheduleGlances(t, gaze, Boolean(speaking));
    if (this.glance && t < this.glance.until && gaze === "student") gaze = this.glance.target;
    if (gaze !== this.lastGaze) {
      // Large gaze shifts often come with a blink.
      if (this.rng.chance(0.5) && !this.blinks.some((b) => Math.abs(b.at - t) < 400)) {
        this.blinks.push({ at: t + 20, dur: this.blinkDuration() });
      }
      this.lastGaze = gaze;
    }
    const shape = gazeShape(gaze, this.boardSide);
    this.head.pitch = approach(this.head.pitch, shape.head.pitch, dt, 150);
    this.head.yaw = approach(this.head.yaw, shape.head.yaw, dt, 170);
    this.head.roll = approach(this.head.roll, shape.head.roll, dt, 200);
    this.spineYaw = approach(this.spineYaw, shape.spineYaw, dt, 320);
    this.updateSaccades(t, gaze);
    this.eyes.x = approach(this.eyes.x, shape.eyes.x + this.saccade.x, dt, 35);
    this.eyes.y = approach(this.eyes.y, shape.eyes.y + this.saccade.y, dt, 35);

    // ── Expression ──
    const target: Morphs = {};
    addMorphs(target, NEUTRAL_FACE[this.manner.face.neutralExpression], segment ? 0.5 : 1);
    if (segment) {
      addMorphs(target, EXPRESSIONS[segment.face.expression]);
      addMorphs(target, EYEBROWS[segment.face.eyebrows]);
      addMorphs(target, EMOTION_TOUCH[segment.emotion]);
    } else if (this.modeValue === "thinking") {
      addMorphs(target, EXPRESSIONS.thinking, 0.7);
    } else {
      if (this.modeValue === "listening") addMorphs(target, { browInnerUp: 0.12, eyeWideLeft: 0.06, eyeWideRight: 0.06 });
      this.scheduleIdleSmile(t);
      if (t < this.idleSmileUntil) addMorphs(target, EXPRESSIONS.smile, 0.7);
    }
    this.smoothFace(target, dt);

    // ── Head moves held over the segment ──
    const tiltTarget =
      (segment ? HEAD_TILT[segment.head] ?? 0 : 0) +
      (!segment && this.modeValue === "listening" && this.manner.face.head.tiltsPerMinute > 0 ? 4 * this.listenTiltSide : 0);
    this.tilt = approach(this.tilt, tiltTarget, dt, 260);
    this.lean = approach(this.lean, segment?.head === "lean_forward" ? 1 : 0, dt, 350);

    // ── Morphs ──
    const morphs: Morphs = { ...this.face };
    eyeMorphs(clamp(this.eyes.x, -1, 1), clamp(this.eyes.y, -1, 1), morphs);
    const blink = this.blinkLevel(t, speaking ? speaking.segment.face.blink_rate_modifier : this.modeValue === "idle" ? 0.85 : 1);
    morphs.eyeBlinkLeft = Math.max(morphs.eyeBlinkLeft ?? 0, blink);
    morphs.eyeBlinkRight = Math.max(morphs.eyeBlinkRight ?? 0, blink);
    let word: number | null = null;
    if (speaking) {
      const local = t - speaking.start;
      word = this.wordAt(speaking, local);
      if (speaking.mouth) this.addVisemes(speaking, local, morphs);
      const flash = this.flashLevel(speaking, local);
      if (flash > 0) addMorphs(morphs, { browInnerUp: 0.35 * flash, browOuterUpLeft: 0.3 * flash, browOuterUpRight: 0.3 * flash });
    }
    for (const key in morphs) morphs[key] = clamp(morphs[key]);

    // ── Body ──
    const pose = this.bodyPose(t, active, speaking);

    return {
      t,
      morphs,
      ...poseToBones(pose),
      speaking: speaking ? { id: speaking.id, word } : null,
      gaze,
      board: this.boardState,
    };
  }

  // ── Timeline ───────────────────────────────────────────────────────────────

  private estimate(segment: TutorSegment): SpeechTimings {
    const rate = (this.manner.audio.speechRateWpm / 150) * segment.prosody.rate;
    const timing = estimateTimings(segment.text, { rate, emphasis: segment.prosody.emphasis_words, leadMs: 60 });
    return { durationMs: timing.durationMs + 120, words: timing.words, visemes: timing.visemes };
  }

  private itemEnd(i: Item): number {
    const end = i.start + i.durationMs;
    return i.cutAt === null ? end : Math.min(end, i.cutAt);
  }

  private itemPauseEnd(i: Item): number {
    return i.cutAt !== null && i.cutAt < i.start + i.durationMs ? i.cutAt : i.start + i.durationMs + i.pauseMs;
  }

  private currentItem(t: number): Item | null {
    let found: Item | null = null;
    for (const item of this.items) if (item.start <= t) found = item;
    return found;
  }

  private wordAt(item: Item, local: number): number | null {
    let index: number | null = null;
    for (let i = 0; i < item.words.length; i++) {
      if (item.words[i].start <= local) index = i;
      else break;
    }
    return index;
  }

  private planEmphasis(item: Item): void {
    const wanted = new Set(item.segment.prosody.emphasis_words.map(fold));
    const rate = this.manner.face.eyebrowRaisesPerMinute;
    const gap = rate > 0 ? 60_000 / rate : Infinity;
    for (const w of item.words) {
      if (!wanted.has(fold(w.word))) continue;
      item.stressed.push(w.start);
      const absolute = item.start + w.start;
      if (absolute - this.lastFlash < gap || item.flashes.length >= 2) continue;
      this.lastFlash = absolute;
      item.flashes.push(w.start);
    }
  }

  private planGesture(item: Item): GestureEvent | null {
    const g = item.segment.gesture;
    if (!g) return null;
    const clip = clipFor(g, item.segment);
    const hands = handsFor(g, clip, this.manner, this.boardSide);
    const wanted = fold(g.start_word);
    const word =
      item.words.find((w) => fold(w.word) === wanted) ??
      item.words.find((w) => wanted && fold(w.word).includes(wanted)) ??
      item.words[0];
    const stroke = word ? word.start : 150;
    const { prepareMs, retractMs, holdMs } = gestureTiming(g.amplitude);
    const end = Math.max(stroke + 500, Math.min(stroke + holdMs, item.durationMs + 150));
    // Beats: the stressed words inside the gesture, or every third word.
    let beats = item.words.filter((w) => w.start >= stroke && w.start <= end && item.stressed.includes(w.start)).map((w) => w.start);
    if (clip === "beat" && beats.length < 2) {
      beats = item.words.filter((w, i) => w.start >= stroke && w.start <= end && i % 3 === 0).map((w) => w.start);
      if (!beats.length) beats = [stroke];
    }
    return { clip, ...hands, amplitude: g.amplitude, stroke, end, beats, prepareMs, retractMs };
  }

  private runBoard(t: number): void {
    for (const item of this.items) {
      const action = item.segment.board_action;
      if (!action || !item.board || item.board.done) continue;
      const at = item.start + item.board.at;
      if (t >= at) {
        this.boardState = applyBoardAction(this.boardState, action, at);
        item.board.done = true;
      }
    }
  }

  // ── Procedural behaviour ───────────────────────────────────────────────────

  private blinkDuration(): number {
    return this.manner.face.blink.meanDurationMs * this.rng.range(0.8, 1.25);
  }

  /** Log-normal intervals around the profile's rate: irregular, like real blinks. */
  private blinkInterval(modifier: number): number {
    const rate = Math.max(0.5, this.manner.face.blink.perMinute * modifier);
    const mean = 60_000 / rate;
    return clamp(mean * Math.exp(0.5 * this.rng.normal() - 0.125), 250, mean * 4);
  }

  private blinkLevel(t: number, modifier: number): number {
    if (this.nextBlinkAt === 0 || this.nextBlinkAt < t - 2000) this.nextBlinkAt = t + this.blinkInterval(modifier) * this.rng.range(0.2, 1);
    while (t >= this.nextBlinkAt) {
      const dur = this.blinkDuration();
      this.blinks.push({ at: this.nextBlinkAt, dur });
      if (this.rng.chance(0.12)) this.blinks.push({ at: this.nextBlinkAt + dur + this.rng.range(120, 220), dur: dur * 0.9 });
      this.nextBlinkAt += this.blinkInterval(modifier) + dur;
    }
    this.blinks = this.blinks.filter((b) => b.at + b.dur > t - 50);
    let level = 0;
    for (const b of this.blinks) {
      const u = (t - b.at) / b.dur;
      if (u < 0 || u > 1) continue;
      // Quick close (35 %), short hold, slower opening.
      const v = u < 0.35 ? smoothstep(u / 0.35) : u < 0.45 ? 1 : 1 - smoothstep((u - 0.45) / 0.55);
      level = Math.max(level, v);
    }
    return level;
  }

  /** Recorded blinks so far (tests and debugging). */
  blinkTimes(): number[] {
    return this.blinks.map((b) => b.at);
  }

  private updateSaccades(t: number, gaze: GazeTarget): void {
    if (t < this.nextSaccadeAt) return;
    const big = gaze === "student" ? 1 : 0.5;
    this.saccade = { x: this.rng.range(-0.07, 0.07) * big, y: this.rng.range(-0.04, 0.04) * big };
    this.nextSaccadeAt = t + this.rng.range(500, 2200);
  }

  private scheduleGlances(t: number, gaze: GazeTarget, speaking: boolean): void {
    if (gaze !== "student") {
      this.glance = null;
      return;
    }
    const g = this.manner.face.gaze;
    const awayShare = Math.max(0.05, 1 - g.towardStudent);
    if (this.nextGlanceAt === 0) this.nextGlanceAt = t + this.rng.range(1500, 4000);
    if (t < this.nextGlanceAt || (this.glance && t < this.glance.until)) return;
    const toBoard = this.rng.chance(g.towardBoard / Math.max(0.05, awayShare)) && this.rng.chance(speaking ? 0.6 : 0.3);
    const target = toBoard ? "board" : THINKING_GAZE[g.thinking];
    const length = toBoard ? this.rng.range(700, 1400) : this.rng.range(400, 900);
    this.glance = { target, until: t + length };
    const base = speaking ? this.rng.range(2000, 5000) : this.rng.range(4000, 9000);
    this.nextGlanceAt = t + length + base * (0.4 + 0.6 * g.towardStudent) / Math.max(0.15, awayShare * 2);
  }

  private scheduleIdleSmile(t: number): void {
    const rate = this.manner.face.smilesPerMinute * 0.5;
    if (rate <= 0) return;
    if (this.nextIdleSmileAt === 0) this.nextIdleSmileAt = t + this.rng.range(2000, 60_000 / rate);
    if (t >= this.nextIdleSmileAt) {
      this.idleSmileUntil = t + this.rng.range(1200, 2800);
      this.nextIdleSmileAt = this.idleSmileUntil + (60_000 / rate) * this.rng.range(0.6, 1.6);
    }
  }

  private smoothFace(target: Morphs, dt: number): void {
    for (const key in target) if (!(key in this.face)) this.face[key] = 0;
    for (const key in this.face) {
      const v = approach(this.face[key], target[key] ?? 0, dt, 110);
      if (v < 1e-4 && !(key in target)) delete this.face[key];
      else this.face[key] = v;
    }
  }

  private addVisemes(item: Item, local: number, out: Morphs): void {
    const tau = local + VISEME_LEAD_MS;
    const cues = item.visemes;
    // Binary search for the cue at tau, then look at neighbours for crossfades.
    let lo = 0;
    let hi = cues.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cues[mid].start <= tau) lo = mid;
      else hi = mid - 1;
    }
    const cut = item.cutAt === null ? Infinity : item.cutAt - item.start;
    const gain = VISEME_GAIN * clamp(0.85 + 0.15 * item.segment.prosody.volume, 0.6, 1.1);
    for (let i = Math.max(0, lo - 1); i <= Math.min(cues.length - 1, lo + 1); i++) {
      const cue = cues[i];
      if (cue.viseme === "sil") continue;
      const fade = Math.min(VISEME_FADE_MS, Math.max(20, cue.end - cue.start));
      const rise = smoothstep((tau - (cue.start - fade / 2)) / fade);
      const fall = 1 - smoothstep((tau - (cue.end - fade / 2)) / fade);
      const closing = 1 - smoothstep((local - cut) / 80);
      const w = Math.min(rise, fall) * (cue.weight ?? 1) * gain * closing;
      if (w <= 0) continue;
      const name = visemeMorphName(cue.viseme);
      out[name] = Math.max(out[name] ?? 0, w);
    }
  }

  private flashLevel(item: Item, local: number): number {
    let level = 0;
    for (const e of item.flashes) {
      const u = local - e + 80;
      if (u < 0 || u > 520) continue;
      level = Math.max(level, u < 120 ? smoothstep(u / 120) : 1 - smoothstep((u - 120) / 400));
    }
    return level;
  }

  private bodyPose(t: number, active: Item | null, speaking: Item | null): Pose {
    const pose = clonePose(this.rest);
    const p = this.phases;
    const body = this.manner.body;
    const energy = speaking ? EMOTION_ENERGY[speaking.segment.emotion] : 1;
    const paces = body.movement === "paces" ? 1.6 : 1;

    // Breathing.
    const breath = Math.sin((t / 4200) * 2 * Math.PI + p[0][0]);
    pose.spine.pitch += 0.7 * breath;
    pose.left.lift += 0.8 * breath;
    pose.right.lift += 0.8 * breath;

    // Sway and weight shifts, scaled by the profile.
    const sway = body.sway * paces;
    pose.hips[0] += (0.004 + 0.02 * sway) * wobble(t, 7000, p[1]);
    pose.hipsAngles.roll += (0.4 + 2.2 * sway) * wobble(t, 9000, p[2]);
    pose.hipsAngles.yaw += (0.5 + 2.5 * sway) * wobble(t, 11000, p[3]);
    pose.spine.roll -= 0.6 * pose.hipsAngles.roll;

    // Gaze: spine turn, head, posture tweaks.
    pose.spine.yaw += this.spineYaw;
    pose.spine.pitch += 4 * this.lean + (speaking ? 1 : 0);
    const head = addAngles(this.rest.head, this.head);
    head.roll += this.tilt - 0.5 * pose.hipsAngles.roll;
    head.pitch -= 2 * this.lean;
    // Micro-motion: livelier while speaking.
    const micro = speaking ? 1.6 * energy : 0.8;
    head.pitch += micro * wobble(t, 3100, p[4]);
    head.yaw += micro * wobble(t, 4300, p[5]);
    if (speaking) {
      // Small nods on stressed words.
      const local = t - speaking.start;
      for (const e of speaking.stressed) head.pitch += 3 * Math.exp(-(((local - e - 60) / 140) ** 2));
    }
    if (active) head.pitch += this.headMove(active, t - active.start, "pitch");
    if (active) head.yaw += this.headMove(active, t - active.start, "yaw");
    // Split between neck and head.
    pose.neck = { pitch: head.pitch * 0.35, yaw: head.yaw * 0.35, roll: head.roll * 0.3 };
    pose.head = { pitch: head.pitch * 0.65, yaw: head.yaw * 0.65, roll: head.roll * 0.7 };

    // Gestures (including those still retracting from earlier segments).
    for (const item of this.items) {
      const g = item.gesture;
      if (!g) continue;
      const stroke = item.start + g.stroke;
      const end = Math.min(item.start + g.end, item.cutAt ?? Infinity);
      const w = gestureWeight(t, stroke, end, g.prepareMs, g.retractMs);
      if (w <= 0) continue;
      const beats = g.beats.map((b) => t - (item.start + b));
      const target = clipArm(g.clip, g.amplitude * (g.clip === "wave" ? 1 : energy), t - stroke, beats);
      if (g.left) pose.left = blendArm(pose.left, target, w);
      if (g.right) pose.right = blendArm(pose.right, target, w);
      if (g.clip === "point_board") pose.spine.yaw += 10 * this.boardSide * w;
    }
    return pose;
  }

  /** Nod or shake at the start of a segment. */
  private headMove(item: Item, local: number, axis: "pitch" | "yaw"): number {
    const move = item.segment.head;
    const ms = local - 120;
    if (ms < 0) return 0;
    if (move === "nod" && axis === "pitch" && ms < 900) return 6 * Math.max(0, Math.sin((ms / 450) * 2 * Math.PI)) * (ms < 450 ? 1 : 0.6);
    if (move === "shake" && axis === "yaw" && ms < 1100) return 7 * Math.sin((ms / 500) * 2 * Math.PI) * (1 - ms / 1100);
    return 0;
  }
}
