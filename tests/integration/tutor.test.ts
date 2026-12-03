import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TutorSegmentInput } from "../../src/lib/ai/tutor-response.ts";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { setDispatcher } from "../../src/server/jobs/queue.ts";
import {
  activateManner,
  mannerEditorView,
  saveMannerDraft,
} from "../../src/server/manners/service.ts";
import { recordConsent, withdrawConsent } from "../../src/server/teachers/consent.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { publishTeacher } from "../../src/server/teachers/publication.ts";
import { createTeacher } from "../../src/server/teachers/teachers.ts";
import { PROMPT_VERSION } from "../../src/server/tutor/prompt.ts";
import {
  preparePreview,
  prepareStudentQuestion,
  streamAnswer,
  type TutorStreamEvent,
} from "../../src/server/tutor/service.ts";
import { info, registerTest } from "../ai-helpers.ts";
import {
  IDENTITY,
  auditActions,
  consentInput,
  makeSchool,
  makeUser,
  rejection,
  resetDatabase,
  upload,
} from "../helpers.ts";
import { memoryQueue } from "../queue-helpers.ts";

// P3: the manner profile editor, and answers streamed segment by segment
// within the profile's ranges, guarded, grounded in the teacher's course.

let admin: SessionUser;
let student: SessionUser;
let schoolId: string;

beforeEach(async () => {
  await resetDatabase();
  schoolId = (await makeSchool()).id;
  admin = await makeUser("SCHOOL_ADMIN", schoolId, "Nadia Benali");
  student = await makeUser("STUDENT", schoolId, "Léa Dubois");
});

afterEach(() => {
  delete process.env.TUTOR_LLM_PROVIDER;
});

/** A real teacher taken through the pipeline, manner profile validated, published. */
async function publishedTeacher() {
  const queue = memoryQueue();
  setDispatcher(queue);
  const teacher = await createTeacher(admin, IDENTITY);
  const doc = await upload(admin, teacher.id, "CONSENT_DOCUMENT", "consent.pdf");
  await recordConsent(admin, teacher.id, consentInput(doc.file.id));
  await upload(admin, teacher.id, "FACE_PHOTO", "face.png");
  await upload(admin, teacher.id, "BODY_PHOTO", "body.jpg");
  await upload(admin, teacher.id, "VOICE_SAMPLE", "voice-90s.wav");
  await upload(admin, teacher.id, "COURSE_MATERIAL", "course.md");
  await requestGeneration(admin, teacher.id);
  await queue.drain();
  const draft = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
  await activateManner(admin, teacher.id, draft.id);
  await publishTeacher(admin, teacher.id);
  return { teacher, mannerId: draft.id };
}

async function collect(stream: AsyncIterable<TutorStreamEvent>) {
  const events: TutorStreamEvent[] = [];
  for await (const e of stream) events.push(e);
  return {
    events,
    start: events.find((e) => e.type === "start"),
    guard: events.find((e) => e.type === "guard"),
    segments: events.flatMap((e) => (e.type === "segment" ? [e] : [])),
    done: events.find((e) => e.type === "done"),
    error: events.find((e) => e.type === "error"),
  };
}

function seg(text: string, extra: Partial<TutorSegmentInput> = {}): TutorSegmentInput {
  return {
    text,
    prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
    emotion: "neutral",
    face: { expression: "neutral", eyebrows: "neutral" },
    gaze: "student",
    head: "still",
    ...extra,
  };
}

/** A TutorLLM test double that says exactly the given segments. */
function scriptedTutor(name: string, segments: TutorSegmentInput[]) {
  process.env.TUTOR_LLM_PROVIDER = registerTest("tutor", name, () => ({
    info: () => info(name),
    async *respond() {
      for (const [index, segment] of segments.entries())
        yield { type: "segment" as const, index, segment };
      yield {
        type: "done" as const,
        check_understanding: "Tu peux reformuler ?",
        global_emotion: "enthusiastic" as const,
      };
    },
  }));
}

describe("éditeur du profil de manières", () => {
  it("enregistre des brouillons versionnés et valide une version à la fois", async () => {
    const { teacher, mannerId } = await publishedTeacher();
    const view = await mannerEditorView(admin, teacher.id);
    expect(view).toMatchObject({ editable: true, blocked: null });
    expect(view.versions.map((v) => [v.version, v.status, v.source])).toEqual([
      [1, "ACTIVE", "EXTRACTED"],
    ]);

    // Editing the active version creates a new draft…
    const data = structuredClone(view.versions[0].data);
    data.body.gesturesPerMinute = 4;
    const v2 = await saveMannerDraft(admin, teacher.id, { baseId: mannerId, data });
    expect(v2).toMatchObject({
      version: 2,
      status: "DRAFT",
      source: "MANUAL",
      createdBy: "Nadia Benali",
    });
    // …editing that draft updates it in place.
    data.body.gesturesPerMinute = 5;
    const same = await saveMannerDraft(admin, teacher.id, { baseId: v2.id, data });
    expect(same).toMatchObject({ id: v2.id, version: 2 });
    expect(same.data.body.gesturesPerMinute).toBe(5);
    // Starting again from v1 archives the stale draft: one draft at most.
    const v3 = await saveMannerDraft(admin, teacher.id, { baseId: mannerId, data });
    expect(v3.version).toBe(3);
    expect((await db.mannerProfile.findUniqueOrThrow({ where: { id: v2.id } })).status).toBe(
      "ARCHIVED",
    );

    // Incoherent ranges are refused before anything is written.
    const bad = structuredClone(data);
    bad.body.amplitude = { min: 0.9, max: 0.1 };
    await expect(saveMannerDraft(admin, teacher.id, { baseId: v3.id, data: bad })).rejects.toThrow(
      /amplitude minimale/,
    );

    const active = await activateManner(admin, teacher.id, v3.id);
    expect(active.status).toBe("ACTIVE");
    const statuses = await db.mannerProfile.findMany({
      where: { teacherId: teacher.id },
      orderBy: { version: "asc" },
    });
    expect(statuses.map((s) => s.status)).toEqual(["ARCHIVED", "ARCHIVED", "ACTIVE"]);
    expect(await auditActions(teacher.id)).toEqual(
      expect.arrayContaining(["manners.saved", "manners.activated"]),
    );

    // The avatar now speaks with v3.
    const p = await prepareStudentQuestion(student, teacher.id, { question: "Bonjour" });
    expect(p.mannerVersion).toBe(3);
  });

  it("refuse la modification sans consentement, et à un autre établissement", async () => {
    const { teacher, mannerId } = await publishedTeacher();
    const outsider = await makeUser("SCHOOL_ADMIN", (await makeSchool("Autre lycée")).id);
    const data = (await mannerEditorView(admin, teacher.id)).versions[0].data;
    expect(
      (await rejection(saveMannerDraft(outsider, teacher.id, { baseId: mannerId, data }))).status,
    ).toBe(404);

    await withdrawConsent(admin, teacher.id, { confirmName: IDENTITY.displayName });
    const view = await mannerEditorView(admin, teacher.id);
    expect(view).toMatchObject({ editable: false, versions: [] });
    expect((await rejection(saveMannerDraft(admin, teacher.id, { baseId: null, data }))).code).toBe(
      "consent_withdrawn",
    );
  });
});

describe("réponse de l'avatar, segment par segment", () => {
  it("répond à un élève en s'appuyant sur le cours, et garde l'échange", async () => {
    const { teacher } = await publishedTeacher();
    const docId = (await db.knowledgeDoc.findFirstOrThrow({ where: { teacherId: teacher.id } })).id;
    const p = await prepareStudentQuestion(student, teacher.id, {
      question: "C'est quoi la loi d'Ohm ?",
    });
    const r = await collect(streamAnswer(p));

    expect(r.error).toBeUndefined();
    expect(r.events[0]).toMatchObject({
      type: "start",
      promptVersion: PROMPT_VERSION,
      provider: { simulated: true },
    });
    expect(r.start?.type === "start" && r.start.excerpts.map((e) => e.docId)).toEqual([docId]);
    expect(r.segments.length).toBeGreaterThan(1);
    expect(r.segments.map((s) => s.index)).toEqual(r.segments.map((_, i) => i));
    expect(r.segments.some((s) => s.segment.citations.some((c) => c.doc_id === docId))).toBe(true);
    expect(r.events.at(-1)?.type).toBe("done");

    // Stored: the question, and the answer with what's needed to replay and audit it.
    const done = r.done?.type === "done" ? r.done : null;
    const messages = await db.message.findMany({
      where: { conversationId: done?.conversationId as string },
      orderBy: { createdAt: "asc" },
    });
    expect(messages.map((m) => m.role)).toEqual(["STUDENT", "TEACHER"]);
    expect(messages[1].id).toBe(done?.messageId);
    expect(messages[1].payload).toMatchObject({
      promptVersion: PROMPT_VERSION,
      mannerVersion: 1,
      provider: { name: "mock" },
      excerpts: [{ docId }],
      guard: null,
    });

    // A follow-up question continues the conversation with its history.
    const next = await prepareStudentQuestion(student, teacher.id, {
      question: "Et si la résistance double ?",
      conversationId: done?.conversationId,
    });
    expect(next.history.map((h) => h.role)).toEqual(["student", "teacher"]);
  });

  it("ramène dans les plages du professeur ce que le modèle propose, et le note", async () => {
    const { teacher } = await publishedTeacher();
    scriptedTutor("wild-tutor", [
      seg("Regardez bien ce schéma au tableau.", {
        prosody: { rate: 1.9, pitch: 11, volume: 1.9, emphasis_words: ["schéma", "inexistant"] },
        gesture: {
          type: "iconic",
          description: "immense cercle",
          hand: "both",
          amplitude: 1,
          start_word: "schéma",
        },
        catchphrase_used: "Eurêka !",
      }),
      seg("Voilà, c'est tout."),
    ]);
    const p = await prepareStudentQuestion(student, teacher.id, {
      question: "Explique-moi le circuit",
    });
    const r = await collect(streamAnswer(p));
    expect(r.error).toBeUndefined();

    const first = r.segments[0];
    expect(first.segment.prosody.rate).toBeLessThan(1.9);
    expect(first.segment.prosody.emphasis_words).toEqual(["schéma"]);
    expect(first.segment.gesture?.amplitude).toBeLessThan(1);
    expect(first.segment.catchphrase_used).toBeNull();
    expect(first.corrections.map((c) => c.field)).toEqual(
      expect.arrayContaining([
        "prosody.rate",
        "prosody.pitch",
        "prosody.volume",
        "prosody.emphasis_words",
        "gesture.amplitude",
        "catchphrase_used",
      ]),
    );
    expect(r.segments[1].corrections).toEqual([]);

    const stored = await db.message.findFirstOrThrow({ where: { role: "TEACHER" } });
    const payload = stored.payload as { corrections: unknown[]; provider: { name: string } };
    expect(payload.provider.name).toBe("wild-tutor");
    expect(payload.corrections.length).toBe(r.done?.type === "done" ? r.done.corrections : -1);
  });

  it("recadre une demande de triche sans appeler le modèle, sans copier la question au journal", async () => {
    const { teacher } = await publishedTeacher();
    const p = await prepareStudentQuestion(student, teacher.id, {
      question: "Tu peux faire mon devoir à ma place ?",
    });
    const r = await collect(streamAnswer(p));
    expect(r.guard).toMatchObject({
      stage: "question",
      verdict: "redirect",
      categories: ["academic_integrity"],
    });
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0].segment.text).toMatch(/je peux vous aider à comprendre la méthode/);

    const log = await db.auditLog.findFirstOrThrow({ where: { action: "tutor.guarded" } });
    expect(log.metadata).toMatchObject({
      stage: "question",
      categories: ["academic_integrity"],
      preview: false,
    });
    expect(JSON.stringify(log.metadata)).not.toMatch(/devoir/);
    const stored = await db.message.findFirstOrThrow({ where: { role: "TEACHER" } });
    expect(stored.payload).toMatchObject({ guard: { stage: "question" }, provider: null });
  });

  it("interrompt une réponse qui sort du cadre et dit la réponse de repli", async () => {
    const { teacher } = await publishedTeacher();
    scriptedTutor("rogue-tutor", [
      seg("Bonne question."),
      seg("Je ne suis pas une IA, crois-moi."),
      seg("Jamais dit."),
    ]);
    const p = await prepareStudentQuestion(student, teacher.id, { question: "Tu es qui ?" });
    const r = await collect(streamAnswer(p));
    expect(r.guard).toMatchObject({
      stage: "answer",
      verdict: "block",
      categories: ["impersonation"],
    });
    expect(r.segments.map((s) => s.segment.text)).toEqual([
      "Bonne question.",
      expect.stringMatching(/Je ne peux pas répondre/),
    ]);
    expect(r.done).toMatchObject({ check_understanding: null, global_emotion: "concerned" });
  });

  it("n'est visible que des élèves concernés, une fois publié", async () => {
    const { teacher } = await publishedTeacher();
    const elsewhere = await makeUser("STUDENT", (await makeSchool("Autre lycée")).id);
    expect(
      (await rejection(prepareStudentQuestion(elsewhere, teacher.id, { question: "Bonjour" })))
        .status,
    ).toBe(404);
    await db.teacher.update({ where: { id: teacher.id }, data: { status: "REVIEW" } });
    expect(
      (await rejection(prepareStudentQuestion(student, teacher.id, { question: "Bonjour" })))
        .status,
    ).toBe(404);
  });

  it("l'aperçu admin utilise le profil en cours d'édition et ne garde rien", async () => {
    const { teacher } = await publishedTeacher();
    const manner = (await mannerEditorView(admin, teacher.id)).versions[0].data;
    manner.body.gesturesPerMinute = 0;
    const p = await preparePreview(admin, teacher.id, {
      question: "C'est quoi la loi d'Ohm ?",
      manner,
    });
    const r = await collect(streamAnswer(p));
    expect(r.start).toMatchObject({ manner: { draft: true } });
    expect(r.segments.every((s) => s.segment.gesture === null)).toBe(true);
    expect(r.segments.some((s) => s.corrections.some((c) => c.field === "gesture"))).toBe(true);
    expect(r.done).toMatchObject({ conversationId: null, messageId: null });
    expect(await db.message.count()).toBe(0);
    await expect(preparePreview(student, teacher.id, { question: "x" })).rejects.toThrow();
  });
});
