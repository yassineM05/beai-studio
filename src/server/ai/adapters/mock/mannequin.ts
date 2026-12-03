import {
  ARKIT_BLENDSHAPES,
  VISEMES,
  visemeMorphName,
  type Viseme,
} from "../../../../lib/ai/visemes.ts";
import { GlbBuilder, type PrimitiveInput } from "../../formats/glb.ts";

// Procedural demonstration avatar: a stylized mannequin that meets the full
// avatar contract (Mixamo skeleton in T-pose, 52 ARKit morph targets, 15
// visemes) so the animation engine can be built and tested without any model.
// Geometry is deliberately simple: boxes for the body, ellipsoids for the head.
// Y up, facing +Z, meters; the character's left is +X.

type Vec3 = [number, number, number];

/** The mannequin skeleton: name, parent and offset from the parent joint (rest = T-pose, no rotations). */
export const MANNEQUIN_BONES: [name: string, parent: string | null, offset: Vec3][] = [
  ["Hips", null, [0, 1.0, 0]],
  ["Spine", "Hips", [0, 0.1, 0]],
  ["Spine1", "Spine", [0, 0.12, 0]],
  ["Spine2", "Spine1", [0, 0.12, 0]],
  ["Neck", "Spine2", [0, 0.14, 0]],
  ["Head", "Neck", [0, 0.1, 0]],
  ["HeadTop_End", "Head", [0, 0.23, 0]],
  ["LeftEye", "Head", [0.032, 0.12, 0.094]],
  ["RightEye", "Head", [-0.032, 0.12, 0.094]],
  ["LeftShoulder", "Spine2", [0.06, 0.1, 0]],
  ["LeftArm", "LeftShoulder", [0.12, 0, 0]],
  ["LeftForeArm", "LeftArm", [0.27, 0, 0]],
  ["LeftHand", "LeftForeArm", [0.25, 0, 0]],
  ["RightShoulder", "Spine2", [-0.06, 0.1, 0]],
  ["RightArm", "RightShoulder", [-0.12, 0, 0]],
  ["RightForeArm", "RightArm", [-0.27, 0, 0]],
  ["RightHand", "RightForeArm", [-0.25, 0, 0]],
  ["LeftUpLeg", "Hips", [0.09, -0.05, 0]],
  ["LeftLeg", "LeftUpLeg", [0, -0.43, 0]],
  ["LeftFoot", "LeftLeg", [0, -0.42, 0]],
  ["LeftToeBase", "LeftFoot", [0, -0.07, 0.12]],
  ["RightUpLeg", "Hips", [-0.09, -0.05, 0]],
  ["RightLeg", "RightUpLeg", [0, -0.43, 0]],
  ["RightFoot", "RightLeg", [0, -0.42, 0]],
  ["RightToeBase", "RightFoot", [0, -0.07, 0.12]],
];

const BONES = MANNEQUIN_BONES;
const JOINT = new Map(BONES.map(([name], i) => [name, i]));

function globalPositions(): Vec3[] {
  const out: Vec3[] = [];
  for (const [, parent, [x, y, z]] of BONES) {
    const p = parent === null ? [0, 0, 0] : out[JOINT.get(parent)!];
    out.push([p[0] + x, p[1] + y, p[2] + z]);
  }
  return out;
}

// ── Geometry ─────────────────────────────────────────────────────────────────

type Vertex = { p: Vec3; tag: string; c: Vec3; r: Vec3 };

class Geometry {
  positions: number[] = [];
  normals: number[] = [];
  indices: number[] = [];
  joints: number[] = [];
  vertices: Vertex[] = [];

  private add(p: Vec3, n: Vec3, joint: number, v: Omit<Vertex, "p">) {
    this.positions.push(...p);
    this.normals.push(...n);
    this.joints.push(joint);
    this.vertices.push({ p, ...v });
    return this.vertices.length - 1;
  }

  box(center: Vec3, size: Vec3, joint: string, tag: string) {
    const h = size.map((s) => s / 2) as Vec3;
    const faces: [Vec3, Vec3, Vec3][] = [
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      [
        [-1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 0],
        [0, 0, 1],
        [1, 0, 0],
      ],
      [
        [0, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
      ],
      [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, -1],
        [0, 1, 0],
        [1, 0, 0],
      ],
    ];
    for (const [n, u, v] of faces) {
      const base = this.vertices.length;
      for (const [su, sv] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const p = [0, 1, 2].map((k) => center[k] + h[k] * (n[k] + u[k] * su + v[k] * sv)) as Vec3;
        this.add(p, n, JOINT.get(joint)!, { tag, c: center, r: h });
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  ellipsoid(center: Vec3, radii: Vec3, joint: string, tag: string, segments = 20, rings = 14) {
    const base = this.vertices.length;
    for (let r = 0; r <= rings; r++) {
      const theta = (r / rings) * Math.PI;
      for (let s = 0; s <= segments; s++) {
        const phi = (s / segments) * Math.PI * 2;
        const d: Vec3 = [
          Math.sin(theta) * Math.cos(phi),
          Math.cos(theta),
          Math.sin(theta) * Math.sin(phi),
        ];
        const p = [0, 1, 2].map((k) => center[k] + d[k] * radii[k]) as Vec3;
        const raw = [0, 1, 2].map((k) => d[k] / radii[k]);
        const len = Math.hypot(...raw) || 1;
        this.add(p, raw.map((x) => x / len) as Vec3, JOINT.get(joint)!, {
          tag,
          c: center,
          r: radii,
        });
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = base + r * (segments + 1) + s;
        const b = a + segments + 1;
        this.triangle(a, b, a + 1);
        this.triangle(a + 1, b, b + 1);
      }
    }
  }

  /** Adds a triangle facing outward (winding fixed from the vertex normals), skipping degenerate ones. */
  private triangle(a: number, b: number, c: number) {
    const P = (i: number) => this.vertices[i].p;
    const [pa, pb, pc] = [P(a), P(b), P(c)];
    const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-12) return;
    const N = (i: number) => this.normals.slice(i * 3, i * 3 + 3);
    const avg = [0, 1, 2].map((k) => N(a)[k] + N(b)[k] + N(c)[k]);
    const facing = n[0] * avg[0] + n[1] * avg[1] + n[2] * avg[2];
    if (facing >= 0) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }

  primitive(material: number, targets?: ((v: Vertex) => Vec3)[]): PrimitiveInput {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      indices: new Uint16Array(this.indices),
      joints: new Uint8Array(this.joints),
      material,
      targets: targets?.map((f) => {
        const out = new Float32Array(this.vertices.length * 3);
        this.vertices.forEach((v, i) => {
          const d = f(v);
          out[i * 3] = d[0];
          out[i * 3 + 1] = d[1];
          out[i * 3 + 2] = d[2];
        });
        return out;
      }),
    };
  }
}

// ── Face deformations ────────────────────────────────────────────────────────

const ZERO: Vec3 = [0, 0, 0];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const MOUTH_RX = 0.022;

/** Lower face that follows the jaw. */
function jawWeight(v: Vertex): number {
  if (v.tag !== "head") return 0;
  return clamp01((1.645 - v.p[1]) / 0.05) * clamp01(v.p[2] / 0.06);
}

function cheekWeight(v: Vertex, side: 1 | -1): number {
  if (v.tag !== "head" || Math.sign(v.p[0]) !== side) return 0;
  const [x, y, z] = v.p;
  return (
    clamp01((Math.abs(x) - 0.03) / 0.02) *
    clamp01(1 - Math.abs(y - 1.645) / 0.04) *
    clamp01(z / 0.05)
  );
}

type MouthShape = {
  open?: number;
  wide?: number;
  round?: number;
  forward?: number;
  flatten?: number;
  cornersUp?: number;
  cornersOut?: number;
  jaw?: number;
  side?: 1 | -1;
  half?: "top" | "bottom";
  shift?: number;
};

function mouth(s: MouthShape) {
  return (v: Vertex): Vec3 => {
    if (v.tag === "head") {
      const w = jawWeight(v);
      return [(s.shift ?? 0) * w, -(s.jaw ?? 0) * w, 0];
    }
    if (v.tag !== "mouth") return ZERO;
    const rx = v.p[0] - v.c[0];
    const ry = v.p[1] - v.c[1];
    if (s.side && Math.sign(rx) !== s.side) return ZERO;
    if (s.half === "top" && ry < 0) return ZERO;
    if (s.half === "bottom" && ry > 0) return ZERO;
    let dx = s.shift ?? 0;
    let dy = 0;
    let dz = 0;
    if (s.open) dy += ry < 0 ? -s.open : s.open * 0.25;
    if (s.wide) dx += rx * s.wide;
    if (s.round) {
      dx -= rx * s.round;
      dy += ry * s.round * 0.5;
    }
    if (s.forward) dz += s.forward;
    if (s.flatten) dy -= ry * s.flatten;
    const corner = Math.abs(rx) / MOUTH_RX;
    if (s.cornersUp) dy += s.cornersUp * corner * corner;
    if (s.cornersOut) dx += Math.sign(rx) * s.cornersOut * corner;
    return [dx, dy, dz];
  };
}

/** Moves the vertices of one tagged part. */
const part = (tag: string, f: (v: Vertex) => Vec3) => (v: Vertex) => (v.tag === tag ? f(v) : ZERO);
const both =
  (...fs: ((v: Vertex) => Vec3)[]) =>
  (v: Vertex) =>
    fs.reduce((acc, f) => add(acc, f(v)), ZERO);

function eye(side: "L" | "R", f: (v: Vertex, inward: number) => Vec3) {
  return part(side === "L" ? "eyeL" : "eyeR", (v) => f(v, side === "L" ? -1 : 1));
}

function brow(side: "L" | "R", f: (v: Vertex) => Vec3) {
  return part(side === "L" ? "browL" : "browR", f);
}

/** 0 at the inner end of a brow, 1 at the outer end. */
const outerness = (v: Vertex) =>
  clamp01((Math.abs(v.p[0]) - Math.abs(v.c[0]) + v.r[0]) / (2 * v.r[0]));

const FACE_TARGETS: Record<string, (v: Vertex) => Vec3> = {};
for (const S of ["L", "R"] as const) {
  const Side = S === "L" ? "Left" : "Right";
  const sign = S === "L" ? 1 : -1;
  FACE_TARGETS[`eyeBlink${Side}`] = eye(S, (v) => [0, (v.c[1] - v.p[1]) * 0.92, -0.002]);
  FACE_TARGETS[`eyeWide${Side}`] = eye(S, (v) => [0, (v.p[1] - v.c[1]) * 0.5, 0]);
  FACE_TARGETS[`eyeSquint${Side}`] = eye(S, (v) => [0, (v.c[1] - v.p[1]) * 0.35, 0]);
  FACE_TARGETS[`eyeLookUp${Side}`] = eye(S, () => [0, 0.003, 0]);
  FACE_TARGETS[`eyeLookDown${Side}`] = eye(S, () => [0, -0.003, 0]);
  FACE_TARGETS[`eyeLookIn${Side}`] = eye(S, (_v, inward) => [0.003 * inward, 0, 0]);
  FACE_TARGETS[`eyeLookOut${Side}`] = eye(S, (_v, inward) => [-0.003 * inward, 0, 0]);
  FACE_TARGETS[`browDown${Side}`] = brow(S, () => [0, -0.005, 0]);
  FACE_TARGETS[`browOuterUp${Side}`] = brow(S, (v) => [0, 0.008 * outerness(v), 0]);
  FACE_TARGETS[`cheekSquint${Side}`] = (v) => [0, 0.004 * cheekWeight(v, sign), 0];
  FACE_TARGETS[`noseSneer${Side}`] = part("nose", (v) =>
    Math.sign(v.p[0]) === sign ? [0, 0.003, 0] : ZERO,
  );
  FACE_TARGETS[`mouthSmile${Side}`] = both(
    mouth({ side: sign, cornersUp: 0.006, cornersOut: 0.003 }),
    (v) => [0, 0.002 * cheekWeight(v, sign), 0],
  );
  FACE_TARGETS[`mouthFrown${Side}`] = mouth({ side: sign, cornersUp: -0.005 });
  FACE_TARGETS[`mouthDimple${Side}`] = mouth({ side: sign, cornersOut: 0.003 });
  FACE_TARGETS[`mouthStretch${Side}`] = mouth({ side: sign, cornersOut: 0.006, cornersUp: -0.002 });
  FACE_TARGETS[`mouthPress${Side}`] = mouth({ side: sign, flatten: 0.5 });
  FACE_TARGETS[`mouthLowerDown${Side}`] = mouth({ side: sign, half: "bottom", open: 0.007 });
  FACE_TARGETS[`mouthUpperUp${Side}`] = mouth({ side: sign, half: "top", open: 0.02 });
}
Object.assign(FACE_TARGETS, {
  browInnerUp: (v: Vertex) =>
    v.tag === "browL" || v.tag === "browR" ? ([0, 0.008 * (1 - outerness(v)), 0] as Vec3) : ZERO,
  cheekPuff: (v: Vertex) => {
    const w = cheekWeight(v, 1) + cheekWeight(v, -1);
    return [Math.sign(v.p[0]) * 0.008 * w, 0, 0.003 * w] as Vec3;
  },
  jawOpen: mouth({ open: 0.014, jaw: 0.018 }),
  jawForward: both(mouth({ forward: 0.006 }), (v) => [0, 0, 0.008 * jawWeight(v)]),
  jawLeft: mouth({ shift: 0.008 }),
  jawRight: mouth({ shift: -0.008 }),
  mouthClose: mouth({ flatten: 0.85 }),
  mouthFunnel: mouth({ round: 0.4, open: 0.004, forward: 0.004 }),
  mouthPucker: mouth({ round: 0.55, forward: 0.006, flatten: 0.3 }),
  mouthLeft: part("mouth", () => [0.006, 0, 0]),
  mouthRight: part("mouth", () => [-0.006, 0, 0]),
  mouthRollLower: mouth({ half: "bottom", flatten: 0.4, forward: -0.002 }),
  mouthRollUpper: mouth({ half: "top", flatten: 0.4, forward: -0.002 }),
  mouthShrugLower: part("mouth", (v) => (v.p[1] < v.c[1] ? [0, 0.004, 0] : ZERO)),
  mouthShrugUpper: part("mouth", (v) => (v.p[1] > v.c[1] ? [0, 0.003, 0] : ZERO)),
  tongueOut: mouth({ open: 0.008, forward: 0.008, jaw: 0.008 }),
});

const VISEME_SHAPES: Record<Viseme, MouthShape | null> = {
  sil: null,
  PP: { flatten: 0.95, forward: 0.001 },
  FF: { flatten: 0.6, open: 0.002 },
  TH: { open: 0.006, forward: 0.003, jaw: 0.004 },
  DD: { open: 0.007, wide: 0.1, jaw: 0.006 },
  kk: { open: 0.01, jaw: 0.009 },
  CH: { round: 0.25, open: 0.008, forward: 0.004, jaw: 0.006 },
  SS: { wide: 0.18, open: 0.004, jaw: 0.003 },
  nn: { open: 0.006, jaw: 0.005 },
  RR: { round: 0.2, open: 0.008, jaw: 0.006 },
  aa: { open: 0.02, wide: 0.06, jaw: 0.02 },
  E: { open: 0.012, wide: 0.2, jaw: 0.011 },
  I: { open: 0.006, wide: 0.3, jaw: 0.005 },
  O: { round: 0.35, open: 0.016, forward: 0.003, jaw: 0.014 },
  U: { round: 0.5, open: 0.006, forward: 0.006, jaw: 0.005 },
};

export const MANNEQUIN_TARGET_NAMES = [...ARKIT_BLENDSHAPES, ...VISEMES.map(visemeMorphName)];

const TARGET_FUNCTIONS = [
  ...ARKIT_BLENDSHAPES.map((name) => FACE_TARGETS[name] ?? (() => ZERO)),
  ...VISEMES.map((v) => {
    const shape = VISEME_SHAPES[v];
    return shape ? mouth(shape) : () => ZERO;
  }),
];

// ── Assembly ─────────────────────────────────────────────────────────────────

type RGB = [number, number, number];
const SKIN: RGB[] = [
  [0.93, 0.76, 0.64],
  [0.85, 0.64, 0.5],
  [0.7, 0.5, 0.37],
  [0.52, 0.36, 0.25],
  [0.38, 0.25, 0.17],
];
const SHIRT: RGB[] = [
  [0.16, 0.27, 0.52],
  [0.52, 0.18, 0.2],
  [0.18, 0.4, 0.32],
  [0.33, 0.33, 0.37],
  [0.56, 0.46, 0.24],
];
const HAIR: RGB[] = [
  [0.1, 0.07, 0.05],
  [0.28, 0.17, 0.09],
  [0.45, 0.33, 0.2],
  [0.55, 0.55, 0.55],
];

export type MannequinOptions = {
  /** Picks colors deterministically (e.g. from the teacher's id). */
  seed: number;
  /** "statue": marble-like look for historical figures. */
  look: "person" | "statue";
};

const STONES: RGB[] = [
  [0.86, 0.84, 0.8], // marble
  [0.8, 0.7, 0.55], // sandstone
  [0.55, 0.4, 0.24], // bronze
  [0.72, 0.72, 0.7], // granite
];

export function buildMannequinGlb({ seed, look }: MannequinOptions): Uint8Array {
  const pick = <T>(list: T[], salt: number) => list[Math.abs(seed + salt * 7919) % list.length];
  // Statues: marble, sandstone or bronze, picked from the name; shades derive from it.
  const statue = pick(STONES, 4);
  const shade = (k: number): RGB => [statue[0] * k, statue[1] * k, statue[2] * k];
  const skin = look === "statue" ? statue : pick(SKIN, 1);
  const shirt = look === "statue" ? shade(0.97) : pick(SHIRT, 2);
  const hair = look === "statue" ? shade(0.92) : pick(HAIR, 3);
  const pants: RGB = look === "statue" ? shade(0.95) : [0.13, 0.13, 0.15];
  const shoes: RGB = look === "statue" ? shade(0.9) : [0.08, 0.06, 0.05];
  const dark: RGB = look === "statue" ? [0.55, 0.53, 0.5] : [0.08, 0.06, 0.06];

  const b = new GlbBuilder("BEAI mannequin de démonstration 1.0");
  const m = {
    skin: b.material("Peau", [...skin, 1], 0.7),
    shirt: b.material("Haut", [...shirt, 1]),
    pants: b.material("Pantalon", [...pants, 1]),
    shoes: b.material("Chaussures", [...shoes, 1], 0.5),
    dark: b.material("Traits", [...dark, 1], 0.4),
    hair: b.material("Cheveux", [...hair, 1], 0.9),
  };

  // Skeleton.
  const globals = globalPositions();
  const nodes = BONES.map(([name, , offset]) =>
    b.node({ name: `mixamorig:${name}`, translation: offset }),
  );
  BONES.forEach(([, parent], i) => {
    if (parent === null) return;
    const parentNode = b.json.nodes[nodes[JOINT.get(parent)!]] as { children?: number[] };
    (parentNode.children ??= []).push(nodes[i]);
  });
  const ibm = new Float32Array(BONES.length * 16);
  globals.forEach(([x, y, z], i) => {
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], i * 16);
  });
  const rig = b.skin(nodes, ibm, nodes[0]);

  // Body: rigid boxes, one material per primitive.
  const shirtG = new Geometry();
  const pantsG = new Geometry();
  const skinG = new Geometry();
  const shoesG = new Geometry();
  shirtG.box([0, 1.12, 0], [0.28, 0.14, 0.17], "Spine", "body");
  shirtG.box([0, 1.25, 0], [0.31, 0.13, 0.19], "Spine1", "body");
  shirtG.box([0, 1.37, 0], [0.34, 0.14, 0.2], "Spine2", "body");
  pantsG.box([0, 0.98, 0], [0.3, 0.16, 0.18], "Hips", "body");
  skinG.box([0, 1.52, 0], [0.08, 0.1, 0.08], "Neck", "body");
  for (const [S, s] of [
    ["Left", 1],
    ["Right", -1],
  ] as const) {
    shirtG.box([0.13 * s, 1.43, 0], [0.12, 0.08, 0.12], `${S}Shoulder`, "body");
    shirtG.box([0.315 * s, 1.44, 0], [0.27, 0.085, 0.085], `${S}Arm`, "body");
    shirtG.box([0.575 * s, 1.44, 0], [0.25, 0.07, 0.07], `${S}ForeArm`, "body");
    skinG.box([0.78 * s, 1.44, 0], [0.16, 0.025, 0.08], `${S}Hand`, "body");
    pantsG.box([0.09 * s, 0.735, 0], [0.13, 0.43, 0.14], `${S}UpLeg`, "body");
    pantsG.box([0.09 * s, 0.31, 0], [0.1, 0.42, 0.11], `${S}Leg`, "body");
    shoesG.box([0.09 * s, 0.05, 0.06], [0.09, 0.08, 0.22], `${S}Foot`, "body");
    shoesG.box([0.09 * s, 0.03, 0.2], [0.09, 0.05, 0.07], `${S}ToeBase`, "body");
  }
  const body = b.mesh("Corps", [
    shirtG.primitive(m.shirt),
    pantsG.primitive(m.pants),
    skinG.primitive(m.skin),
    shoesG.primitive(m.shoes),
  ]);

  // Head: skin, facial features and hair, all carrying the same morph targets.
  const headG = new Geometry();
  headG.ellipsoid([0, 1.69, 0.005], [0.085, 0.115, 0.1], "Head", "head", 28, 20);
  headG.box([0, 1.672, 0.1], [0.018, 0.035, 0.03], "Head", "nose");
  headG.ellipsoid([0.085, 1.68, 0], [0.012, 0.025, 0.018], "Head", "ear", 10, 6);
  headG.ellipsoid([-0.085, 1.68, 0], [0.012, 0.025, 0.018], "Head", "ear", 10, 6);
  const featuresG = new Geometry();
  featuresG.ellipsoid([0.032, 1.7, 0.094], [0.012, 0.009, 0.007], "Head", "eyeL", 12, 8);
  featuresG.ellipsoid([-0.032, 1.7, 0.094], [0.012, 0.009, 0.007], "Head", "eyeR", 12, 8);
  featuresG.ellipsoid([0, 1.623, 0.088], [MOUTH_RX, 0.006, 0.006], "Head", "mouth", 16, 8);
  featuresG.box([0.033, 1.722, 0.095], [0.026, 0.005, 0.006], "Head", "browL");
  featuresG.box([-0.033, 1.722, 0.095], [0.026, 0.005, 0.006], "Head", "browR");
  const hairG = new Geometry();
  hairG.ellipsoid([0, 1.73, -0.02], [0.09, 0.085, 0.095], "Head", "hair", 20, 12);
  const head = b.mesh(
    "Tete",
    [
      headG.primitive(m.skin, TARGET_FUNCTIONS),
      featuresG.primitive(m.dark, TARGET_FUNCTIONS),
      hairG.primitive(m.hair, TARGET_FUNCTIONS),
    ],
    MANNEQUIN_TARGET_NAMES,
  );

  const bodyNode = b.node({ name: "Corps", mesh: body, skin: rig });
  const headNode = b.node({ name: "Tete", mesh: head, skin: rig });
  b.json.scenes[0].nodes.push(nodes[0], bodyNode, headNode);
  return b.toGlb();
}
