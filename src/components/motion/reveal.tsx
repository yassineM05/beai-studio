"use client";

import * as React from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { ease, stagger } from "@/lib/motion";

/** Fades and lifts content into view once, when it scrolls into the viewport. */
export function Reveal({
  children,
  delay = 0,
  y = 16,
  className,
  as = "div",
  ...rest
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: "div" | "section" | "li" | "span";
} & Omit<HTMLMotionProps<"div">, "children">) {
  const Comp = motion[as] as typeof motion.div;
  return (
    <Comp
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, ease: ease.out, delay }}
      className={className}
      {...rest}
    >
      {children}
    </Comp>
  );
}

/** Parent that staggers its <StaggerItem> children into view. */
export function Stagger({
  children,
  className,
  gap = 0.06,
  delay = 0,
  inView = true,
}: {
  children: React.ReactNode;
  className?: string;
  gap?: number;
  delay?: number;
  inView?: boolean;
}) {
  return (
    <motion.div
      variants={stagger(gap, delay)}
      initial="hidden"
      {...(inView ? { whileInView: "show", viewport: { once: true, margin: "-40px" } } : { animate: "show" })}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
  ...rest
}: { children: React.ReactNode; className?: string } & Omit<HTMLMotionProps<"div">, "children">) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 12 },
        show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: ease.out } },
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Entrance used by every app page (via template.tsx). */
export function PageTransition({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: ease.out }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
