import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_MANNER_PROFILE, validMannerProfileSchema } from "../../src/lib/ai/manner-profile.ts";
import { tutorResponseSchema } from "../../src/lib/ai/tutor-response.ts";

// The JSON examples of README.md ("Schéma MannerProfile", "Schéma de la réponse
// du modèle") must stay valid as the schemas evolve.

const readme = readFileSync("README.md", "utf8");

function example(name: string): unknown {
  const match = readme.match(new RegExp(`<!-- exemple-schema: ${name} -->\\s*\`\`\`json\\r?\\n([\\s\\S]*?)\\r?\\n\`\`\``));
  if (!match) throw new Error(`Exemple « ${name} » introuvable dans README.md.`);
  return JSON.parse(match[1]);
}

describe("schémas documentés dans le README", () => {
  it("l'exemple de profil de manières est valide, complet, et c'est le profil par défaut", () => {
    const profile = example("MannerProfile");
    // Parsing drops unknown keys: equality means nothing is misspelled or missing.
    expect(validMannerProfileSchema.parse(profile)).toEqual(profile);
    expect(profile).toEqual(DEFAULT_MANNER_PROFILE);
  });

  it("l'exemple de réponse du modèle est valide et donne tous les champs", () => {
    const response = example("TutorResponse");
    expect(tutorResponseSchema.parse(response)).toEqual(response);
  });
});
