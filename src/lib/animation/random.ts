// Seeded randomness: the same seed gives the same blinks, glances and sway,
// so the engine is reproducible in tests while looking natural on screen.

export type Random = {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /** Standard normal (Box–Muller). */
  normal(): number;
  /** true with probability p. */
  chance(p: number): boolean;
};

export function seededRandom(seed: number): Random {
  // mulberry32
  let s = seed >>> 0 || 0x9e3779b9;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    normal: () => {
      const u = Math.max(1e-12, next());
      const v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    chance: (p) => next() < p,
  };
}

/** A stable 32-bit seed from a string (teacher id…). */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Smooth pseudo-noise in [-1, 1] from a few incommensurate sines: idle sway,
 * breathing irregularities, head micro-motion. `phases` come from a Random.
 */
export function wobble(tMs: number, periodMs: number, phases: [number, number, number]): number {
  const x = (tMs / periodMs) * 2 * Math.PI;
  return (
    0.55 * Math.sin(x + phases[0]) +
    0.3 * Math.sin(x * 2.13 + phases[1]) +
    0.15 * Math.sin(x * 3.71 + phases[2])
  );
}
