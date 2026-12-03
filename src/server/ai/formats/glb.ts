import {
  MIXAMO_REQUIRED_BONES,
  REQUIRED_MORPH_TARGETS,
  normalizeBoneName,
} from "../../../lib/ai/visemes.ts";

// Minimal binary glTF 2.0 (GLB) support, without dependencies:
// - GlbBuilder writes meshes, skins and morph targets (used by the mock avatar);
// - inspectGlb reads any GLB and checks the avatar contract (used on every
//   AvatarGenerator result, whatever the adapter).

const MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const FLOAT = 5126;
const UNSIGNED_BYTE = 5121;
const UNSIGNED_SHORT = 5123;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

type AccessorType = "SCALAR" | "VEC3" | "VEC4" | "MAT4";
const COMPONENTS: Record<AccessorType, number> = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };

type Json = Record<string, unknown>;

export type PrimitiveInput = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
  material: number;
  /** One joint index per vertex (rigid skinning), or omit for unskinned meshes. */
  joints?: Uint8Array;
  /** Morph target position deltas, in the order of the mesh's targetNames. */
  targets?: Float32Array[];
};

function minMax(values: Float32Array, components: number) {
  const min = new Array(components).fill(Infinity);
  const max = new Array(components).fill(-Infinity);
  for (let i = 0; i < values.length; i++) {
    const c = i % components;
    if (values[i] < min[c]) min[c] = values[i];
    if (values[i] > max[c]) max[c] = values[i];
  }
  return {
    min: min.map((v) => (Number.isFinite(v) ? v : 0)),
    max: max.map((v) => (Number.isFinite(v) ? v : 0)),
  };
}

export class GlbBuilder {
  readonly json: {
    asset: Json;
    scene: number;
    scenes: { nodes: number[] }[];
    nodes: Json[];
    meshes: Json[];
    materials: Json[];
    skins: Json[];
    accessors: Json[];
    bufferViews: Json[];
    buffers: Json[];
  };
  private chunks: Uint8Array[] = [];
  private length = 0;

  constructor(generator: string) {
    this.json = {
      asset: { version: "2.0", generator },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      skins: [],
      accessors: [],
      bufferViews: [],
      buffers: [],
    };
  }

  private view(bytes: Uint8Array, target?: number): number {
    const byteOffset = this.length;
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.length += pad;
    }
    this.json.bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: bytes.byteLength,
      ...(target ? { target } : {}),
    });
    return this.json.bufferViews.length - 1;
  }

  private accessor(
    data: Float32Array | Uint16Array | Uint8Array,
    componentType: number,
    type: AccessorType,
    target?: number,
    bounds = false,
  ): number {
    const bufferView = this.view(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      target,
    );
    const count = data.length / COMPONENTS[type];
    this.json.accessors.push({
      bufferView,
      componentType,
      count,
      type,
      ...(bounds && data instanceof Float32Array ? minMax(data, COMPONENTS[type]) : {}),
    });
    return this.json.accessors.length - 1;
  }

  material(name: string, rgba: [number, number, number, number], roughness = 0.8): number {
    this.json.materials.push({
      name,
      pbrMetallicRoughness: {
        baseColorFactor: rgba,
        metallicFactor: 0,
        roughnessFactor: roughness,
      },
    });
    return this.json.materials.length - 1;
  }

  node(node: Json): number {
    this.json.nodes.push(node);
    return this.json.nodes.length - 1;
  }

  mesh(name: string, primitives: PrimitiveInput[], targetNames: string[] = []): number {
    const json = primitives.map((p) => {
      const vertexCount = p.positions.length / 3;
      const attributes: Json = {
        POSITION: this.accessor(p.positions, FLOAT, "VEC3", ARRAY_BUFFER, true),
        NORMAL: this.accessor(p.normals, FLOAT, "VEC3", ARRAY_BUFFER),
      };
      if (p.joints) {
        const joints = new Uint8Array(vertexCount * 4);
        const weights = new Float32Array(vertexCount * 4);
        for (let v = 0; v < vertexCount; v++) {
          joints[v * 4] = p.joints[v];
          weights[v * 4] = 1;
        }
        attributes.JOINTS_0 = this.accessor(joints, UNSIGNED_BYTE, "VEC4", ARRAY_BUFFER);
        attributes.WEIGHTS_0 = this.accessor(weights, FLOAT, "VEC4", ARRAY_BUFFER);
      }
      const primitive: Json = {
        attributes,
        indices: this.accessor(p.indices, UNSIGNED_SHORT, "SCALAR", ELEMENT_ARRAY_BUFFER),
        material: p.material,
      };
      if (targetNames.length) {
        let zero: number | undefined;
        primitive.targets = targetNames.map((_, t) => {
          const delta = p.targets?.[t];
          if (!delta || delta.every((d) => d === 0)) {
            zero ??= this.accessor(
              new Float32Array(vertexCount * 3),
              FLOAT,
              "VEC3",
              ARRAY_BUFFER,
              true,
            );
            return { POSITION: zero };
          }
          return { POSITION: this.accessor(delta, FLOAT, "VEC3", ARRAY_BUFFER, true) };
        });
      }
      return primitive;
    });
    this.json.meshes.push({
      name,
      primitives: json,
      ...(targetNames.length ? { weights: targetNames.map(() => 0), extras: { targetNames } } : {}),
    });
    return this.json.meshes.length - 1;
  }

  skin(joints: number[], inverseBindMatrices: Float32Array, skeleton: number): number {
    this.json.skins.push({
      joints,
      skeleton,
      inverseBindMatrices: this.accessor(inverseBindMatrices, FLOAT, "MAT4"),
    });
    return this.json.skins.length - 1;
  }

  toGlb(): Uint8Array {
    this.json.buffers = [{ byteLength: this.length }];
    let jsonBytes = new TextEncoder().encode(JSON.stringify(this.json));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    if (jsonPad) {
      const padded = new Uint8Array(jsonBytes.byteLength + jsonPad).fill(0x20);
      padded.set(jsonBytes);
      jsonBytes = padded;
    }
    const total = 12 + 8 + jsonBytes.byteLength + 8 + this.length;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, total, true);
    view.setUint32(12, jsonBytes.byteLength, true);
    view.setUint32(16, CHUNK_JSON, true);
    out.set(jsonBytes, 20);
    let offset = 20 + jsonBytes.byteLength;
    view.setUint32(offset, this.length, true);
    view.setUint32(offset + 4, CHUNK_BIN, true);
    offset += 8;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

// ── Inspection ───────────────────────────────────────────────────────────────

export class GlbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GlbError";
  }
}

export type GlbSummary = {
  byteLength: number;
  generator: string | null;
  meshCount: number;
  nodeCount: number;
  /** Joint names of the first skin, as written in the file. */
  joints: string[];
  /** Same, without the `mixamorig:` prefix. */
  bones: string[];
  morphTargets: string[];
  externalUris: string[];
};

type GltfJson = {
  asset?: { version?: string; generator?: string };
  nodes?: { name?: string }[];
  meshes?: {
    extras?: { targetNames?: unknown };
    primitives?: { targets?: unknown[]; extras?: { targetNames?: unknown } }[];
  }[];
  skins?: { joints?: number[] }[];
  accessors?: { bufferView?: number; count?: number }[];
  bufferViews?: { buffer?: number; byteOffset?: number; byteLength?: number }[];
  buffers?: { byteLength?: number; uri?: string }[];
  images?: { uri?: string }[];
};

/** Parses a GLB and summarizes what the avatar contract needs. Throws GlbError if malformed. */
export function inspectGlb(data: Uint8Array): GlbSummary {
  if (data.byteLength < 20) throw new GlbError("Fichier GLB trop court.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== MAGIC)
    throw new GlbError("Ce n'est pas un fichier GLB (signature glTF absente).");
  if (view.getUint32(4, true) !== 2) throw new GlbError("Seul glTF 2.0 est accepté.");
  if (view.getUint32(8, true) !== data.byteLength) throw new GlbError("Longueur GLB incohérente.");

  let offset = 12;
  let json: GltfJson | null = null;
  let binLength = 0;
  while (offset + 8 <= data.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > data.byteLength) throw new GlbError("Bloc GLB tronqué.");
    if (type === CHUNK_JSON) {
      try {
        json = JSON.parse(
          new TextDecoder().decode(data.subarray(start, start + length)),
        ) as GltfJson;
      } catch {
        throw new GlbError("JSON glTF illisible.");
      }
    } else if (type === CHUNK_BIN) {
      binLength = length;
    }
    offset = start + length;
  }
  if (!json) throw new GlbError("Bloc JSON glTF absent.");
  if (json.asset?.version !== "2.0") throw new GlbError("asset.version doit valoir 2.0.");

  // Every buffer view must stay inside its buffer.
  const buffers = json.buffers ?? [];
  for (const [i, bv] of (json.bufferViews ?? []).entries()) {
    const buffer = buffers[bv.buffer ?? 0];
    const limit = buffer?.uri ? (buffer.byteLength ?? 0) : binLength;
    if ((bv.byteOffset ?? 0) + (bv.byteLength ?? 0) > limit) {
      throw new GlbError(`bufferView ${i} sort du buffer.`);
    }
  }

  const nodes = json.nodes ?? [];
  const joints = (json.skins?.[0]?.joints ?? []).map((j) => nodes[j]?.name ?? `#${j}`);
  const morphTargets = new Set<string>();
  for (const mesh of json.meshes ?? []) {
    const names = [
      mesh.extras?.targetNames,
      ...(mesh.primitives ?? []).map((p) => p.extras?.targetNames),
    ];
    for (const list of names) {
      if (Array.isArray(list)) for (const n of list) if (typeof n === "string") morphTargets.add(n);
    }
  }
  const externalUris = [...buffers, ...(json.images ?? [])]
    .map((b) => b.uri)
    .filter((u): u is string => typeof u === "string" && !u.startsWith("data:"));

  return {
    byteLength: data.byteLength,
    generator: json.asset?.generator ?? null,
    meshCount: json.meshes?.length ?? 0,
    nodeCount: nodes.length,
    joints,
    bones: joints.map(normalizeBoneName),
    morphTargets: [...morphTargets],
    externalUris,
  };
}

/** What a GLB lacks to be a usable avatar (empty lists = contract met). */
export function avatarContractProblems(summary: GlbSummary): string[] {
  const problems: string[] = [];
  const bones = new Set(summary.bones);
  const missingBones = MIXAMO_REQUIRED_BONES.filter((b) => !bones.has(b));
  if (!summary.joints.length) problems.push("aucun squelette (skin) dans le fichier");
  else if (missingBones.length) problems.push(`os manquants : ${missingBones.join(", ")}`);
  const targets = new Set(summary.morphTargets);
  const missingTargets = REQUIRED_MORPH_TARGETS.filter((t) => !targets.has(t));
  if (missingTargets.length) {
    const shown = missingTargets.slice(0, 8).join(", ");
    problems.push(
      `expressions manquantes (${missingTargets.length}) : ${shown}${missingTargets.length > 8 ? "…" : ""}`,
    );
  }
  if (summary.externalUris.length)
    problems.push("ressources externes : les textures doivent être intégrées au GLB");
  return problems;
}
