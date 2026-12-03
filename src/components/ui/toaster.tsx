"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useToastStore, type Toast } from "@/stores/toast";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

const icons = {
  success: <CheckCircle2 className="size-[18px] text-success" />,
  error: <XCircle className="size-[18px] text-danger" />,
  warning: <AlertTriangle className="size-[18px] text-warning" />,
  info: <Info className="size-[18px] text-cobalt" />,
  loading: <Spinner className="size-[18px] text-fg-muted" />,
};

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const [paused, setPaused] = React.useState(false);

  React.useEffect(() => {
    if (!Number.isFinite(t.duration) || paused) return;
    const timer = setTimeout(() => dismiss(t.id), t.duration);
    return () => clearTimeout(timer);
  }, [t.duration, t.id, t.variant, paused, dismiss]);

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-3.5 pr-10 shadow-lg"
      role={t.variant === "error" ? "alert" : "status"}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={t.variant}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: "spring", stiffness: 500, damping: 26 }}
          className="mt-px"
        >
          {icons[t.variant]}
        </motion.span>
      </AnimatePresence>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg">{t.title}</p>
        {t.description && <div className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">{t.description}</div>}
        {t.action && (
          <button
            type="button"
            onClick={() => {
              t.action?.onClick();
              dismiss(t.id);
            }}
            className="mt-2 text-[13px] font-medium text-cobalt-fg hover:underline"
          >
            {t.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismiss(t.id)}
        className="absolute top-3 right-3 rounded-md p-1 text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
        aria-label="Fermer la notification"
      >
        <X className="size-3.5" />
      </button>
    </motion.li>
  );
}

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <ol
      aria-live="polite"
      className={cn(
        "pointer-events-none fixed top-4 right-4 z-[80] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2",
        "[&>li]:relative",
      )}
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastItem key={t.id} t={t} />
        ))}
      </AnimatePresence>
    </ol>
  );
}
