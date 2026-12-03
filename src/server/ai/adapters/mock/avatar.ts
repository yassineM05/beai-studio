import { access } from "node:fs/promises";
import type { AvatarGenerator, AvatarRequest, AvatarResult } from "../../ports/index.ts";
import { AiError, sleep, throwIfAborted, type CallOptions } from "../../types.ts";
import { MANNEQUIN_TARGET_NAMES, buildMannequinGlb } from "./mannequin.ts";
import { hash32, mockInfo } from "./util.ts";

/**
 * Demonstration AvatarGenerator: ignores the photos' content and returns the
 * procedural mannequin (statue look for historical figures), with colors
 * picked from the person's name so two avatars don't look identical.
 */
export function createMockAvatarGenerator(config: { delayMs: number }): AvatarGenerator {
  return {
    info: () => mockInfo(["mixamo_rig", "arkit_52", "visemes_15", "placeholder"]),

    async generate(request: AvatarRequest, options?: CallOptions): Promise<AvatarResult> {
      throwIfAborted(options?.signal);
      const files =
        "reference" in request.source
          ? [request.source.reference]
          : [request.source.face, request.source.body];
      for (const file of files) {
        try {
          await access(file.path);
        } catch (error) {
          throw new AiError("invalid_input", "Photo source introuvable.", { cause: error });
        }
      }
      await sleep(config.delayMs, options?.signal);
      const glb = buildMannequinGlb({
        seed: hash32(request.displayName),
        look: request.teacherKind === "HISTORICAL" ? "statue" : "person",
      });
      throwIfAborted(options?.signal);
      return {
        glb,
        morphTargets: MANNEQUIN_TARGET_NAMES,
        heightM: 1.8,
        warnings: [
          "Avatar de démonstration : mannequin générique, sans ressemblance avec la personne.",
        ],
      };
    },
  };
}
