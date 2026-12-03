import { describe, expect, it } from "vitest";
import { MIXAMO_REQUIRED_BONES, REQUIRED_MORPH_TARGETS } from "../../src/lib/ai/visemes.ts";
import { inspectGlb } from "../../src/server/ai/formats/glb.ts";
import { adapterFor, rawAdapter } from "../../src/server/ai/registry.ts";
import { isAbortError } from "../../src/server/ai/types.ts";
import { fixture } from "../helpers.ts";
import { aiRejection, contractTargets } from "../ai-helpers.ts";

// Contract of AvatarGenerator. Every adapter of the catalog must pass it.

const photo = (name: string, mimeType: string) => ({ path: fixture(name), mimeType });

for (const { name, configured } of contractTargets("avatar")) {
  describe.skipIf(!configured)(`AvatarGenerator « ${name} »`, () => {
    const avatar = () => adapterFor("avatar", name);

    it("produit un GLB animable : squelette Mixamo, 52 expressions ARKit, 15 visèmes, textures intégrées", async () => {
      const result = await avatar().generate({
        teacherKind: "REAL",
        displayName: "Claire Martin",
        source: { face: photo("face.png", "image/png"), body: photo("body.jpg", "image/jpeg") },
      });
      const glb = inspectGlb(result.glb);
      expect(glb.bones).toEqual(expect.arrayContaining([...MIXAMO_REQUIRED_BONES]));
      expect(glb.morphTargets).toEqual(expect.arrayContaining(REQUIRED_MORPH_TARGETS));
      expect(glb.externalUris).toEqual([]);
      expect(result.morphTargets.sort()).toEqual(glb.morphTargets.sort());
      expect(result.warnings).toBeInstanceOf(Array);
    });

    it("accepte un portrait de référence pour une figure historique", async () => {
      const result = await avatar().generate({
        teacherKind: "HISTORICAL",
        displayName: "Marie Curie",
        source: { reference: photo("face.png", "image/png") },
      });
      expect(inspectGlb(result.glb).morphTargets).toEqual(
        expect.arrayContaining(REQUIRED_MORPH_TARGETS),
      );
    });

    it("refuse une photo source absente (invalid_input)", async () => {
      const error = await aiRejection(
        avatar().generate({
          teacherKind: "HISTORICAL",
          displayName: "Marie Curie",
          source: { reference: { path: fixture("absente.png"), mimeType: "image/png" } },
        }),
      );
      expect(error.code).toBe("invalid_input");
    });

    it("respecte l'annulation (signal déjà annulé)", async () => {
      const raw = rawAdapter("avatar", name);
      await expect(
        raw.generate(
          {
            teacherKind: "HISTORICAL",
            displayName: "X",
            source: { reference: photo("face.png", "image/png") },
          },
          { signal: AbortSignal.abort() },
        ),
      ).rejects.toSatisfy(isAbortError);
    });
  });
}
