import type { MannerProfile } from "@/lib/ai/manner-profile";
import type { SegmentSpeech } from "@/lib/ai/speech";
import { tokenize } from "@/lib/ai/text-timing";
import type { TutorSegment } from "@/lib/ai/tutor-response";
import { AnimationDirector, seedFrom, type DirectorMode, type Frame, type Scheduled } from "@/lib/animation";

// The classroom's playback engine, outside React: plays each segment's audio
// with Web Audio at the time the AnimationDirector schedules it, so lips,
// face and gestures follow the sound. The clock is performance.now().
//
// Voice modes:
//  - "audio": the voice from the server (cloned or library voice, watermarked);
//  - "browser": the browser's own on-device voice, for demonstrations where the
//    server voice is simulated (a hum). Only voices running locally are used,
//    so the text never leaves the computer;
//  - "muted": text and animation only.

export type VoiceMode = "audio" | "browser" | "muted";
export type Speaking = { id: string; word: number | null } | null;

type Listener = (speaking: Speaking) => void;

/** Start a bit in the future so decoding and scheduling never lag behind. */
const LEAD_MS = 120;

export function localVoices(language: string): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.localService && v.lang.toLowerCase().startsWith(language.toLowerCase()));
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Character offset of each spoken word in the text (same tokenizer as the timings). */
function wordOffsets(text: string): number[] {
  const offsets: number[] = [];
  let from = 0;
  for (const token of tokenize(text)) {
    if (token.kind !== "word") continue;
    const at = text.indexOf(token.text, from);
    offsets.push(at < 0 ? from : at);
    from = at < 0 ? from : at + token.text.length;
  }
  return offsets;
}

export class ClassroomEngine {
  readonly director: AnimationDirector;
  readonly language: string;
  voiceMode: VoiceMode;
  private audio: AudioContext | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private chain: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private listeners = new Set<Listener>();
  private lastSpeaking = "";
  private browserVoice: SpeechSynthesisVoice | null = null;

  constructor(options: { manner: MannerProfile; teacherId: string; language: string; voiceMode: VoiceMode }) {
    this.director = new AnimationDirector({ manner: options.manner, seed: seedFrom(options.teacherId), boardSide: 1 });
    this.language = options.language;
    this.voiceMode = options.voiceMode;
  }

  now(): number {
    return performance.now();
  }

  /** Must run inside a user gesture (click): browsers block audio otherwise. */
  async unlock(): Promise<void> {
    if (!this.audio) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.audio = new AC();
    }
    if (this.audio?.state === "suspended") await this.audio.resume().catch(() => {});
  }

  setVoiceMode(mode: VoiceMode): void {
    if (mode === this.voiceMode) return;
    this.interrupt();
    this.voiceMode = mode;
  }

  setMode(mode: DirectorMode): void {
    this.director.setMode(mode);
  }

  onSpeaking(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** True while something is scheduled or being said. */
  busy(): boolean {
    const until = this.director.busyUntil();
    return until !== null && until > this.now();
  }

  /**
   * Queues one segment. Segments play in the order they are given, each
   * after the previous one and its pause.
   */
  say(id: string, segment: TutorSegment, speech: SegmentSpeech | null): Promise<Scheduled | null> {
    const generation = this.generation;
    const job = this.chain.then(async () => {
      if (generation !== this.generation) return null;
      const at = this.now() + LEAD_MS;
      if (this.voiceMode === "audio" && speech && this.audio) {
        let buffer: AudioBuffer | null = null;
        try {
          buffer = await this.audio.decodeAudioData(base64ToBuffer(speech.audio));
        } catch {
          buffer = null;
        }
        if (generation !== this.generation) return null;
        const scheduled = this.director.enqueue({
          id,
          segment,
          speech: buffer ? { durationMs: speech.durationMs, words: speech.words, visemes: speech.visemes } : null,
          at: Math.max(at, this.now() + LEAD_MS),
        });
        if (buffer) this.playBuffer(buffer, scheduled.start);
        return scheduled;
      }
      if (this.voiceMode === "browser" && this.pickBrowserVoice()) {
        const timings = speech ? { durationMs: speech.durationMs, words: speech.words, visemes: speech.visemes } : null;
        const scheduled = this.director.enqueue({ id, segment, speech: timings, at, mouth: true });
        this.speakInBrowser(id, segment, scheduled.start, generation);
        return scheduled;
      }
      return this.director.enqueue({ id, segment, at });
    });
    this.chain = job.catch(() => null);
    return job;
  }

  /** Stops speaking now and forgets what was queued. */
  interrupt(): void {
    this.generation += 1;
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    this.sources.clear();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    this.director.interrupt(this.now());
    this.chain = Promise.resolve();
  }

  /** Wipes the board: a replay redraws its answer on a clean board, a new conversation starts on one. */
  clearBoard(): void {
    this.director.clearBoard();
  }

  /** Called once per rendered frame by the 3D scene. */
  frame(): Frame {
    const frame = this.director.update(this.now());
    const key = frame.speaking ? `${frame.speaking.id}:${frame.speaking.word}` : "";
    if (key !== this.lastSpeaking) {
      this.lastSpeaking = key;
      for (const l of this.listeners) l(frame.speaking);
    }
    return frame;
  }

  dispose(): void {
    this.interrupt();
    this.listeners.clear();
    void this.audio?.close().catch(() => {});
    this.audio = null;
  }

  private playBuffer(buffer: AudioBuffer, startMs: number): void {
    const ctx = this.audio;
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    // performance.now() → audio clock, minus the output latency so the sound is heard on time.
    const latency = (ctx.outputLatency || ctx.baseLatency || 0) * 1000;
    const when = ctx.currentTime + Math.max(0, startMs - this.now() - latency) / 1000;
    source.onended = () => this.sources.delete(source);
    this.sources.add(source);
    source.start(when);
  }

  private pickBrowserVoice(): SpeechSynthesisVoice | null {
    if (this.browserVoice) return this.browserVoice;
    this.browserVoice = localVoices(this.language)[0] ?? null;
    return this.browserVoice;
  }

  private speakInBrowser(id: string, segment: TutorSegment, startMs: number, generation: number): void {
    const voice = this.pickBrowserVoice();
    if (!voice) return;
    const offsets = wordOffsets(segment.text);
    const utterance = new SpeechSynthesisUtterance(segment.text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = Math.min(2, Math.max(0.5, segment.prosody.rate * (this.director.manner.audio.speechRateWpm / 150)));
    utterance.pitch = Math.min(2, Math.max(0, 1 + segment.prosody.pitch / 24));
    utterance.volume = Math.min(1, segment.prosody.volume);
    // The real timing is only known while it speaks: re-anchor the animation on each word.
    utterance.onstart = () => generation === this.generation && this.director.anchorWord(id, 0, this.now());
    utterance.onboundary = (e) => {
      if (generation !== this.generation || e.name !== "word") return;
      let index = 0;
      while (index + 1 < offsets.length && offsets[index + 1] <= e.charIndex) index++;
      this.director.anchorWord(id, index, this.now());
    };
    utterance.onend = () => generation === this.generation && this.director.endSegment(id, this.now());
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (generation === this.generation) window.speechSynthesis.speak(utterance);
    }, Math.max(0, startMs - this.now()));
    this.timers.add(timer);
  }
}
