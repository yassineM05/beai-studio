import type { PhonemeCue, Viseme, VisemeCue, WordTiming } from "./visemes.ts";

// Estimates word, phoneme and viseme timings from text alone, with rough French
// spelling rules. Good enough to animate a mouth plausibly; a real aligner or
// a TTS with timings replaces it. Units are graphemes, not true phonemes.

type Unit = { phoneme: string; viseme: Viseme; vowel: boolean };

const V = (phoneme: string, viseme: Viseme): Unit => ({ phoneme, viseme, vowel: true });
const C = (phoneme: string, viseme: Viseme): Unit => ({ phoneme, viseme, vowel: false });

const VOWEL_LETTERS = "aàâäeéèêëiîïoôöuùûüyœæ";
const isVowel = (ch: string | undefined) => !!ch && VOWEL_LETTERS.includes(ch);

/** Nasal vowels ("an", "on", "in") only when not followed by a vowel or n/m. */
const nasal = (word: string, end: number) =>
  !isVowel(word[end]) && word[end] !== "n" && word[end] !== "m";

type Rule = { match: string; units: Unit[]; when?: (word: string, end: number) => boolean };

// Longest patterns first.
const RULES: Rule[] = [
  { match: "eau", units: [V("o", "O")] },
  { match: "ain", units: [V("ɛ̃", "E")], when: nasal },
  { match: "ein", units: [V("ɛ̃", "E")], when: nasal },
  { match: "oin", units: [V("w", "U"), V("ɛ̃", "E")], when: nasal },
  { match: "ou", units: [V("u", "U")] },
  { match: "où", units: [V("u", "U")] },
  { match: "oi", units: [V("w", "U"), V("a", "aa")] },
  { match: "au", units: [V("o", "O")] },
  { match: "ai", units: [V("ɛ", "E")] },
  { match: "ei", units: [V("ɛ", "E")] },
  { match: "eu", units: [V("ø", "O")] },
  { match: "œu", units: [V("ø", "O")] },
  { match: "an", units: [V("ɑ̃", "aa")], when: nasal },
  { match: "am", units: [V("ɑ̃", "aa")], when: nasal },
  { match: "en", units: [V("ɑ̃", "aa")], when: nasal },
  { match: "em", units: [V("ɑ̃", "aa")], when: nasal },
  { match: "on", units: [V("ɔ̃", "O")], when: nasal },
  { match: "om", units: [V("ɔ̃", "O")], when: nasal },
  { match: "in", units: [V("ɛ̃", "E")], when: nasal },
  { match: "im", units: [V("ɛ̃", "E")], when: nasal },
  { match: "un", units: [V("œ̃", "E")], when: nasal },
  { match: "ch", units: [C("ʃ", "CH")] },
  { match: "sh", units: [C("ʃ", "CH")] },
  { match: "gn", units: [C("ɲ", "nn")] },
  { match: "ph", units: [C("f", "FF")] },
  { match: "th", units: [C("t", "DD")] },
  { match: "qu", units: [C("k", "kk")] },
  { match: "gu", units: [C("g", "kk")], when: (w, end) => "eéèêiy".includes(w[end] ?? "") },
  { match: "ll", units: [C("l", "nn")] },
  { match: "ss", units: [C("s", "SS")] },
];

const SINGLE: Record<string, Unit[]> = {
  a: [V("a", "aa")],
  à: [V("a", "aa")],
  â: [V("a", "aa")],
  ä: [V("a", "aa")],
  e: [V("ə", "E")],
  é: [V("e", "E")],
  è: [V("ɛ", "E")],
  ê: [V("ɛ", "E")],
  ë: [V("ɛ", "E")],
  i: [V("i", "I")],
  î: [V("i", "I")],
  ï: [V("i", "I")],
  y: [V("i", "I")],
  o: [V("o", "O")],
  ô: [V("o", "O")],
  ö: [V("o", "O")],
  œ: [V("œ", "O")],
  æ: [V("e", "E")],
  u: [V("y", "U")],
  ù: [V("y", "U")],
  û: [V("y", "U")],
  ü: [V("y", "U")],
  b: [C("b", "PP")],
  p: [C("p", "PP")],
  m: [C("m", "PP")],
  f: [C("f", "FF")],
  v: [C("v", "FF")],
  w: [C("w", "U")],
  t: [C("t", "DD")],
  d: [C("d", "DD")],
  n: [C("n", "nn")],
  l: [C("l", "nn")],
  s: [C("s", "SS")],
  z: [C("z", "SS")],
  ç: [C("s", "SS")],
  k: [C("k", "kk")],
  q: [C("k", "kk")],
  j: [C("ʒ", "CH")],
  r: [C("ʁ", "RR")],
  x: [C("k", "kk"), C("s", "SS")],
  h: [],
};

const DIGITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"];

function unitsOf(raw: string): Unit[] {
  let word = raw.toLowerCase().replace(/['’]/g, "");
  if (/^\d+$/.test(word)) return word.split("").flatMap((d) => unitsOf(DIGITS[Number(d)]));
  // Common silent endings.
  if (word.length > 2) {
    if (/[^aeiouyéèê]e$/.test(word)) word = word.slice(0, -1);
    else if (/[^aeiouy]es$/.test(word)) word = word.slice(0, -2);
    if (/[stxdzp]$/.test(word) && word.length > 2 && !/ss$/.test(word)) word = word.slice(0, -1);
  }
  const units: Unit[] = [];
  let i = 0;
  while (i < word.length) {
    const rule = RULES.find(
      (r) => word.startsWith(r.match, i) && (!r.when || r.when(word, i + r.match.length)),
    );
    if (rule) {
      units.push(...rule.units);
      i += rule.match.length;
      continue;
    }
    const ch = word[i];
    const next = word[i + 1] ?? "";
    if (ch === "c") units.push("eéèêiy".includes(next) ? C("s", "SS") : C("k", "kk"));
    else if (ch === "g") units.push("eéèêiy".includes(next) ? C("ʒ", "CH") : C("g", "kk"));
    else units.push(...(SINGLE[ch] ?? []));
    i += 1;
  }
  return units;
}

export type TextToken = { text: string; kind: "word" | "pause"; pauseMs?: number };

/** Words (with inner apostrophes and hyphens) and punctuation pauses. */
export function tokenize(text: string): TextToken[] {
  const tokens: TextToken[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[.,;:!?…]/gu)) {
    const t = m[0];
    if (/^[,;:]$/.test(t)) tokens.push({ text: t, kind: "pause", pauseMs: 220 });
    else if (/^[.!?…]$/.test(t)) tokens.push({ text: t, kind: "pause", pauseMs: 380 });
    else tokens.push({ text: t, kind: "word" });
  }
  return tokens;
}

export function wordsOf(text: string): string[] {
  return tokenize(text)
    .filter((t) => t.kind === "word")
    .map((t) => t.text);
}

export type EstimatedTimings = {
  words: WordTiming[];
  phonemes: PhonemeCue[];
  visemes: VisemeCue[];
  durationMs: number;
};

export type EstimateOptions = {
  /** Speaking rate multiplier (1 = about 150 words per minute). */
  rate?: number;
  /** Words to lengthen slightly (stress). */
  emphasis?: string[];
  /** Stretch or compress the result to this duration (alignment on known audio). */
  totalMs?: number;
  /** Silence before the first word. */
  leadMs?: number;
};

const VOWEL_MS = 95;
const CONSONANT_MS = 65;
const WORD_GAP_MS = 25;

export function estimateTimings(text: string, options: EstimateOptions = {}): EstimatedTimings {
  const rate = Math.max(0.25, options.rate ?? 1);
  const emphasis = new Set((options.emphasis ?? []).map((w) => w.toLowerCase()));
  const words: WordTiming[] = [];
  const phonemes: PhonemeCue[] = [];
  const visemes: VisemeCue[] = [];
  let t = options.leadMs ?? 0;

  const pushViseme = (viseme: Viseme, start: number, end: number) => {
    const last = visemes[visemes.length - 1];
    if (last && last.viseme === viseme && Math.abs(last.end - start) < 1) last.end = end;
    else visemes.push({ viseme, start, end });
  };

  for (const token of tokenize(text)) {
    if (token.kind === "pause") {
      const end = t + (token.pauseMs ?? 0) / rate;
      pushViseme("sil", t, end);
      t = end;
      continue;
    }
    const units = unitsOf(token.text);
    const stretch = emphasis.has(token.text.toLowerCase()) ? 1.2 : 1;
    const start = t;
    for (const unit of units.length ? units : [V("ə", "E")]) {
      const d = ((unit.vowel ? VOWEL_MS : CONSONANT_MS) * stretch) / rate;
      phonemes.push({ phoneme: unit.phoneme, start: t, end: t + d });
      pushViseme(unit.viseme, t, t + d);
      t += d;
    }
    words.push({ word: token.text, start, end: t });
    const gapEnd = t + WORD_GAP_MS / rate;
    pushViseme("sil", t, gapEnd);
    t = gapEnd;
  }

  let durationMs = t;
  if (options.totalMs && durationMs > 0) {
    const k = options.totalMs / durationMs;
    for (const list of [words, phonemes, visemes] as { start: number; end: number }[][]) {
      for (const cue of list) {
        cue.start = Math.round(cue.start * k);
        cue.end = Math.round(cue.end * k);
      }
    }
    durationMs = options.totalMs;
  } else {
    for (const list of [words, phonemes, visemes] as { start: number; end: number }[][]) {
      for (const cue of list) {
        cue.start = Math.round(cue.start);
        cue.end = Math.round(cue.end);
      }
    }
    durationMs = Math.round(durationMs);
  }
  return { words, phonemes, visemes, durationMs };
}
