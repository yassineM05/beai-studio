import * as THREE from "three";
import { normalizeBoneName } from "@/lib/ai/visemes";
import { BONES, type BoneName, type Frame } from "@/lib/animation";

// Applies AnimationDirector frames to a loaded avatar. Works with any
// Mixamo-named rig: bone deltas are expressed in character space (from the
// T-pose rest) and converted per bone with its parent's rest orientation:
//   local = P⁻¹ · D · P · L   (P: parent rest rotation in model space, L: rest local)
// An avatar delivered in A-pose is first straightened into a T-pose.

type RigBone = {
  bone: THREE.Bone;
  rest: THREE.Quaternion;
  parent: THREE.Quaternion;
  parentInv: THREE.Quaternion;
};

type MorphSlot = { influences: number[]; index: number };

export type AvatarRig = {
  apply(frame: Frame): void;
  /** Bones found (Mixamo names), for diagnostics. */
  bones: string[];
  morphs: string[];
  headHeight: number;
};

const ARM_CHAIN: [BoneName | "LeftHand" | "RightHand", string, THREE.Vector3][] = [
  ["LeftArm", "LeftForeArm", new THREE.Vector3(1, 0, 0)],
  ["LeftForeArm", "LeftHand", new THREE.Vector3(1, 0, 0)],
  ["RightArm", "RightForeArm", new THREE.Vector3(-1, 0, 0)],
  ["RightForeArm", "RightHand", new THREE.Vector3(-1, 0, 0)],
];

/** Rotation of `object` in the avatar root's space. */
function modelQuaternion(object: THREE.Object3D, rootInverse: THREE.Matrix4): THREE.Quaternion {
  const m = new THREE.Matrix4().multiplyMatrices(rootInverse, object.matrixWorld);
  const q = new THREE.Quaternion();
  m.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  return q;
}

function modelPosition(object: THREE.Object3D, rootInverse: THREE.Matrix4): THREE.Vector3 {
  return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(rootInverse, object.matrixWorld));
}

/** Arms not horizontal in the rest pose (A-pose): rotate them into a T-pose. */
function straightenArms(root: THREE.Object3D, byName: Map<string, THREE.Bone>) {
  for (const [name, childName, ideal] of ARM_CHAIN) {
    const bone = byName.get(name);
    const child = byName.get(childName);
    if (!bone || !child || !bone.parent) continue;
    root.updateMatrixWorld(true);
    const rootInverse = root.matrixWorld.clone().invert();
    const from = modelPosition(child, rootInverse).sub(modelPosition(bone, rootInverse)).normalize();
    if (from.angleTo(ideal) < THREE.MathUtils.degToRad(6)) continue;
    const fix = new THREE.Quaternion().setFromUnitVectors(from, ideal);
    const parent = modelQuaternion(bone.parent, rootInverse);
    // local' = P⁻¹ · fix · P · local
    bone.quaternion.premultiply(parent.clone()).premultiply(fix).premultiply(parent.clone().invert());
  }
  root.updateMatrixWorld(true);
}

export function createRig(root: THREE.Object3D): AvatarRig {
  const byName = new Map<string, THREE.Bone>();
  const slots = new Map<string, MorphSlot[]>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      const name = normalizeBoneName(o.name);
      if (!byName.has(name)) byName.set(name, o as THREE.Bone);
    }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
        const list = slots.get(name) ?? [];
        list.push({ influences: mesh.morphTargetInfluences, index });
        slots.set(name, list);
      }
    }
  });

  straightenArms(root, byName);
  const rootInverse = root.matrixWorld.clone().invert();

  const rig = new Map<BoneName, RigBone>();
  for (const name of BONES) {
    const bone = byName.get(name);
    if (!bone) continue;
    const parent = bone.parent ? modelQuaternion(bone.parent, rootInverse) : new THREE.Quaternion();
    rig.set(name, { bone, rest: bone.quaternion.clone(), parent, parentInv: parent.clone().invert() });
  }

  // Hips translation: character-space metres → the hips' parent space.
  const hips = byName.get("Hips");
  const hipsRest = hips?.position.clone() ?? new THREE.Vector3();
  const hipsParent = new THREE.Matrix4();
  if (hips?.parent) hipsParent.multiplyMatrices(rootInverse, hips.parent.matrixWorld);
  const hipsParentRot = new THREE.Quaternion();
  const hipsParentScale = new THREE.Vector3(1, 1, 1);
  hipsParent.decompose(new THREE.Vector3(), hipsParentRot, hipsParentScale);
  const hipsParentRotInv = hipsParentRot.clone().invert();

  const head = byName.get("Head");
  const headHeight = head ? modelPosition(head, rootInverse).y : 1.6;
  const morphNames = [...slots.keys()];
  const all = [...slots.values()].flat();

  const delta = new THREE.Quaternion();
  const offset = new THREE.Vector3();

  return {
    bones: [...byName.keys()],
    morphs: morphNames,
    headHeight,
    apply(frame: Frame) {
      for (const [name, r] of rig) {
        const q = frame.bones[name];
        delta.set(q[0], q[1], q[2], q[3]);
        r.bone.quaternion.copy(r.parentInv).multiply(delta).multiply(r.parent).multiply(r.rest);
      }
      if (hips) {
        offset.set(frame.hipsOffset[0], frame.hipsOffset[1], frame.hipsOffset[2]).applyQuaternion(hipsParentRotInv);
        offset.set(offset.x / hipsParentScale.x, offset.y / hipsParentScale.y, offset.z / hipsParentScale.z);
        hips.position.copy(hipsRest).add(offset);
      }
      for (const slot of all) slot.influences[slot.index] = 0;
      for (const name in frame.morphs) {
        const list = slots.get(name);
        if (list) for (const slot of list) slot.influences[slot.index] = frame.morphs[name];
      }
    },
  };
}
