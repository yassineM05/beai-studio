"use client";

import * as React from "react";
import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";
import { Tooltip } from "./overlay";

/* ---------------------------------- Badge --------------------------------- */

type Tone = "neutral" | "cobalt" | "ember" | "success" | "warning" | "danger" | "inverse";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-muted border-line",
  cobalt: "bg-cobalt-soft text-cobalt-fg border-transparent",
  ember: "bg-ember-soft text-ember-fg border-transparent",
  success: "bg-success-soft text-success-fg border-transparent",
  warning: "bg-warning-soft text-warning-fg border-transparent",
  danger: "bg-danger-soft text-danger-fg border-transparent",
  inverse: "bg-inverse text-inverse-fg border-transparent",
};

const dotClasses: Record<Tone, string> = {
  neutral: "bg-fg-subtle",
  cobalt: "bg-cobalt",
  ember: "bg-ember",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  inverse: "bg-inverse-fg",
};

export function Badge({
  tone = "neutral",
  dot,
  pulse,
  className,
  children,
  size = "md",
  onMedia,
}: {
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  children: React.ReactNode;
  size?: "sm" | "md";
  /** Sits on a photo or portrait: adds an opaque surface underlay so tinted tones stay legible in both themes. */
  onMedia?: boolean;
}) {
  const badge = (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap [&_svg]:size-3",
        size === "md" ? "h-[22px] px-2 text-xs" : "h-[18px] px-1.5 text-[11px]",
        toneClasses[tone],
        className,
      )}
    >
      {dot && (
        <span
          className={cn("size-1.5 rounded-full", dotClasses[tone], pulse && "animate-pulse-dot")}
          style={pulse ? { color: "currentColor" } : undefined}
        />
      )}
      {children}
    </span>
  );
  return onMedia ? (
    <span className="bg-surface inline-flex rounded-full shadow-sm">{badge}</span>
  ) : (
    badge
  );
}

/** Shown wherever an output comes from a mock AI adapter, so nobody mistakes it for a real model. */
export function MockBadge({
  className,
  label = "Simulation",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <Tooltip content="Produit par un adaptateur de démonstration, pas par un vrai modèle d'IA.">
      <span
        tabIndex={0}
        className={cn(
          "border-warning/50 bg-warning-soft text-warning-fg inline-flex h-5 items-center gap-1 rounded-full border border-dashed px-1.5 text-[10.5px] font-medium tracking-wide uppercase",
          className,
        )}
      >
        <FlaskConical className="size-3" />
        {label}
      </span>
    </Tooltip>
  );
}

/* ---------------------------------- Card ---------------------------------- */

export function Card({
  className,
  interactive,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "border-line bg-surface edge-highlight rounded-xl border",
        interactive &&
          "hover:border-line-strong transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px hover:shadow-md",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
  icon,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 px-5 pt-4 pb-3", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && <div className="text-fg-muted mt-0.5 [&_svg]:size-4">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-fg text-sm font-semibold tracking-tight">{title}</h3>
          {description && <p className="text-fg-muted mt-0.5 text-[13px]">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/* -------------------------------- Skeleton -------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />;
}

/* -------------------------------- Progress -------------------------------- */

export function Progress({
  value,
  className,
  tone = "cobalt",
  size = "md",
  indeterminate,
  label,
}: {
  value: number; // 0–1
  className?: string;
  tone?: "cobalt" | "ember" | "success" | "danger" | "warning" | "fg";
  size?: "xs" | "sm" | "md";
  indeterminate?: boolean;
  label?: string;
}) {
  const color = {
    cobalt: "bg-cobalt",
    ember: "bg-ember",
    success: "bg-success",
    danger: "bg-danger",
    warning: "bg-warning",
    fg: "bg-fg",
  }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(value * 100)}
      className={cn(
        "bg-surface-3 relative w-full overflow-hidden rounded-full",
        size === "xs" ? "h-1" : size === "sm" ? "h-1.5" : "h-2",
        className,
      )}
    >
      {indeterminate ? (
        <div
          className={cn("absolute inset-y-0 w-1/3 rounded-full", color)}
          style={{ animation: "indeterminate 1.4s var(--ease-in-out) infinite" }}
        />
      ) : (
        <motion.div
          className={cn("absolute inset-y-0 left-0 rounded-full", color)}
          initial={false}
          animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
    </div>
  );
}

export function ProgressRing({
  value,
  size = 160,
  stroke = 10,
  tone = "cobalt",
  children,
  className,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: "cobalt" | "ember" | "success" | "danger";
  children?: React.ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = {
    cobalt: "var(--cobalt)",
    ember: "var(--ember)",
    success: "var(--success)",
    danger: "var(--danger)",
  }[tone];
  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))), stroke: color }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/* ----------------------------- Animated number ---------------------------- */

export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString("en-US"),
  className,
  duration = 1.1,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  React.useEffect(() => {
    if (!inView) return;
    const controls = animate(mv, value, { duration, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [inView, value, mv, duration]);
  return (
    <motion.span ref={ref} className={cn("tabular", className)}>
      {text}
    </motion.span>
  );
}

/* ------------------------------- User avatar ------------------------------ */

export function UserAvatar({
  name,
  className,
  size = 32,
}: {
  name: string;
  className?: string;
  size?: number;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#E8C9A8] to-[#C98E6A] font-semibold text-[#3B2416] ring-1 ring-black/5",
        className,
      )}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/* ------------------------------- Empty state ------------------------------ */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "border-line-strong flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center",
        className,
      )}
    >
      {icon && (
        <div className="border-line bg-surface text-fg-muted mb-4 flex size-11 items-center justify-center rounded-xl border shadow-xs [&_svg]:size-5">
          {icon}
        </div>
      )}
      <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
      {description && (
        <p className="text-fg-muted mt-1 max-w-sm text-sm text-pretty">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

/* ---------------------------------- Misc ---------------------------------- */

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "border-line bg-surface-2 text-fg-muted inline-flex h-5 min-w-5 items-center justify-center rounded border px-1 font-mono text-[10px]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Separator({ className, vertical }: { className?: string; vertical?: boolean }) {
  return (
    <div
      role="separator"
      className={cn(vertical ? "w-px self-stretch" : "h-px w-full", "bg-line", className)}
    />
  );
}

export function SectionLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "text-fg-subtle text-[11px] font-semibold tracking-[0.08em] uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}
