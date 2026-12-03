import { describe, expect, it } from "vitest";
import { authErrorMessage } from "../../src/lib/auth-client.ts";

// The sign-in and sign-up forms show these messages; Better Auth's own are in English.

describe("messages d'erreur d'authentification", () => {
  it("traduit les codes connus", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toBe("E-mail ou mot de passe incorrect.");
    expect(authErrorMessage({ code: "INVALID_JOIN_CODE" })).toMatch(/^Code de classe invalide/);
  });

  it("explique la limitation des tentatives au lieu d'une erreur générique", () => {
    expect(authErrorMessage({ status: 429, message: "Too many requests. Please try again later." })).toBe(
      "Trop de tentatives. Patientez quelques secondes, puis réessayez.",
    );
  });

  it("garde un message déjà en français, remplace un message anglais", () => {
    expect(authErrorMessage({ message: "Code de classe expiré." })).toBe("Code de classe expiré.");
    expect(authErrorMessage({ message: "Something went wrong" })).toBe("Une erreur est survenue. Réessayez.");
    expect(authErrorMessage(null)).toBe("Une erreur est survenue. Réessayez.");
  });
});
