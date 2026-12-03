import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins/email-otp";
import { normalizeJoinCode } from "../../lib/join-code.ts";
import { audit } from "../audit.ts";
import { db } from "../db.ts";
import { otpMail, sendMail } from "../mail.ts";

// Authentication: email + password, email verified with a 6-digit code.
// Public sign-up is for students only and needs a class join code, which also
// decides their school. Staff accounts are created by admins (invitations).

async function classroomFromBody(body: unknown) {
  const code = normalizeJoinCode((body as { joinCode?: unknown } | undefined)?.joinCode);
  if (!code) return null;
  return db.classroom.findUnique({ where: { joinCode: code } });
}

export const auth = betterAuth({
  appName: "BEAI",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  telemetry: { enabled: false },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },
  emailVerification: {
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      // Set server-side only (sign-up hook, seed, invitations), never from input.
      role: { type: "string", input: false, required: false, defaultValue: "STUDENT" },
      schoolId: { type: "string", input: false, required: false },
    },
  },

  databaseHooks: {
    user: {
      create: {
        async before(user, ctx) {
          if (ctx?.path !== "/sign-up/email") return;
          const classroom = await classroomFromBody(ctx.body);
          if (!classroom) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_JOIN_CODE",
              message: "Code de classe invalide. Demandez-le à votre professeur.",
            });
          }
          return { data: { ...user, role: "STUDENT", schoolId: classroom.schoolId } };
        },
        async after(user, ctx) {
          if (ctx?.path !== "/sign-up/email") return;
          const classroom = await classroomFromBody(ctx.body);
          if (!classroom) return;
          await db.enrollment.create({ data: { userId: user.id, classroomId: classroom.id } });
          await audit({
            actor: { id: user.id, role: "STUDENT" },
            action: "auth.sign_up",
            targetType: "user",
            targetId: user.id,
            schoolId: classroom.schoolId,
            metadata: { classroomId: classroom.id },
          });
        },
      },
    },
  },

  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      storeOTP: "hashed",
      sendVerificationOnSignUp: true,
      overrideDefaultEmailVerification: true,
      // OTP sign-in must not create accounts: that would skip the class code.
      disableSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        await sendMail(otpMail(email, otp, type));
      },
    }),
    nextCookies(),
  ],
});

export type Auth = typeof auth;
