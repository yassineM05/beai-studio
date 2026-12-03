import { readdir } from "node:fs/promises";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockVoiceProvider, MOCK_TEXT_CHUNK } from "../../src/server/ai/adapters/mock/voice.ts";
import { WATERMARK_CHUNK } from "../../src/server/ai/adapters/mock/safety.ts";
import { encodeWav, readWavChunk } from "../../src/server/ai/formats/wav.ts";
import { ai } from "../../src/server/ai/registry.ts";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { setDispatcher } from "../../src/server/jobs/queue.ts";
import { activateManner } from "../../src/server/manners/service.ts";
import { tempDir } from "../../src/server/storage/blob-store.ts";
import { recordConsent, withdrawConsent } from "../../src/server/teachers/consent.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { publishTeacher } from "../../src/server/teachers/publication.ts";
import { createTeacher } from "../../src/server/teachers/teachers.ts";
import { chooseLibraryVoice } from "../../src/server/teachers/voice.ts";
import {
  classroomView,
  conversationMessages,
  deleteConversation,
  greeting,
  listConversations,
  loadReplay,
  streamReplay,
  transcribeQuestion,
  type ReplayEvent,
} from "../../src/server/tutor/classroom.ts";
import { prepareStudentQuestion, streamAnswer, type TutorStreamEvent } from "../../src/server/tutor/service.ts";
import { info, registerTest } from "../ai-helpers.ts";
import { HISTORICAL_IDENTITY, IDENTITY, consentInput, makeSchool, makeUser, rejection, resetDatabase, upload } from "../helpers.ts";
import { memoryQueue } from "../queue-helpers.ts";

// P4: the classroom's server side. Each answer segment arrives with its
// watermarked speech and viseme timings; greeting, replay, spoken questions
// and history per teacher.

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
  delete process.env.VOICE_PROVIDER;
});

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
  return teacher;
}

async function historicalFigure() {
  const queue = memoryQueue();
  setDispatcher(queue);
  const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
  await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
  await requestGeneration(admin, teacher.id);
  await queue.drain();
  const manner = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
  await activateManner(admin, teacher.id, manner.id);
  await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-grave" });
  await publishTeacher(admin, teacher.id);
  return teacher;
}

async function events<T>(stream: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const e of stream) out.push(e);
  return out;
}

const segmentsOf = (list: TutorStreamEvent[]) => list.flatMap((e) => (e.type === "segment" ? [e] : []));
const bytes = (base64: string) => new Uint8Array(Buffer.from(base64, "base64"));

function body(data: Uint8Array): ReadableStream<Uint8Array> {
  return Readable.toWeb(Readable.from([Buffer.from(data)])) as ReadableStream<Uint8Array>;
}

async function tempFiles(): Promise<string[]> {
  return readdir(tempDir()).catch(() => []);
}

describe("réponse parlée", () => {
  it("chaque segment arrive avec son audio marqué IA, ses mots et ses visèmes, dans la voix clonée", async () => {
    const teacher = await publishedTeacher();
    const list = await events(
      streamAnswer(await prepareStudentQuestion(student, teacher.id, { question: "C'est quoi une force ?" })),
    );
    const start = list.find((e) => e.type === "start");
    expect(start).toMatchObject({ voice: { kind: "cloned", provider: "mock", simulated: true } });

    const segments = segmentsOf(list);
    expect(segments.length).toBeGreaterThan(0);
    for (const { segment, speech } of segments) {
      expect(speech).not.toBeNull();
      const audio = bytes(speech!.audio);
      expect(speech!.mimeType).toBe("audio/wav");
      expect(speech!.watermarked).toBe(true);
      // The watermark is in the file itself…
      expect(readWavChunk(audio, WATERMARK_CHUNK)).not.toBeNull();
      expect(await ai().watermark.detect({ data: audio, mimeType: "audio/wav", durationMs: speech!.durationMs })).toMatchObject({
        marked: true,
        payload: { generator: "BEAI", teacher: teacher.id, voice: "cloned" },
      });
      // …and the audio says the segment's text (the mock voice embeds it).
      const said = JSON.parse(new TextDecoder().decode(readWavChunk(audio, MOCK_TEXT_CHUNK)!)) as { text: string };
      expect(said.text).toBe(segment.text);
      // Timings fit inside the audio.
      expect(speech!.visemes.length).toBeGreaterThan(0);
      expect(speech!.words.length).toBeGreaterThan(0);
      expect(speech!.visemes.at(-1)!.end).toBeLessThanOrEqual(speech!.durationMs + 50);
      expect(speech!.words.map((w) => w.word).join(" ")).toContain(segment.text.split(/\s+/)[0].replace(/[^\p{L}\p{N}'’-]/gu, ""));
    }
    // Audio is never stored with the answer.
    const message = await db.message.findFirstOrThrow({ where: { role: "TEACHER" } });
    expect(JSON.stringify(message.payload)).not.toContain("audio");
  });

  it("sans consentement pour la voix, une voix de synthèse générique la remplace", async () => {
    const teacher = await publishedTeacher();
    await db.consentRecord.updateMany({ where: { teacherId: teacher.id }, data: { scopes: ["FACE", "MANNERS", "COURSE_MATERIALS"] } });
    const list = await events(streamAnswer(await prepareStudentQuestion(student, teacher.id, { question: "Une force ?" })));
    expect(list.find((e) => e.type === "start")).toMatchObject({ voice: { kind: "fallback" } });
    expect(segmentsOf(list)[0].speech).not.toBeNull();
  });

  it("une voix clonée chez un autre fournisseur n'est pas utilisée", async () => {
    const teacher = await publishedTeacher();
    await db.voiceProfile.updateMany({ where: { teacherId: teacher.id }, data: { provider: "autre" } });
    const list = await events(streamAnswer(await prepareStudentQuestion(student, teacher.id, { question: "Une force ?" })));
    expect(list.find((e) => e.type === "start")).toMatchObject({ voice: { kind: "fallback" } });
  });

  it("si la synthèse échoue, la réponse écrite continue sans voix", async () => {
    const teacher = await publishedTeacher();
    process.env.VOICE_PROVIDER = registerTest("voice", "voix-en-panne", () => ({
      info: () => info("voix-en-panne"),
      listVoices: async () => [{ id: "v1", label: "Voix", description: "", gender: "neutral" as const, languages: ["fr"] }],
      synthesize: async () => {
        throw new Error("service hors ligne");
      },
    }));
    const list = await events(streamAnswer(await prepareStudentQuestion(student, teacher.id, { question: "Une force ?" })));
    const segments = segmentsOf(list);
    expect(segments.length).toBeGreaterThan(0);
    expect(segments.every((s) => s.speech === null)).toBe(true);
    expect(segments[0].speechError).toBeTruthy();
    expect(list.at(-1)).toMatchObject({ type: "done" });
  });

  it("speech: false donne une réponse écrite seulement", async () => {
    const teacher = await publishedTeacher();
    const list = await events(
      streamAnswer(await prepareStudentQuestion(student, teacher.id, { question: "Une force ?", speech: false })),
    );
    expect(list.find((e) => e.type === "start")).toMatchObject({ voice: null });
    expect(segmentsOf(list).every((s) => s.speech === null && !s.speechError)).toBe(true);
  });
});

describe("salle de classe", () => {
  it("donne au navigateur l'avatar, le profil de manières et les adaptateurs simulés", async () => {
    const teacher = await publishedTeacher();
    const view = await classroomView(student, teacher.id);
    expect(view.teacher).toMatchObject({ id: teacher.id, kind: "REAL", name: "Mme Claire Martin", language: "fr" });
    expect(view.avatarFileId).toBeTruthy();
    expect(view.manner.face.blink.perMinute).toBeGreaterThan(0);
    expect(view.simulated).toEqual({ tutor: true, voice: true, stt: true });
  });

  it("annonce au début de la séance qu'il s'agit d'un avatar IA", async () => {
    const teacher = await publishedTeacher();
    const hello = await greeting(student, teacher.id);
    expect(hello.segment.text).toMatch(/^Bonjour ! Je suis l'avatar IA de Mme Claire Martin, créé avec son accord\./);
    expect(hello.segment.text).toMatch(/intelligence artificielle/);
    expect(hello.speech?.watermarked).toBe(true);
    expect(hello.voice?.kind).toBe("cloned");

    const pythagore = await historicalFigure();
    const intro = await greeting(student, pythagore.id);
    expect(intro.segment.text).toMatch(/personnage reconstitué par une intelligence artificielle d'après ce que l'on sait de Pythagore/);
    // The library voice the admin chose (P5).
    expect(intro.voice).toMatchObject({ kind: "library", voiceId: "mock-grave" });
    expect(intro.speech).not.toBeNull();
  });

  it("n'ouvre pas la salle d'un avatar dépublié, d'une autre école ou au consentement retiré", async () => {
    const teacher = await publishedTeacher();
    const other = await makeUser("STUDENT", (await makeSchool("Autre lycée")).id);
    expect((await rejection(classroomView(other, teacher.id))).status).toBe(404);
    expect((await rejection(greeting(other, teacher.id))).status).toBe(404);

    await withdrawConsent(admin, teacher.id, { confirmName: "Claire Martin" });
    expect((await rejection(classroomView(student, teacher.id))).status).toBeGreaterThanOrEqual(404);
  });
});

describe("historique et réécoute", () => {
  async function askTwice(teacherId: string) {
    const first = await events(streamAnswer(await prepareStudentQuestion(student, teacherId, { question: "C'est quoi une force ?" })));
    const done = first.find((e) => e.type === "done") as Extract<TutorStreamEvent, { type: "done" }>;
    await events(
      streamAnswer(
        await prepareStudentQuestion(student, teacherId, { question: "Et le poids ?", conversationId: done.conversationId, speech: false }),
      ),
    );
    return { conversationId: done.conversationId!, messageId: done.messageId!, first };
  }

  it("garde les conversations par professeur et les relit dans l'ordre", async () => {
    const teacher = await publishedTeacher();
    const { conversationId } = await askTwice(teacher.id);
    const list = await listConversations(student, teacher.id);
    expect(list).toEqual([expect.objectContaining({ id: conversationId, title: "C'est quoi une force ?", messages: 4 })]);

    const conversation = await conversationMessages(student, conversationId);
    expect(conversation.messages.map((m) => m.role)).toEqual(["student", "teacher", "student", "teacher"]);
    const answer = conversation.messages[1];
    expect(answer.role === "teacher" && answer.segments.length).toBeGreaterThan(0);

    // Another student sees nothing of it.
    const classmate = await makeUser("STUDENT", schoolId);
    expect(await listConversations(classmate, teacher.id)).toEqual([]);
    expect((await rejection(conversationMessages(classmate, conversationId))).status).toBe(404);
    expect((await rejection(deleteConversation(classmate, conversationId))).status).toBe(404);

    await deleteConversation(student, conversationId);
    expect(await listConversations(student, teacher.id)).toEqual([]);
    expect(await db.message.count()).toBe(0);
  });

  it("réécoute une réponse : mêmes segments, voix synthétisée à nouveau", async () => {
    const teacher = await publishedTeacher();
    const { messageId, first } = await askTwice(teacher.id);
    const replay = await events<ReplayEvent>(streamReplay(await loadReplay(student, messageId)));
    expect(replay[0]).toMatchObject({ type: "start", messageId, voice: { kind: "cloned" } });
    const said = replay.flatMap((e) => (e.type === "segment" ? [e] : []));
    const original = segmentsOf(first);
    expect(said.map((s) => s.segment.text)).toEqual(original.map((s) => s.segment.text));
    expect(said.every((s) => s.speech?.watermarked)).toBe(true);
    expect(said[0].speech!.visemes).toEqual(original[0].speech!.visemes);
    expect(replay.at(-1)).toEqual({ type: "done" });

    // Only the student who asked; never once the avatar is withdrawn.
    const classmate = await makeUser("STUDENT", schoolId);
    expect((await rejection(loadReplay(classmate, messageId))).status).toBe(404);
    await withdrawConsent(admin, teacher.id, { confirmName: "Claire Martin" });
    expect((await rejection(loadReplay(student, messageId))).status).toBeGreaterThanOrEqual(404);
  });
});

describe("question orale", () => {
  it("transcrit l'enregistrement puis l'efface", async () => {
    const teacher = await publishedTeacher();
    // The mock voice embeds its text: the mock recognizer reads it back.
    const recording = await createMockVoiceProvider().synthesize({
      voiceId: "mock-medium",
      text: "Pourquoi la Lune ne tombe-t-elle pas ?",
      language: "fr",
      prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
    });
    const before = await tempFiles();
    const result = await transcribeQuestion(student, teacher.id, body(recording.audio.data));
    expect(result).toMatchObject({ text: "Pourquoi la Lune ne tombe-t-elle pas ?", language: "fr", simulated: true, confidence: 0.99 });
    expect(result.durationMs).toBeGreaterThan(1000);
    expect(await tempFiles()).toEqual(before);
  });

  it("un enregistrement quelconque donne la question type, avec une confiance basse", async () => {
    const teacher = await publishedTeacher();
    const silence = encodeWav(new Int16Array(16_000 * 2), 16_000);
    const result = await transcribeQuestion(student, teacher.id, body(silence));
    expect(result.text).toBe("Pouvez-vous m'expliquer à nouveau la dernière notion ?");
    expect(result.confidence).toBe(0.5);
  });

  it("refuse ce qui n'est pas de l'audio, un enregistrement trop long ou trop lourd", async () => {
    const teacher = await publishedTeacher();
    const before = await tempFiles();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(0)]);
    expect(await rejection(transcribeQuestion(student, teacher.id, body(png)))).toMatchObject({ code: "unsupported_format" });

    const long = encodeWav(new Int16Array(8_000 * 62), 8_000);
    expect(await rejection(transcribeQuestion(student, teacher.id, body(long)))).toMatchObject({ code: "too_long" });

    const heavy = encodeWav(new Int16Array(48_000 * 59 * 2), 48_000);
    expect(await rejection(transcribeQuestion(student, teacher.id, body(heavy)))).toMatchObject({ code: "too_large" });

    expect((await rejection(transcribeQuestion(student, teacher.id, null))).code).toBe("empty");
    expect(await tempFiles()).toEqual(before);
  });
});
