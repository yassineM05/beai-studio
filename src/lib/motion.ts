import type { Transition, Variants } from "motion/react";

/**
 * BEAI motion language.
 * - One easing family (quint-out) for entrances, a gentle in-out for state swaps.
 * - Four durations. Nothing in the product animates slower than `slower`.
 * - Springs for anything that follows the pointer or changes layout.
 * Reduced motion is handled globally by <MotionConfig reducedMotion="user">,
 * which keeps opacity fades and drops transforms.
 */
export const ease = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
  in: [0.55, 0, 1, 0.45],
} as const;

export const dur = {
  fast: 0.12,
  base: 0.2,
  slow: 0.32,
  slower: 0.5,
} as const;

export const spring = {
  snappy: { type: "spring", stiffness: 520, damping: 38, mass: 0.7 },
  smooth: { type: "spring", stiffness: 320, damping: 32 },
  soft: { type: "spring", stiffness: 180, damping: 24 },
} satisfies Record<string, Transition>;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.44, ease: ease.out } },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: dur.slow, ease: ease.out } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: { duration: dur.slow, ease: ease.out } },
};

export function stagger(staggerChildren = 0.05, delayChildren = 0): Variants {
  return {
    hidden: {},
    show: { transition: { staggerChildren, delayChildren } },
  };
}

/** Direction-aware slide used between wizard steps and tab panels. */
export const slide: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir > 0 ? 28 : -28 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.4, ease: ease.out } },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir > 0 ? -20 : 20,
    transition: { duration: dur.base, ease: ease.in },
  }),
};
