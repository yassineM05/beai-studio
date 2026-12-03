// Minimal vector and quaternion math for the animation engine (no three.js:
// the engine runs and is tested without a renderer). Quaternions are
// [x, y, z, w]; angles are in degrees unless stated otherwise.
// Character space: Y up, the character faces +Z, its left is +X.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export const IDENTITY: Quat = [0, 0, 0, 1];
export const DEG = Math.PI / 180;

export const clamp = (x: number, min = 0, max = 1) => (x < min ? min : x > max ? max : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Smooth 0→1 ramp (Hermite). */
export const smoothstep = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};

export function normalize(v: Vec3): Vec3 {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** Linear blend of two directions, renormalized. */
export function nlerp3(a: Vec3, b: Vec3, k: number): Vec3 {
  return normalize([lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]);
}

export function axisAngle(axis: Vec3, degrees: number): Quat {
  const [x, y, z] = normalize(axis);
  const h = (degrees * DEG) / 2;
  const s = Math.sin(h);
  return [x * s, y * s, z * s, Math.cos(h)];
}

export const rotX = (deg: number): Quat => axisAngle([1, 0, 0], deg);
export const rotY = (deg: number): Quat => axisAngle([0, 1, 0], deg);
export const rotZ = (deg: number): Quat => axisAngle([0, 0, 1], deg);

/** a·b: rotation b, then rotation a. */
export function mul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

export function rotate(q: Quat, v: Vec3): Vec3 {
  const p = mul(mul(q, [v[0], v[1], v[2], 0]), conjugate(q));
  return [p[0], p[1], p[2]];
}

/** Shortest rotation taking unit direction `from` onto unit direction `to`. */
export function fromTo(from: Vec3, to: Vec3): Quat {
  const a = normalize(from);
  const b = normalize(to);
  const d = dot(a, b);
  if (d < -0.999999) {
    // Opposite: any perpendicular axis.
    const axis = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return axisAngle(axis, 180);
  }
  const c = cross(a, b);
  const q: Quat = [c[0], c[1], c[2], 1 + d];
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** Yaw (Y), then pitch (X), then roll (Z), in degrees: head and spine orientation. */
export function euler(pitch: number, yaw: number, roll: number): Quat {
  return mul(mul(rotY(yaw), rotX(pitch)), rotZ(roll));
}

/** Mirror a rotation across the character's median plane (left arm → right arm). */
export const mirror = (q: Quat): Quat => [q[0], -q[1], -q[2], q[3]];

export function angleBetween(a: Quat, b: Quat): number {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(clamp(d, -1, 1))) / DEG;
}

/**
 * Exponential smoothing toward a target, frame-rate independent: after
 * `tauMs` the gap has shrunk to ~37 %.
 */
export function approach(current: number, target: number, dtMs: number, tauMs: number): number {
  if (dtMs <= 0) return current;
  return target + (current - target) * Math.exp(-dtMs / Math.max(1, tauMs));
}
