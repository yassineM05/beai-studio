// The demo dataset itself, importable so that a test can run it (see
// tests/integration/seed.test.ts); prisma/seed.ts is the command-line entry.

import { randomUUID } from "node:crypto";
import { createReadStream, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import type { Role, Teacher } from "../../src/generated/prisma/client.ts";
import { CONSENT_TERMS_VERSION } from "../../src/lib/teacher-schema.ts";
import type { UploadKind } from "../../src/lib/upload-rules.ts";
import { providerInfo } from "../../src/server/ai/registry.ts";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { memoryQueue } from "../../src/server/jobs/memory-queue.ts";
import { setDispatcher } from "../../src/server/jobs/queue.ts";
import { activateManner } from "../../src/server/manners/service.ts";
import { activeConsent } from "../../src/server/teachers/access.ts";
import { recordConsent } from "../../src/server/teachers/consent.ts";
import { ingestTeacherUpload } from "../../src/server/teachers/files.ts";
import { requestGeneration } from "../../src/server/teachers/generation.ts";
import { publishTeacher } from "../../src/server/teachers/publication.ts";
import { createTeacher, setTeacherClasses } from "../../src/server/teachers/teachers.ts";
import { chooseLibraryVoice, voiceChoiceView } from "../../src/server/teachers/voice.ts";
import { makeDemoMedia } from "./media.ts";

export const DEFAULT_DEMO_PASSWORD = "Demo-Classe-2026!";
const DEMO_DIR = path.dirname(fileURLToPath(import.meta.url));

export type SeedReport = { lines: string[]; simulated: string[] };

// ── Schools, classes, accounts ───────────────────────────────────────────────

async function school(slug: string, name: string, city: string) {
  return db.school.upsert({ where: { slug }, update: {}, create: { slug, name, city } });
}

async function classroom(schoolId: string, joinCode: string, name: string, level: string) {
  return db.classroom.upsert({
    where: { joinCode },
    update: {},
    create: { schoolId, joinCode, name, level },
  });
}

async function account(
  password: string,
  email: string,
  name: string,
  role: Role,
  schoolId: string | null,
): Promise<SessionUser> {
  let user = await db.user.findUnique({ where: { email } });
  if (!user) {
    const id = randomUUID();
    user = await db.user.create({
      data: {
        id,
        email,
        name,
        role,
        schoolId,
        emailVerified: true,
        accounts: {
          create: {
            id: randomUUID(),
            accountId: id,
            providerId: "credential",
            password: await hashPassword(password),
          },
        },
      },
    });
  }
  return { id: user.id, name: user.name, email: user.email, role: user.role, schoolId: user.schoolId };
}

async function enroll(userId: string, classroomId: string) {
  await db.enrollment.upsert({
    where: { userId_classroomId: { userId, classroomId } },
    update: {},
    create: { userId, classroomId },
  });
}

// ── Avatars ──────────────────────────────────────────────────────────────────

async function kinds(teacherId: string): Promise<Set<string>> {
  const files = await db.storedFile.findMany({ where: { teacherId }, select: { kind: true } });
  return new Set(files.map((f) => f.kind));
}

async function upload(actor: SessionUser, teacherId: string, kind: UploadKind, file: string) {
  return ingestTeacherUpload({
    actor,
    teacherId,
    kind,
    body: createReadStream(file),
    originalName: path.basename(file),
  });
}

const reload = (id: string) => db.teacher.findUniqueOrThrow({ where: { id } });

/** Generation → validation of the generated manners → publication, from wherever the teacher stands. */
async function generateAndPublish(ctx: Ctx, actor: SessionUser, teacher: Teacher): Promise<Teacher> {
  if (teacher.status === "GENERATING") {
    ctx.report.push(`${teacher.displayName} : génération déjà en cours, laissée au worker (npm run worker).`);
    return teacher;
  }
  if (teacher.status === "DRAFT" || teacher.status === "FAILED") {
    await requestGeneration(actor, teacher.id);
    await ctx.queue.drain();
    teacher = await reload(teacher.id);
    if (teacher.status !== "REVIEW") {
      ctx.report.push(`${teacher.displayName} : la génération a échoué (statut ${teacher.status}), voir sa fiche.`);
      return teacher;
    }
  }
  if (teacher.status === "REVIEW") {
    const active = await db.mannerProfile.findFirst({ where: { teacherId: teacher.id, status: "ACTIVE" } });
    if (!active) {
      const draft = await db.mannerProfile.findFirst({
        where: { teacherId: teacher.id, status: "DRAFT" },
        orderBy: { version: "desc" },
      });
      if (draft) await activateManner(actor, teacher.id, draft.id);
    }
    await publishTeacher(actor, teacher.id);
    teacher = await reload(teacher.id);
  }
  return teacher;
}

type Media = ReturnType<typeof makeDemoMedia>;
type Ctx = { queue: ReturnType<typeof memoryQueue>; report: string[] };

async function demoTeacher(
  ctx: Ctx,
  admin: SessionUser,
  user: SessionUser,
  classes: { id: string }[],
  media: Media,
): Promise<void> {
  const schoolId = admin.schoolId as string;
  let teacher =
    (await db.teacher.findFirst({ where: { schoolId, kind: "REAL", displayName: "Claire Martin" } })) ??
    (await createTeacher(admin, {
      kind: "REAL",
      displayName: "Claire Martin",
      honorific: "Mme",
      bio: "Professeure de physique-chimie (personne fictive, avatar de démonstration).",
      subjects: ["Physique-Chimie"],
      levels: ["Seconde", "Terminale"],
      languages: ["fr"],
      schoolId,
    }));

  if (teacher.status === "CONSENT_WITHDRAWN") {
    ctx.report.push("Mme Claire Martin : consentement retiré, laissée telle quelle (supprimez-la pour la recréer).");
    return;
  }

  if (teacher.status !== "PUBLISHED") {
    if (!(await activeConsent(teacher.id))) {
      const document = await upload(admin, teacher.id, "CONSENT_DOCUMENT", media.consent);
      await recordConsent(admin, teacher.id, {
        signerName: "Claire Martin",
        signedAt: new Date(Date.now() - 86_400_000).toISOString(),
        scopes: ["FACE", "VOICE", "MANNERS", "VIDEO", "COURSE_MATERIALS"],
        documentFileId: document.file.id,
        termsVersion: CONSENT_TERMS_VERSION,
        attestation: true,
      });
    }
    const present = await kinds(teacher.id);
    if (!present.has("FACE_PHOTO")) await upload(admin, teacher.id, "FACE_PHOTO", media.face);
    if (!present.has("BODY_PHOTO")) await upload(admin, teacher.id, "BODY_PHOTO", media.body);
    if (!present.has("VOICE_SAMPLE")) await upload(admin, teacher.id, "VOICE_SAMPLE", media.voice);
    if (!present.has("COURSE_MATERIAL")) {
      await upload(admin, teacher.id, "COURSE_MATERIAL", path.join(DEMO_DIR, "cours-circuits-electriques.md"));
    }
    teacher = await generateAndPublish(ctx, admin, await reload(teacher.id));
  }

  // Her own account (/prof): what was made from her image, and her consent.
  if (!teacher.userId && !(await db.teacher.findUnique({ where: { userId: user.id } }))) {
    await db.teacher.update({ where: { id: teacher.id }, data: { userId: user.id } });
  }
  if (!(await db.teacherAssignment.count({ where: { teacherId: teacher.id } }))) {
    await setTeacherClasses(admin, teacher.id, classes.map((c) => c.id));
  }
  ctx.report.push(`Mme Claire Martin : ${teacher.status}.`);
}

async function pythagore(ctx: Ctx, platform: SessionUser, media: Media): Promise<void> {
  let teacher =
    (await db.teacher.findFirst({ where: { schoolId: null, kind: "HISTORICAL", displayName: "Pythagore" } })) ??
    (await createTeacher(platform, {
      kind: "HISTORICAL",
      displayName: "Pythagore",
      honorific: null,
      era: "Grèce antique, VIe siècle av. J.-C.",
      birthYear: -570,
      deathYear: -495,
      bio: "Philosophe et mathématicien grec, fondateur d'une communauté savante à Crotone.",
      sources: readFileSync(path.join(DEMO_DIR, "pythagore-sources.txt"), "utf8"),
      subjects: ["Mathématiques"],
      levels: ["5e", "4e", "3e"],
      languages: ["fr"],
      schoolId: null,
    }));

  if (teacher.status !== "PUBLISHED") {
    const present = await kinds(teacher.id);
    if (!present.has("REFERENCE_PORTRAIT")) await upload(platform, teacher.id, "REFERENCE_PORTRAIT", media.portrait);
    if (!present.has("COURSE_MATERIAL")) {
      await upload(platform, teacher.id, "COURSE_MATERIAL", path.join(DEMO_DIR, "cours-theoreme-de-pythagore.md"));
    }
    const voices = await voiceChoiceView(platform, teacher.id);
    if (!voices.selected?.available && voices.voices.length) {
      const voice =
        voices.voices.find((v) => v.id === "mock-solennelle") ??
        voices.voices.find((v) => /antiquit|âgée|solennel/i.test(`${v.label} ${v.description}`)) ??
        voices.voices.find((v) => v.gender === "masculine") ??
        voices.voices[0];
      await chooseLibraryVoice(platform, teacher.id, { voiceId: voice.id });
    }
    teacher = await generateAndPublish(ctx, platform, await reload(teacher.id));
  }
  ctx.report.push(`Pythagore : ${teacher.status}.`);
}

// ── The whole dataset ───────────────────────────────────────────────────────

/**
 * Creates or completes the demo dataset. Generation jobs run in this process
 * (in-memory queue), so no worker is needed.
 */
export async function seedDemo(options: { password?: string } = {}): Promise<SeedReport> {
  const password = options.password || DEFAULT_DEMO_PASSWORD;
  const ctx: Ctx = { queue: memoryQueue(), report: [] };
  setDispatcher(ctx.queue);

  const lycee = await school("lycee-de-demonstration", "Lycée de démonstration", "Lyon");
  const college = await school("college-de-demonstration", "Collège de démonstration", "Nantes");

  const seconde = await classroom(lycee.id, "DEMO2NDB", "2nde B", "Seconde");
  const terminale = await classroom(lycee.id, "DEMOTERM", "Terminale 2", "Terminale");
  const troisieme = await classroom(college.id, "DEMOCOLL", "3e A", "3e");

  const platform = await account(password, "admin@beai.test", "Alex Morgan", "PLATFORM_ADMIN", null);
  const direction = await account(password, "direction@lycee-demo.test", "Nadia Benali", "SCHOOL_ADMIN", lycee.id);
  await account(password, "direction@college-demo.test", "Paul Girard", "SCHOOL_ADMIN", college.id);
  const claire = await account(password, "claire.martin@lycee-demo.test", "Claire Martin", "TEACHER", lycee.id);

  const students: [string, string, string, { id: string }][] = [
    ["eleve@lycee-demo.test", "Léa Dubois", lycee.id, seconde],
    ["hugo.lambert@lycee-demo.test", "Hugo Lambert", lycee.id, seconde],
    ["ines.moreau@lycee-demo.test", "Inès Moreau", lycee.id, terminale],
    ["eleve@college-demo.test", "Tom Petit", college.id, troisieme],
  ];
  for (const [email, name, schoolId, room] of students) {
    const student = await account(password, email, name, "STUDENT", schoolId);
    await enroll(student.id, room.id);
  }

  const mediaDir = mkdtempSync(path.join(os.tmpdir(), "beai-demo-"));
  try {
    const media = makeDemoMedia(mediaDir);
    await demoTeacher(ctx, direction, claire, [seconde, terminale], media);
    await pythagore(ctx, platform, media);
  } finally {
    rmSync(mediaDir, { recursive: true, force: true });
  }

  const simulated = (["avatar", "voice", "manners", "tutor"] as const).filter((p) => providerInfo(p).simulated);
  return { lines: ctx.report, simulated };
}
