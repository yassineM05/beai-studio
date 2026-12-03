import type { TutorSegmentInput } from "../../../../lib/ai/tutor-response.ts";
import type { TutorEvent, TutorLLM, TutorRequest } from "../../ports/index.ts";
import { AiError, sleep, throwIfAborted, type CallOptions } from "../../types.ts";
import { historicalScript } from "./historical-scripts.ts";
import { addressed, pickScript } from "./tutor-scripts.ts";
import { fold, mockInfo } from "./util.ts";

/**
 * Demonstration TutorLLM: picks a pre-written answer from the question's
 * keywords, adapts it to the context (form of address, catchphrase, course
 * excerpt, modern note for historical figures) and streams it segment by
 * segment with a delay, like a real model would.
 */
export function createMockTutor(config: { segmentDelayMs: number }): TutorLLM {
  return {
    info: () => mockInfo(["streaming", "structured_output", "fr"]),
    respond: (request, options) => stream(request, config.segmentDelayMs, options),
  };
}

function firstSentence(text: string): string {
  // Markdown headings are titles, not something to quote.
  const body = text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join(" ");
  const sentence =
    (body.trim() ? body : text.replace(/^\s*#+\s*/gm, ""))
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.!?])\s/)[0] ?? "";
  return sentence.length > 200 ? `${sentence.slice(0, 197)}…` : sentence;
}

async function* stream(
  request: TutorRequest,
  delayMs: number,
  options?: CallOptions,
): AsyncGenerator<TutorEvent> {
  const signal = options?.signal;
  throwIfAborted(signal);
  if (!request.question.trim()) throw new AiError("invalid_input", "Question vide.");

  const { manner, excerpts, teacher } = request.context;
  const address = manner.verbal.address;
  const question = fold(request.question);
  const historical = teacher.kind === "HISTORICAL";
  const script = historical
    ? historicalScript(pickScript(question), question, {
        foldedName: fold(teacher.displayName),
        deathYear: teacher.deathYear ?? null,
      })
    : pickScript(question);
  const segments: TutorSegmentInput[] = script.segments.map((s) => ({
    ...structuredClone(s),
    text: addressed(s.text, address),
  }));

  const top = excerpts[0];
  if (top) {
    const quote = firstSentence(top.text);
    segments.splice(1, 0, {
      text: historical
        ? addressed(`Le cours de {ta|votre} classe le dit ainsi : ${quote}`, address)
        : `D'après ${top.title} : ${quote}`,
      prosody: { rate: 0.95, pitch: 0, volume: 1, emphasis_words: [] },
      pause_after_ms: 400,
      emotion: "thoughtful",
      face: { expression: "neutral", eyebrows: "neutral", blink_rate_modifier: 0.9 },
      gaze: "board",
      head: "still",
      gesture: {
        type: "deictic",
        description: "montre le support de cours",
        hand: "dominant",
        amplitude: 0.4,
        start_word: historical ? "cours" : "D'après",
      },
      // The document's title without its file extension, as a heading on the board.
      board_action: { type: "highlight", content: top.title.replace(/\.[a-z0-9]{1,5}$/i, ""), format: "text" },
      citations: [{ doc_id: top.docId, quote }],
    });
  }

  const catchphrase = manner.verbal.catchphrases[0];
  const last = segments[segments.length - 1];
  if (catchphrase) {
    last.text = `${last.text} ${catchphrase}`;
    last.catchphrase_used = catchphrase;
  }
  // A historical figure's answer always says what has changed since, once.
  if (historical && script.modernNote && !segments.some((s) => s.modern_note)) {
    last.modern_note = script.modernNote;
  }

  const count = Math.max(1, Math.min(request.maxSegments, segments.length));
  for (let index = 0; index < count; index++) {
    // The first segment takes longer, like a model's time to first token.
    await sleep(index === 0 ? delayMs * 1.5 : delayMs, signal);
    yield { type: "segment", index, segment: segments[index] };
  }
  await sleep(delayMs / 3, signal);
  const words = (s: string) => s.split(/\s+/).length;
  yield {
    type: "done",
    check_understanding: addressed(script.check, address),
    global_emotion: script.emotion,
    usage: {
      inputTokens: Math.round((words(request.system) + words(request.question)) * 1.3),
      outputTokens: Math.round(
        segments.slice(0, count).reduce((n, s) => n + words(s.text), 0) * 1.3 * 4,
      ),
    },
  };
}
