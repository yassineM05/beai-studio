"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isDemoMode } from "@/services";
import { cn } from "@/lib/utils";

export function AuthHeader({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em]">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] text-fg-muted">{subtitle}</p>}
    </div>
  );
}

export function DemoHint({ children }: { children: React.ReactNode }) {
  if (!isDemoMode) return null;
  return (
    <div className="mt-6 flex gap-2.5 rounded-lg border border-dashed border-warning/40 bg-warning-soft/60 px-3 py-2.5 text-xs leading-relaxed text-warning-fg">
      <FlaskConical className="mt-px size-3.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.25 }}
          className="overflow-hidden"
        >
          <motion.div
            initial={{ x: 0 }}
            animate={{ x: [0, -6, 6, -4, 4, 0] }}
            transition={{ duration: 0.4 }}
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2.5 text-[13px] text-danger-fg"
          >
            <AlertCircle className="mt-px size-4 shrink-0" />
            {message}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
    <path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.98-4.33 2.98-7.33Z" />
    <path fill="#34A853" d="M12 22c2.7 0 4.98-.9 6.63-2.43l-3.24-2.51c-.9.61-2.05.97-3.39.97-2.6 0-4.8-1.76-5.6-4.12H3.07v2.59A10 10 0 0 0 12 22Z" />
    <path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.51H3.07a10 10 0 0 0 0 8.98L6.4 13.9Z" />
    <path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.51L6.4 10.1C7.2 7.74 9.4 5.98 12 5.98Z" />
  </svg>
);
const LinkedInIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
    <rect width="24" height="24" rx="4" fill="#0A66C2" />
    <path fill="#fff" d="M7.1 9.6h2.3V17H7.1V9.6Zm1.15-3.7a1.33 1.33 0 1 1 0 2.66 1.33 1.33 0 0 1 0-2.66ZM10.8 9.6h2.2v1h.03c.31-.58 1.06-1.2 2.18-1.2 2.33 0 2.76 1.53 2.76 3.53V17h-2.3v-3.6c0-.86-.02-1.97-1.2-1.97-1.2 0-1.38.94-1.38 1.9V17h-2.3V9.6Z" />
  </svg>
);
const AppleIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden>
    <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31a4.05 4.05 0 0 0-3.18-1.72c-1.35-.14-2.64.8-3.33.8-.69 0-1.75-.78-2.87-.76a4.25 4.25 0 0 0-3.6 2.18c-1.54 2.66-.39 6.6 1.1 8.77.73 1.06 1.6 2.24 2.74 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.08 2.65-2.14a9.4 9.4 0 0 0 1.2-2.46 3.82 3.82 0 0 1-2.29-3.54ZM14.2 6.15a3.84 3.84 0 0 0 .89-2.78 3.9 3.9 0 0 0-2.53 1.31 3.66 3.66 0 0 0-.9 2.68 3.23 3.23 0 0 0 2.54-1.21Z" />
  </svg>
);

export function SocialButtons({
  onProvider,
  loading,
}: {
  onProvider: (p: "google" | "linkedin" | "apple") => void;
  loading: string | null;
}) {
  const providers = [
    { id: "google" as const, label: "Google", icon: <GoogleIcon /> },
    { id: "linkedin" as const, label: "LinkedIn", icon: <LinkedInIcon /> },
    { id: "apple" as const, label: "Apple", icon: <AppleIcon /> },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {providers.map((p) => (
        <Button
          key={p.id}
          variant="secondary"
          className="h-10"
          loading={loading === p.id}
          disabled={!!loading}
          onClick={() => onProvider(p.id)}
          aria-label={`Continue with ${p.label}`}
        >
          {p.icon}
          <span className="hidden sm:inline">{p.label}</span>
        </Button>
      ))}
    </div>
  );
}

export function OrDivider({ label = "or continue with email" }: { label?: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-fg-subtle">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function passwordScore(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

export function PasswordStrength({ value }: { value: string }) {
  const score = passwordScore(value);
  const labels = ["Too short", "Weak", "Fair", "Good", "Strong"];
  const tones = ["bg-surface-3", "bg-danger", "bg-warning", "bg-cobalt", "bg-success"];
  if (!value) return null;
  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="flex items-center gap-3">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
            <motion.span
              className={cn("block h-full rounded-full", tones[score])}
              initial={false}
              animate={{ width: i <= score ? "100%" : "0%" }}
              transition={{ duration: 0.3, delay: i * 0.03 }}
            />
          </span>
        ))}
      </div>
      <span className="w-14 text-right text-xs text-fg-muted">{labels[score]}</span>
    </motion.div>
  );
}

/** Six-box one-time-code input with paste and keyboard navigation. */
export function OtpInput({
  value,
  onChange,
  invalid,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const setAt = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    onChange(next.join("").slice(0, 6));
  };

  return (
    <motion.div
      className="flex justify-between gap-2"
      animate={invalid ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
      transition={{ duration: 0.4 }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        if (text) {
          e.preventDefault();
          onChange(text);
          refs.current[Math.min(5, text.length)]?.focus();
        }
      }}
    >
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={d}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(-1);
            setAt(i, v);
            if (v && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) {
              refs.current[i - 1]?.focus();
              setAt(i - 1, "");
            }
            if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
          }}
          className={cn(
            "size-12 rounded-xl border bg-surface text-center font-mono text-xl font-medium shadow-xs transition-[border-color,box-shadow] outline-none sm:size-14",
            "focus:border-cobalt focus:ring-4 focus:ring-cobalt/15",
            invalid ? "border-danger" : d ? "border-line-strong" : "border-line",
          )}
        />
      ))}
    </motion.div>
  );
}
