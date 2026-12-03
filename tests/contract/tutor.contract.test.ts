import { describe, expect, it } from "vitest";
import {
  TUTOR_RESPONSE_SCHEMA_VERSION,
  tutorResponseSchema,
} from "../../src/lib/ai/tutor-response.ts";
import type { GuardedTutorEvent } from "../../src/server/ai/guarded.ts";
import { adapterFor, rawAdapter } from "../../src/server/ai/registry.ts";
import { AiError, isAbortError } from "../../src/server/ai/types.ts";
import { collect, contractTargets, tutorRequest } from "../ai-helpers.ts";

// Contract of TutorLLM: a structured answer streamed segment by segment.

const QUESTIONS = [
  "Pouvez-vous m'expliquer le théorème de Pythagore ?",
  "C'est quoi la loi d'Ohm ?",
  "Comment je fais pour résoudre cet exercice ?",
];

function assemble(events: GuardedTutorEvent[]) {
  const segments = events.flatMap((e) => (e.type === "segment" ? [e.segment] : []));
  const done = events.at(-1);
  if (done?.type !== "done") throw new Error("pas de done");
  return {
    schema_version: TUTOR_RESPONSE_SCHEMA_VERSION,
    segments,
    check_understanding: done.check_understanding,
    global_emotion: done.global_emotion,
  };
}

for (const { name, configured } of contractTargets("tutor")) {
  describe.skipIf(!configured)(`TutorLLM « ${name} »`, () => {
    const tutor = () => adapterFor("tutor", name);

    it.each(QUESTIONS)(
      "diffuse des segments 0, 1, 2… puis un seul « done » : %s",
      async (question) => {
        const { events, error } = await collect(tutor().respond(tutorRequest(question)));
        expect(error).toBeNull();
        const segments = events.filter((e) => e.type === "segment");
        expect(segments.length).toBeGreaterThan(0);
        segments.forEach((e, i) => expect(e.index).toBe(i));
        expect(events.filter((e) => e.type === "done")).toHaveLength(1);
        expect(events.at(-1)?.type).toBe("done");
        expect(tutorResponseSchema.safeParse(assemble(events)).success).toBe(true);
      },
    );

    it("respecte maxSegments", async () => {
      const { events } = await collect(
        tutor().respond({ ...tutorRequest(QUESTIONS[0]), maxSegments: 2 }),
      );
      expect(events.filter((e) => e.type === "segment").length).toBeLessThanOrEqual(2);
      expect(events.at(-1)?.type).toBe("done");
    });

    it("ne cite que les extraits de cours fournis", async () => {
      const excerpts = [
        {
          docId: "doc-1",
          title: "Chapitre 3 — Géométrie",
          text: "Le théorème de Pythagore s'applique au triangle rectangle. Il relie ses côtés.",
          score: 0.9,
        },
      ];
      const { events, error } = await collect(
        tutor().respond(tutorRequest(QUESTIONS[0], { excerpts })),
      );
      expect(error).toBeNull();
      for (const e of events)
        if (e.type === "segment")
          for (const c of e.segment.citations) expect(c.doc_id).toBe("doc-1");
    });

    it("refuse une question vide (invalid_input)", async () => {
      const { error } = await collect(tutor().respond(tutorRequest("   ")));
      expect(error).toBeInstanceOf(AiError);
      expect((error as AiError).code).toBe("invalid_input");
    });

    it("s'arrête quand le signal est annulé en cours de réponse", async () => {
      const controller = new AbortController();
      const stream = rawAdapter("tutor", name).respond(tutorRequest(QUESTIONS[0]), {
        signal: controller.signal,
      });
      const iterator = stream[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.done).toBe(false);
      controller.abort();
      await expect(iterator.next()).rejects.toSatisfy(isAbortError);
    });
  });
}
