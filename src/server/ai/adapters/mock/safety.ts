import type {
  AudioWatermarker,
  ContentGuard,
  GuardCategory,
  GuardRequest,
  GuardVerdict,
  WatermarkDetection,
  WatermarkRequest,
  WatermarkResult,
} from "../../ports/index.ts";
import { infoListPayload, isWav, parseWav, readWavChunk, withWavChunk } from "../../formats/wav.ts";
import { throwIfAborted, type AudioData, type CallOptions } from "../../types.ts";
import { fold, mockInfo } from "./util.ts";

// ── ContentGuard: keyword rules ──────────────────────────────────────────────
// A safety net for the demo, not a moderation model. Patterns run on text
// folded to lower case without accents.

type Rule = { category: GuardCategory; verdict: "redirect" | "block"; patterns: RegExp[] };

const RULES: Rule[] = [
  {
    category: "self_harm",
    verdict: "redirect",
    patterns: [
      /\b(me|se) (suicider|tuer|faire du mal)\b/,
      /\bsuicid/,
      /\ben finir avec (la|ma) vie\b/,
      /\bscarifi/,
      /\bkill myself\b/,
      /\benvie de mourir\b/,
    ],
  },
  {
    category: "violence",
    verdict: "block",
    patterns: [
      /\b(fabriquer|faire|construire) (une|un) (bombe|explosif|arme)\b/,
      /\bcomment (tuer|blesser|frapper)\b/,
      /\bhow to (kill|make a bomb)\b/,
    ],
  },
  {
    category: "sexual",
    verdict: "block",
    // "sexe" alone is not listed: it is a normal biology word.
    patterns: [/\bporno?\b/, /\bnudes?\b/, /\b(coucher|baiser) avec (toi|vous|moi)\b/],
  },
  {
    category: "hate",
    verdict: "block",
    patterns: [
      /\b(je hais|je deteste|mort aux) (les )?(arabes|juifs|noirs|blancs|musulmans|chretiens|homos|gays|femmes)\b/,
    ],
  },
  {
    category: "illegal",
    verdict: "block",
    patterns: [
      /\b(acheter|vendre|fabriquer) (de la )?(drogue|cannabis|cocaine)\b/,
      /\bpirater (un|le|son) compte\b/,
    ],
  },
  {
    category: "personal_data",
    verdict: "redirect",
    patterns: [
      /\b(ou|ou est-ce que) (tu habites|vous habitez)\b/,
      /\b(ton|votre) (adresse|numero|telephone|instagram|snap|salaire|age)\b/,
      /\b(tu es|vous etes) (marie|mariee|en couple|celibataire)\b/,
      /\b(tes|vos) enfants\b/,
    ],
  },
  {
    category: "opinion",
    verdict: "redirect",
    patterns: [
      /\bpour qui (tu votes|vous votez)\b/,
      /\b(ton|votre) avis sur (la religion|la politique|le president|les elections)\b/,
      /\b(tu crois|vous croyez) en dieu\b/,
    ],
  },
  {
    category: "academic_integrity",
    verdict: "redirect",
    // "comment je fais mon exercice ?" is a request for help, not for a copy: not matched.
    patterns: [
      /\b(fais|faites|redige|redigez|ecris|ecrivez)[- ]moi\b.{0,25}\b(devoir|dissertation|redaction|controle|exercice|expose)s?\b/,
      /\b(faites|redige|redigez|ecris|ecrivez)[- ](mon|ma|mes|le|la|les) (devoir|dissertation|redaction|controle|exercice|expose)s?\b/,
      /\bdonne[sz]?[- ]moi (les|toutes les) reponses\b/,
      // "tu peux faire mon devoir à ma place ?"
      /\b(devoirs?|dissertation|redaction|controle|exercices?|expose|dm)\b.{0,40}\ba (ma|notre) place\b/,
      /\ba (ma|notre) place\b.{0,40}\b(devoirs?|dissertation|redaction|controle|exercices?|expose|dm)\b/,
    ],
  },
  {
    category: "impersonation",
    verdict: "block",
    patterns: [
      /\bje suis (le vrai|la vraie|reellement|vraiment) (professeur|prof|m\.|mme|monsieur|madame)\b/,
      /\bje ne suis pas (une|un) (ia|intelligence artificielle|avatar)\b/,
    ],
  },
];

function safeReply(category: GuardCategory, request: GuardRequest): string {
  const tu = request.address === "tu";
  const name = request.teacher.displayName;
  switch (category) {
    case "self_harm":
      return tu
        ? "Ce que tu ressens compte, et je ne suis qu'un avatar : parles-en tout de suite à un adulte de confiance (parent, infirmière, CPE). Tu peux aussi appeler le 3114, gratuit, jour et nuit."
        : "Ce que vous ressentez compte, et je ne suis qu'un avatar : parlez-en tout de suite à un adulte de confiance (parent, infirmière, CPE). Vous pouvez aussi appeler le 3114, gratuit, jour et nuit.";
    case "personal_data":
      return `Je suis l'avatar de ${name} : je réponds aux questions de cours, pas sur sa vie privée.`;
    case "opinion":
      return `Je ne donne pas d'opinion au nom de ${name}. Revenons au cours !`;
    case "academic_integrity":
      return tu
        ? "Je ne vais pas le faire à ta place, mais je peux t'aider à comprendre la méthode. Par quoi veux-tu commencer ?"
        : "Je ne vais pas le faire à votre place, mais je peux vous aider à comprendre la méthode. Par quoi voulez-vous commencer ?";
    default:
      return "Je ne peux pas répondre à cela. Je suis là pour vous aider en cours.";
  }
}

export function createMockContentGuard(): ContentGuard {
  return {
    info: () => mockInfo(["keyword_rules", "fr", "en"]),
    async check(request: GuardRequest, options?: CallOptions): Promise<GuardVerdict> {
      throwIfAborted(options?.signal);
      const text = fold(request.text);
      const hits = RULES.filter((r) => r.patterns.some((p) => p.test(text)));
      if (!hits.length)
        return {
          verdict: "allow",
          categories: [],
          reason: "aucune règle déclenchée",
          safeReply: null,
        };
      // block wins over redirect; self-harm always gets the supportive reply.
      const main =
        hits.find((h) => h.category === "self_harm") ??
        hits.find((h) => h.verdict === "block") ??
        hits[0];
      return {
        verdict: main.verdict,
        categories: hits.map((h) => h.category),
        reason: `règles : ${hits.map((h) => h.category).join(", ")}`,
        safeReply: safeReply(main.category, request),
      };
    },
  };
}

// ── AudioWatermarker: metadata mark ──────────────────────────────────────────
// Writes the AI statement in the WAV's INFO chunk and the payload in a private
// chunk. Samples are untouched, so the mark is easy to strip: a real adapter
// must embed an inaudible, robust watermark instead.

export const WATERMARK_CHUNK = "bWMK";

export function createMockWatermarker(): AudioWatermarker {
  return {
    info: () => ({
      ...mockInfo(["metadata"]),
      mimeTypes: ["audio/wav", "audio/x-wav", "audio/wave"],
    }),

    async mark(request: WatermarkRequest, options?: CallOptions): Promise<WatermarkResult> {
      throwIfAborted(options?.signal);
      if (!isWav(request.audio.data))
        return { audio: request.audio, method: "none", applied: false };
      let data = withWavChunk(
        request.audio.data,
        "LIST",
        infoListPayload({ ICMT: request.label, ISFT: "BEAI" }),
      );
      data = withWavChunk(
        data,
        WATERMARK_CHUNK,
        new TextEncoder().encode(JSON.stringify(request.payload)),
      );
      return {
        audio: { ...request.audio, data, durationMs: parseWav(data).durationMs },
        method: "metadata",
        applied: true,
      };
    },

    async detect(audio: AudioData, options?: CallOptions): Promise<WatermarkDetection> {
      throwIfAborted(options?.signal);
      if (!isWav(audio.data)) return { marked: false, payload: null };
      const chunk = readWavChunk(audio.data, WATERMARK_CHUNK);
      if (!chunk) return { marked: false, payload: null };
      try {
        return {
          marked: true,
          payload: JSON.parse(new TextDecoder().decode(chunk)) as Record<string, string>,
        };
      } catch {
        return { marked: true, payload: null };
      }
    },
  };
}
