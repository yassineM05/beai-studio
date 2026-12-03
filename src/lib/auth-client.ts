import { emailOTPClient, inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "@/server/auth/auth";

// Browser-side auth calls (same origin, cookies handled by the browser).
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), inferAdditionalFields<Auth>()],
});

/** Better Auth error codes → French messages for the forms. */
export function authErrorMessage(
  error: { code?: string; message?: string; status?: number } | null | undefined,
): string {
  // Rate limited (sign-in, sign-up and codes are, per address).
  if (error?.status === 429) return "Trop de tentatives. Patientez quelques secondes, puis réessayez.";
  switch (error?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "E-mail ou mot de passe incorrect.";
    case "EMAIL_NOT_VERIFIED":
      return "Adresse e-mail non vérifiée. Un nouveau code vient de vous être envoyé.";
    case "INVALID_OTP":
      return "Code incorrect.";
    case "OTP_EXPIRED":
      return "Ce code a expiré. Demandez-en un nouveau.";
    case "TOO_MANY_ATTEMPTS":
      return "Trop de tentatives. Demandez un nouveau code.";
    case "PASSWORD_TOO_SHORT":
      return "Le mot de passe doit contenir au moins 10 caractères.";
    case "PASSWORD_TOO_LONG":
      return "Le mot de passe est trop long.";
    case "INVALID_JOIN_CODE":
      return "Code de classe invalide. Demandez-le à votre professeur.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "Un compte existe déjà avec cette adresse.";
    default:
      return error?.message && /[àéèêç]/.test(error.message)
        ? error.message
        : "Une erreur est survenue. Réessayez.";
  }
}
