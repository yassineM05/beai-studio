import { MANNEQUIN_BONES } from "../src/server/ai/adapters/mock/mannequin.ts";
import { IDENTITY, add, mul, rotate, type Quat, type Vec3 } from "../src/lib/animation/math.ts";

/**
 * Forward kinematics on the demonstration mannequin (T-pose rest, no rest
 * rotations): joint positions in metres for a set of bone deltas, as the
 * renderer would place them. Lets tests check where hands and head end up.
 */
export function jointPositions(bones: Partial<Record<string, Quat>>, hipsOffset: Vec3 = [0, 0, 0]): Record<string, Vec3> {
  const world: Record<string, Quat> = {};
  const pos: Record<string, Vec3> = {};
  for (const [name, parent, offset] of MANNEQUIN_BONES) {
    const delta = bones[name] ?? IDENTITY;
    if (parent === null) {
      world[name] = delta;
      pos[name] = add(offset, hipsOffset);
    } else {
      pos[name] = add(pos[parent], rotate(world[parent], offset));
      world[name] = mul(world[parent], delta);
    }
  }
  // Fingertips: a point 9 cm past each wrist, along the hand.
  pos.LeftFingers = add(pos.LeftHand, rotate(world.LeftHand, [0.09, 0, 0]));
  pos.RightFingers = add(pos.RightHand, rotate(world.RightHand, [-0.09, 0, 0]));
  return pos;
}
