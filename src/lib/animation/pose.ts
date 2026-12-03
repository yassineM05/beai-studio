import type { MannerProfile } from "../ai/manner-profile.ts";
import {
  IDENTITY,
  euler,
  fromTo,
  lerp,
  mirror,
  mul,
  nlerp3,
  normalize,
  rotX,
  rotY,
  rotZ,
  type Quat,
  type Vec3,
} from "./math.ts";

// A body pose as a few meaningful parameters (arm direction, elbow bend…),
// blended between layers, then turned into bone rotations. Rotations are
// deltas from the T-pose rest, in character space; the renderer applies them
// to any Mixamo-named rig (see applyFrame in the classroom).

export const BONES = [
  "Hips",
  "Spine",
  "Spine1",
  "Spine2",
  "Neck",
  "Head",
  "LeftShoulder",
  "LeftArm",
  "LeftForeArm",
  "LeftHand",
  "RightShoulder",
  "RightArm",
  "RightForeArm",
  "RightHand",
] as const;
export type BoneName = (typeof BONES)[number];

/** One arm, described for the LEFT arm; the right arm is mirrored. */
export type ArmPose = {
  /** Upper-arm direction: x = away from the body, y = up, z = forward. */
  dir: Vec3;
  /** Upper-arm twist about its own axis, degrees (positive = inward). */
  twist: number;
  /** Elbow flexion, degrees (0 = straight arm). */
  elbow: number;
  /** Forearm roll, degrees (positive = palm turns up). */
  roll: number;
  /** Wrist flexion toward the palm, degrees. */
  wrist: number;
  /** Shoulder (clavicle) lift, degrees. */
  lift: number;
};

/** Pitch (+ = forward/down), yaw (+ = toward the character's left), roll (+ = tilt to its right). */
export type Angles = { pitch: number; yaw: number; roll: number };

export type Pose = {
  /** Hips translation in metres, character space. */
  hips: Vec3;
  hipsAngles: Angles;
  /** Whole spine bend, spread over Spine, Spine1 and Spine2. */
  spine: Angles;
  neck: Angles;
  head: Angles;
  left: ArmPose;
  right: ArmPose;
};

export type BonePose = { bones: Record<BoneName, Quat>; hipsOffset: Vec3 };

const zero = (): Angles => ({ pitch: 0, yaw: 0, roll: 0 });

export function arm(dir: Vec3, elbow: number, extra: Partial<Omit<ArmPose, "dir" | "elbow">> = {}): ArmPose {
  return { dir: normalize(dir), elbow, twist: 0, roll: 0, wrist: 0, lift: 0, ...extra };
}

/** Arms hanging relaxed. */
export const ARMS_DOWN = arm([0.13, -1, 0.04], 10, { twist: 10, wrist: 6 });

export const RESTING_ARMS: Record<MannerProfile["body"]["restingHands"], { left: ArmPose; right: ArmPose }> = {
  by_sides: { left: ARMS_DOWN, right: ARMS_DOWN },
  // Hands joined in front of the belly.
  clasped_front: {
    left: arm([0.08, -1, 0.3], 82, { twist: 62, roll: 8, wrist: 5 }),
    right: arm([0.08, -1, 0.3], 82, { twist: 62, roll: 8, wrist: 5 }),
  },
  // Forearms forward, hands resting as on a desk or lectern.
  on_desk: {
    left: arm([0.16, -1, 0.28], 72, { twist: 22, roll: -10, wrist: -8 }),
    right: arm([0.16, -1, 0.28], 72, { twist: 22, roll: -10, wrist: -8 }),
  },
  // The right hand holds a marker at chest height; the left hangs.
  holding_marker: {
    left: ARMS_DOWN,
    right: arm([0.18, -1, 0.32], 95, { twist: 30, roll: 30, wrist: 10 }),
  },
  // Elbows out and slightly back, hands at the hip pockets.
  in_pockets: {
    left: arm([0.25, -1, -0.15], 48, { twist: 68, wrist: 10 }),
    right: arm([0.25, -1, -0.15], 48, { twist: 68, wrist: 10 }),
  },
};

const POSTURE: Record<MannerProfile["body"]["posture"], { spine: Angles; head: Angles }> = {
  upright: { spine: { pitch: -1, yaw: 0, roll: 0 }, head: zero() },
  relaxed: { spine: { pitch: 2, yaw: 0, roll: 0 }, head: { pitch: -1, yaw: 0, roll: 0 } },
  leaning_forward: { spine: { pitch: 7, yaw: 0, roll: 0 }, head: { pitch: -5, yaw: 0, roll: 0 } },
};

/** The teacher's rest pose: posture and resting hands from the manner profile. */
export function restPose(manner: MannerProfile): Pose {
  const arms = RESTING_ARMS[manner.body.restingHands];
  const posture = POSTURE[manner.body.posture];
  // A left-handed teacher holds the marker in the left hand.
  const swap = manner.body.restingHands === "holding_marker" && manner.body.dominantHand === "left";
  return {
    hips: [0, 0, 0],
    hipsAngles: zero(),
    spine: { ...posture.spine },
    neck: zero(),
    head: { ...posture.head },
    left: { ...(swap ? arms.right : arms.left) },
    right: { ...(swap ? arms.left : arms.right) },
  };
}

export function clonePose(p: Pose): Pose {
  return {
    hips: [...p.hips],
    hipsAngles: { ...p.hipsAngles },
    spine: { ...p.spine },
    neck: { ...p.neck },
    head: { ...p.head },
    left: { ...p.left, dir: [...p.left.dir] },
    right: { ...p.right, dir: [...p.right.dir] },
  };
}

export function blendArm(a: ArmPose, b: ArmPose, k: number): ArmPose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  return {
    dir: nlerp3(a.dir, b.dir, k),
    twist: lerp(a.twist, b.twist, k),
    elbow: lerp(a.elbow, b.elbow, k),
    roll: lerp(a.roll, b.roll, k),
    wrist: lerp(a.wrist, b.wrist, k),
    lift: lerp(a.lift, b.lift, k),
  };
}

export function addAngles(a: Angles, b: Angles, k = 1): Angles {
  return { pitch: a.pitch + b.pitch * k, yaw: a.yaw + b.yaw * k, roll: a.roll + b.roll * k };
}

const LEFT_REST: Vec3 = [1, 0, 0];

/** Left-arm rotations; the right arm uses the mirror of the same pose. */
function armQuats(p: ArmPose): { shoulder: Quat; arm: Quat; fore: Quat; hand: Quat } {
  return {
    shoulder: rotZ(p.lift),
    // Twist first (about the T-pose arm axis), then swing onto the direction.
    arm: mul(fromTo(LEFT_REST, p.dir), rotX(p.twist)),
    // Roll about the forearm axis, then bend the elbow forward.
    fore: mul(rotY(-p.elbow), rotX(-p.roll)),
    hand: rotZ(-p.wrist),
  };
}

const anglesQuat = (a: Angles) => euler(a.pitch, a.yaw, a.roll);

export function poseToBones(p: Pose): BonePose {
  const l = armQuats(p.left);
  const r = armQuats(p.right);
  const spinePart = (k: number) => euler(p.spine.pitch * k, p.spine.yaw * k, p.spine.roll * k);
  return {
    hipsOffset: [...p.hips],
    bones: {
      Hips: anglesQuat(p.hipsAngles),
      Spine: spinePart(0.3),
      Spine1: spinePart(0.35),
      Spine2: spinePart(0.35),
      Neck: anglesQuat(p.neck),
      Head: anglesQuat(p.head),
      LeftShoulder: l.shoulder,
      LeftArm: l.arm,
      LeftForeArm: l.fore,
      LeftHand: l.hand,
      RightShoulder: mirror(r.shoulder),
      RightArm: mirror(r.arm),
      RightForeArm: mirror(r.fore),
      RightHand: mirror(r.hand),
    },
  };
}

export const NO_ROTATION = IDENTITY;
