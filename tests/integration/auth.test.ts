import { beforeEach, describe, expect, it } from "vitest";
import { inviteUser } from "../../src/server/admin.ts";
import { auth } from "../../src/server/auth/auth.ts";
import type { SessionUser } from "../../src/server/auth/permissions.ts";
import { db } from "../../src/server/db.ts";
import { makeSchool, makeUser, resetDatabase } from "../helpers.ts";

// Goes through Better Auth's HTTP handler, exactly like the browser does.

const BASE = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const PASSWORD = "Un-mot-de-passe-de-test-1";

async function call(path: string, body: unknown) {
  const response = await auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify(body),
    }),
  );
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

async function lastCode(email: string): Promise<string> {
  const mail = await db.devEmail.findFirstOrThrow({ where: { to: email }, orderBy: { createdAt: "desc" } });
  const match = mail.text.match(/Votre code : (\d{6})/);
  if (!match) throw new Error("Code introuvable dans l'e-mail");
  return match[1];
}

let schoolId: string;
let classroomId: string;

beforeEach(async () => {
  await resetDatabase();
  schoolId = (await makeSchool()).id;
  classroomId = (await db.classroom.create({ data: { schoolId, name: "2nde B", level: "Seconde", joinCode: "ABCD2345" } })).id;
});

describe("inscription des élèves", () => {
  it("avec un code de classe : élève de l'école, inscrit dans la classe, e-mail à vérifier", async () => {
    const email = "lea@exemple.test";
    const res = await call("/sign-up/email", { name: "Léa Dubois", email, password: PASSWORD, joinCode: "abcd-2345" });
    expect(res.status).toBe(200);

    const user = await db.user.findUniqueOrThrow({ where: { email }, include: { enrollments: true } });
    expect(user).toMatchObject({ role: "STUDENT", schoolId, emailVerified: false });
    expect(user.enrollments.map((e) => e.classroomId)).toEqual([classroomId]);
    expect(await db.auditLog.count({ where: { action: "auth.sign_up", targetId: user.id } })).toBe(1);

    // Connexion refusée tant que l'adresse n'est pas vérifiée.
    const early = await call("/sign-in/email", { email, password: PASSWORD });
    expect(early.status).toBe(403);

    const code = await lastCode(email);
    const verified = await call("/email-otp/verify-email", { email, otp: code });
    expect(verified.status).toBe(200);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(true);

    const signIn = await call("/sign-in/email", { email, password: PASSWORD });
    expect(signIn.status).toBe(200);
    expect(signIn.headers.get("set-cookie")).toMatch(/session_token/);
  });

  it("sans code de classe valide : refusée, aucun compte créé", async () => {
    for (const joinCode of [undefined, "", "ZZZZ-9999", "trop-court"]) {
      const res = await call("/sign-up/email", { name: "Intrus", email: "intrus@exemple.test", password: PASSWORD, joinCode });
      expect(res.status).toBe(400);
    }
    expect(await db.user.count({ where: { email: "intrus@exemple.test" } })).toBe(0);
  });

  it("un élève ne peut pas se donner un rôle ni une école", async () => {
    const other = await makeSchool("Autre lycée");
    const email = "malin@exemple.test";
    await call("/sign-up/email", {
      name: "Malin",
      email,
      password: PASSWORD,
      joinCode: "ABCD2345",
      role: "PLATFORM_ADMIN",
      schoolId: other.id,
    });
    const user = await db.user.findUnique({ where: { email } });
    if (user) expect(user).toMatchObject({ role: "STUDENT", schoolId });
  });

  it("un mauvais code de vérification est refusé", async () => {
    const email = "lea2@exemple.test";
    await call("/sign-up/email", { name: "Léa", email, password: PASSWORD, joinCode: "ABCD2345" });
    const code = await lastCode(email);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call("/email-otp/verify-email", { email, otp: wrong })).status).toBe(400);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).emailVerified).toBe(false);
  });
});

describe("invitation du personnel", () => {
  it("le compte invité choisit son mot de passe avec un code reçu par e-mail", async () => {
    const admin: SessionUser = await makeUser("SCHOOL_ADMIN", schoolId);
    const email = "prof@lycee.test";
    await inviteUser(admin, { name: "Claire Martin", email, role: "TEACHER" });
    const invited = await db.user.findUniqueOrThrow({ where: { email } });
    expect(invited).toMatchObject({ role: "TEACHER", schoolId, emailVerified: true });

    expect((await call("/email-otp/request-password-reset", { email })).status).toBe(200);
    const code = await lastCode(email);
    expect((await call("/email-otp/reset-password", { email, otp: code, password: PASSWORD })).status).toBe(200);
    expect((await call("/sign-in/email", { email, password: PASSWORD })).status).toBe(200);
  });

  it("un admin d'établissement n'invite pas d'admin plateforme", async () => {
    const admin: SessionUser = await makeUser("SCHOOL_ADMIN", schoolId);
    await expect(
      inviteUser(admin, { name: "Pirate", email: "pirate@lycee.test", role: "PLATFORM_ADMIN" }),
    ).rejects.toThrow();
    expect(await db.user.count({ where: { email: "pirate@lycee.test" } })).toBe(0);
  });
});
