import { db } from "./db.ts";
import { env } from "./env.ts";

// Outgoing email goes through one function so a real transport (SMTP, provider
// API) can be added later behind MAIL_PROVIDER. In development, messages are
// stored in the dev mailbox (/dev/emails) instead of being sent.

export type Mail = { to: string; subject: string; text: string };

export async function sendMail(mail: Mail): Promise<void> {
  switch (env().MAIL_PROVIDER) {
    case "dev":
      await db.devEmail.create({ data: { to: mail.to.toLowerCase(), subject: mail.subject, text: mail.text } });
      console.info(`[mail:dev] ${mail.subject} → ${mail.to} (voir /dev/emails)`);
      return;
  }
}

const OTP_SUBJECT: Record<string, string> = {
  "email-verification": "Votre code de vérification BEAI",
  "sign-in": "Votre code de connexion BEAI",
  "forget-password": "Réinitialisation de votre mot de passe BEAI",
  "change-email": "Confirmez votre nouvelle adresse BEAI",
};

export function otpMail(to: string, otp: string, type: string): Mail {
  return {
    to,
    subject: OTP_SUBJECT[type] ?? "Votre code BEAI",
    text: [
      "Bonjour,",
      "",
      `Votre code : ${otp}`,
      "",
      "Il expire dans 10 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
      "",
      "— BEAI",
    ].join("\n"),
  };
}

export function invitationMail(to: string, name: string, roleLabel: string, schoolName: string | null): Mail {
  const where = schoolName ? ` pour ${schoolName}` : "";
  return {
    to,
    subject: "Votre accès BEAI",
    text: [
      `Bonjour ${name},`,
      "",
      `Un compte ${roleLabel}${where} vient d'être créé pour vous sur BEAI.`,
      `Pour choisir votre mot de passe, ouvrez ${env().BETTER_AUTH_URL}/mot-de-passe-oublie et saisissez cette adresse e-mail : vous recevrez un code.`,
      "",
      "— BEAI",
    ].join("\n"),
  };
}
