import type { CallOptions, MediaFile, ProviderInfo } from "../types.ts";

/**
 * AvatarGenerator — photos of a person (or a reference portrait) → a rigged,
 * animatable 3D avatar.
 *
 * Output contract (checked on every call by the registry, see formats/glb.ts):
 * - binary glTF 2.0 (GLB);
 * - one skin whose joints include the Mixamo humanoid bones
 *   (MIXAMO_REQUIRED_BONES, `mixamorig:` prefix optional), in T-pose, Y up,
 *   facing +Z, in meters;
 * - morph targets named exactly like the 52 ARKit blendshapes and the 15
 *   visemes `viseme_sil` … `viseme_U` (REQUIRED_MORPH_TARGETS), declared in
 *   `mesh.extras.targetNames`;
 * - textures embedded in the GLB (no external URI).
 */
export type AvatarRequest = {
  teacherKind: "REAL" | "HISTORICAL";
  displayName: string;
  /** Real teacher: face and full-body photos. Historical figure: a portrait or statue. */
  source: { face: MediaFile; body: MediaFile } | { reference: MediaFile };
};

export type AvatarResult = {
  glb: Uint8Array;
  /** Morph target names present in the GLB (filled in from the file by the registry). */
  morphTargets: string[];
  /** Approximate standing height in meters, if known. */
  heightM?: number;
  /** Things the admin should check (e.g. "photo floue, visage reconstruit partiellement"). */
  warnings: string[];
};

export interface AvatarGenerator {
  info(): ProviderInfo;
  generate(request: AvatarRequest, options?: CallOptions): Promise<AvatarResult>;
}
