import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { setDispatcher } from "../../src/server/jobs/queue.ts";
import { activateManner, saveMannerDraft } from "../../src/server/manners/service.ts";
import { listNotifications } from "../../src/server/notifications.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { publicationChecks, publishTeacher } from "../../src/server/teachers/publication.ts";
import { createTeacher, updateTeacher } from "../../src/server/teachers/teachers.ts";
import { teacherDetailView } from "../../src/server/teachers/view.ts";
import { chooseLibraryVoice, previewLibraryVoice, voiceChoiceView } from "../../src/server/teachers/voice.ts";
import { classroomView, greeting } from "../../src/server/tutor/classroom.ts";
import { prepareStudentQuestion, streamAnswer, type TutorStreamEvent } from "../../src/server/tutor/service.ts";
import { DEFAULT_MANNER_PROFILE } from "../../src/lib/ai/manner-profile.ts";
import { info, registerTest } from "../ai-helpers.ts";
import {
  HISTORICAL_IDENTITY,
  IDENTITY,
  auditActions,
  makeSchool,
  makeUser,
  rejection,
  resetDatabase,
  upload,
} from "../helpers.ts";
import { memoryQueue } from "../queue-helpers.ts";

// P5: historical figures. A reference portrait, a voice chosen in the library,
// manners drafted by the admin or generated from biographical sources, and
// answers in the style of the figure's time with modern corrections.

let admin: SessionUser;
let platform: SessionUser;
let student: SessionUser;
let schoolId: string;

beforeEach(async () => {
  await resetDatabase();
  schoolId = (await makeSchool()).id;
  admin = await makeUser("SCHOOL_ADMIN", schoolId, "Nadia Benali");
  platform = await makeUser("PLATFORM_ADMIN", null, "Équipe BEAI");
  student = await makeUser("STUDENT", schoolId, "Léa Dubois");
});

afterEach(() => {
  delete process.env.TUTOR_LLM_PROVIDER;
});

async function zodIssues(promise: Promise<unknown>): Promise<{ path: string; message: string }[]> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ZodError) return error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw error;
  }
  throw new Error("Un refus était attendu");
}

/** Pythagore through the whole pipeline, voice chosen, manners generated, published. */
async function publishedFigure(identity = HISTORICAL_IDENTITY) {
  const queue = memoryQueue();
  setDispatcher(queue);
  const teacher = await createTeacher(admin, identity);
  await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
  await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-solennelle" });
  await requestGeneration(admin, teacher.id);
  await queue.drain();
  const manner = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
  await activateManner(admin, teacher.id, manner.id);
  await publishTeacher(admin, teacher.id);
  return teacher;
}

async function ask(teacherId: string, question: string, speech = false) {
  const events: TutorStreamEvent[] = [];
  for await (const e of streamAnswer(await prepareStudentQuestion(student, teacherId, { question, speech }))) events.push(e);
  return {
    start: events.find((e) => e.type === "start") as Extract<TutorStreamEvent, { type: "start" }> | undefined,
    segments: events.flatMap((e) => (e.type === "segment" ? [e.segment] : [])),
    error: events.find((e) => e.type === "error"),
  };
}

describe("fiche d'une figure historique", () => {
  it("exige l'époque, des dates cohérentes, et réserve ces champs aux figures historiques", async () => {
    const noEra = { ...HISTORICAL_IDENTITY, era: undefined };
    expect(await zodIssues(createTeacher(admin, noEra))).toEqual([
      { path: "era", message: "Précisez l'époque (ex. : Grèce antique, VIe siècle av. J.-C.)" },
    ]);
    expect((await zodIssues(createTeacher(admin, { ...HISTORICAL_IDENTITY, birthYear: -400, deathYear: -495 })))[0]).toMatchObject({
      path: "deathYear",
    });
    expect((await zodIssues(createTeacher(admin, { ...HISTORICAL_IDENTITY, deathYear: 2900 })))[0]).toMatchObject({
      path: "deathYear",
    });
    const real = await zodIssues(createTeacher(admin, { ...IDENTITY, era: "Renaissance", sources: "…" }));
    expect(real.map((i) => i.path).sort()).toEqual(["era", "sources"]);
    expect(real[0].message).toBe("Réservé aux figures historiques.");
  });

  it("enregistre années signées et sources, visibles par la plateforme ou par une seule école", async () => {
    const local = await createTeacher(admin, HISTORICAL_IDENTITY);
    expect(local).toMatchObject({ kind: "HISTORICAL", schoolId, birthYear: -570, deathYear: -495, era: HISTORICAL_IDENTITY.era });
    expect(local.sources).toContain("« Tout est nombre »");
    const shared = await createTeacher(platform, { ...HISTORICAL_IDENTITY, displayName: "Hypatie" });
    expect(shared.schoolId).toBeNull();
    expect(await auditActions(local.id)).toEqual(["teacher.created"]);
  });

  it("modifie un seul champ sans effacer les autres, et contrôle les dates fusionnées", async () => {
    const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
    const updated = await updateTeacher(admin, teacher.id, { era: "Grande-Grèce, VIe siècle av. J.-C." });
    expect(updated).toMatchObject({
      era: "Grande-Grèce, VIe siècle av. J.-C.",
      bio: HISTORICAL_IDENTITY.bio,
      sources: HISTORICAL_IDENTITY.sources,
      birthYear: -570,
    });
    // Only the death year sent, but checked against the stored birth year.
    const error = await rejection(updateTeacher(admin, teacher.id, { deathYear: -600 }));
    expect(error).toMatchObject({ status: 400, code: "invalid_input" });
    expect((error as { details: { path: string }[] }).details[0].path).toBe("deathYear");

    const real = await createTeacher(admin, IDENTITY);
    expect((await rejection(updateTeacher(admin, real.id, { era: "Antiquité" }))).status).toBe(400);
    // A partial edit of a real teacher keeps the title too.
    expect(await updateTeacher(admin, real.id, { bio: "Professeure de physique." })).toMatchObject({ honorific: "Mme" });
  });
});

describe("voix de bibliothèque", () => {
  it("liste les voix, fait écouter un échantillon tatoué et enregistre le choix", async () => {
    const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
    const view = await voiceChoiceView(admin, teacher.id);
    expect(view).toMatchObject({ language: "fr", provider: { simulated: true }, selected: null, error: null });
    expect(view.voices.map((v) => v.id)).toEqual(
      expect.arrayContaining(["mock-grave", "mock-medium", "mock-claire", "mock-solennelle"]),
    );

    const sample = await previewLibraryVoice(admin, teacher.id, { voiceId: "mock-grave" });
    expect(sample.text).toMatch(/^Bonjour, je suis Pythagore\./);
    expect(sample.watermarked).toBe(true);
    expect(sample.words.length).toBeGreaterThan(5);

    const chosen = await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-grave" });
    expect(chosen.selected).toMatchObject({ voiceId: "mock-grave", available: true });
    // Choosing again replaces the previous voice.
    await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-claire" });
    const profiles = await db.voiceProfile.findMany({ where: { teacherId: teacher.id } });
    expect(profiles.map((p) => [p.kind, p.status, p.providerVoiceId])).toEqual([["LIBRARY", "READY", "mock-claire"]]);
    expect(await auditActions(teacher.id)).toEqual(["teacher.created", "voice.selected", "voice.selected"]);
    expect((await teacherDetailView(admin, teacher.id)).voice).toMatchObject({ kind: "LIBRARY", voiceId: "mock-claire" });
  });

  it("refuse une voix inconnue, un professeur réel et un autre établissement", async () => {
    const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
    expect(await rejection(chooseLibraryVoice(admin, teacher.id, { voiceId: "voix-inexistante" }))).toMatchObject({
      status: 400,
      code: "unknown_voice",
    });
    expect((await rejection(previewLibraryVoice(admin, teacher.id, { voiceId: "voix-inexistante" }))).status).toBe(400);

    const real = await createTeacher(admin, IDENTITY);
    expect(await rejection(voiceChoiceView(admin, real.id))).toMatchObject({ status: 409, code: "not_applicable" });
    expect((await rejection(chooseLibraryVoice(admin, real.id, { voiceId: "mock-grave" }))).status).toBe(409);

    const other = await makeUser("SCHOOL_ADMIN", (await makeSchool("Autre lycée")).id);
    expect((await rejection(chooseLibraryVoice(other, teacher.id, { voiceId: "mock-grave" }))).status).toBe(404);
    expect(await db.voiceProfile.count()).toBe(0);
  });
});

describe("manières générées ou rédigées", () => {
  it("tire les manières des sources biographiques, citations comprises", async () => {
    const teacher = await publishedFigure();
    const manner = await db.mannerProfile.findFirstOrThrow({ where: { teacherId: teacher.id } });
    expect(manner.source).toBe("GENERATED");
    expect((manner.data as typeof DEFAULT_MANNER_PROFILE).verbal.catchphrases).toEqual(["Tout est nombre"]);
  });

  it("relancée, la génération remplace le brouillon précédent au lieu d'en empiler un second", async () => {
    const queue = memoryQueue();
    setDispatcher(queue);
    const teacher = await createTeacher(admin, HISTORICAL_IDENTITY);
    await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
    await requestGeneration(admin, teacher.id);
    await queue.drain();
    await updateTeacher(admin, teacher.id, { sources: "Disciple de Phérécyde. Devise : « Rien de trop »." });
    await requestGeneration(admin, teacher.id);
    await queue.drain();
    const rows = await db.mannerProfile.findMany({ where: { teacherId: teacher.id }, orderBy: { version: "asc" } });
    expect(rows.map((r) => [r.version, r.status])).toEqual([
      [1, "ARCHIVED"],
      [2, "DRAFT"],
    ]);
    expect((rows[1].data as typeof DEFAULT_MANNER_PROFILE).verbal.catchphrases).toEqual(["Rien de trop"]);
  });

  it("refuse de générer les manières sans présentation ni sources", async () => {
    const teacher = await createTeacher(admin, { ...HISTORICAL_IDENTITY, bio: null, sources: null });
    await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
    const error = await rejection(requestGeneration(admin, teacher.id));
    expect(error).toMatchObject({ status: 409, code: "generation_refused" });
    expect((error as { details: { code: string }[] }).details.map((d) => d.code)).toEqual(["biography_required"]);
  });

  it("laisse l'administrateur rédiger les manières : aucun travail d'extraction, publication après validation", async () => {
    const queue = memoryQueue();
    setDispatcher(queue);
    const teacher = await createTeacher(admin, { ...HISTORICAL_IDENTITY, bio: null, sources: null });
    await upload(admin, teacher.id, "REFERENCE_PORTRAIT", "face.png");
    const jobs = await requestGeneration(admin, teacher.id, undefined, { manners: "manual" });
    expect(jobs.map((j) => j.type)).toEqual(["AVATAR_GENERATION"]);
    await queue.drain();
    expect((await listNotifications(admin)).items[0].body).toMatch(/^L'avatar est généré\. Rédigez et validez le profil de manières/);

    const checks = async () =>
      Object.fromEntries(
        (await publicationChecks(await db.teacher.findUniqueOrThrow({ where: { id: teacher.id } }))).map((c) => [c.code, c.ok]),
      );
    expect(await checks()).toMatchObject({ avatar: true, voice: false, manners: false });

    const data = structuredClone(DEFAULT_MANNER_PROFILE);
    data.verbal.address = "tu";
    data.verbal.catchphrases = ["Tout est nombre."];
    const draft = await saveMannerDraft(admin, teacher.id, { baseId: null, data });
    await activateManner(admin, teacher.id, draft.id);
    await chooseLibraryVoice(admin, teacher.id, { voiceId: "mock-grave" });
    expect(await checks()).toMatchObject({ avatar: true, voice: true, manners: true });
    expect(await publishTeacher(admin, teacher.id)).toMatchObject({ status: "PUBLISHED" });
  });

  it("garde l'extraction pour les professeurs réels", async () => {
    const real = await createTeacher(admin, IDENTITY);
    expect(await rejection(requestGeneration(admin, real.id, undefined, { manners: "manual" }))).toMatchObject({
      status: 400,
      code: "not_applicable",
    });
  });
});

describe("en classe avec Pythagore", () => {
  it("parle avec la voix choisie et ne montre jamais les sources aux élèves", async () => {
    const teacher = await publishedFigure();
    const view = await classroomView(student, teacher.id);
    expect(view.teacher).toMatchObject({ kind: "HISTORICAL", era: HISTORICAL_IDENTITY.era, birthYear: -570, deathYear: -495 });
    expect(JSON.stringify(view)).not.toContain("silence aux nouveaux disciples");

    const hello = await greeting(student, teacher.id);
    expect(hello.voice).toMatchObject({ kind: "library", voiceId: "mock-solennelle" });
    expect(hello.speech?.watermarked).toBe(true);

    const r = await ask(teacher.id, "Est-ce que tout est nombre, même la diagonale du carré ?", true);
    expect(r.error).toBeUndefined();
    expect(r.start?.voice).toMatchObject({ kind: "library", voiceId: "mock-solennelle" });
  });

  it("répond dans le style de son époque, avec des notes modernes là où le savoir a changé", async () => {
    const teacher = await publishedFigure();
    const theorem = await ask(teacher.id, "Comment as-tu trouvé le théorème de Pythagore ?");
    const text = theorem.segments.map((s) => s.text).join(" ");
    expect(text).toMatch(/Crotone|disciples|nous/);
    expect(text).toContain("Tout est nombre");
    const notes = theorem.segments.flatMap((s) => (s.modern_note ? [s.modern_note] : []));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/Babylone/);

    const root = await ask(teacher.id, "Et la racine de 2, c'est un nombre ?");
    expect(root.segments.find((s) => s.modern_note)?.modern_note).toMatch(/irrationnel/);

    // A notion discovered long after his death: he says so, the note answers.
    const ohm = await ask(teacher.id, "Explique-moi la loi d'Ohm");
    expect(ohm.segments[0].text).toMatch(/de mon temps, on ne connaissait pas l'électricité/);
    expect(ohm.segments.at(-1)?.modern_note).toMatch(/U = R × I/);

    // The notes are kept with the conversation, for the history and replays.
    const stored = await db.message.findMany({ where: { role: "TEACHER" }, orderBy: { createdAt: "asc" } });
    const payload = stored[0].payload as { segments: { modern_note: string | null }[] };
    expect(payload.segments.some((s) => s.modern_note?.includes("Babylone"))).toBe(true);
  });

  it("donne au modèle l'époque, les dates et les repères biographiques", async () => {
    const teacher = await publishedFigure();
    let system = "";
    process.env.TUTOR_LLM_PROVIDER = registerTest("tutor", "spy-tutor", () => ({
      info: () => info("spy-tutor"),
      async *respond(request) {
        system = request.system;
        expect(request.context.teacher).toMatchObject({ kind: "HISTORICAL", birthYear: -570, deathYear: -495 });
        yield {
          type: "segment" as const,
          index: 0,
          segment: {
            text: "Le triangle cache des nombres.",
            prosody: { rate: 1, pitch: 0, volume: 1, emphasis_words: [] },
            emotion: "neutral" as const,
            face: { expression: "neutral" as const, eyebrows: "neutral" as const },
            gaze: "student" as const,
            head: "still" as const,
          },
        };
        yield { type: "done" as const, check_understanding: null, global_emotion: "neutral" as const };
      },
    }));
    const r = await ask(teacher.id, "Parle-moi des triangles");
    expect(r.error).toBeUndefined();
    expect(system).toContain("Tu incarnes Pythagore (570 – 495 av. J.-C., Grèce antique, VIe siècle av. J.-C.)");
    expect(system).toContain("après ta mort (495 av. J.-C.)");
    expect(system).toContain("impose le silence aux nouveaux disciples");
  });
});
