"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function AuthHeader({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em]">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] text-fg-muted">{subtitle}</p>}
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

export function passwordScore(pw: string) {
  let s = 0;
  if (pw.length >= 10) s++;
  if (pw.length >= 14) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

export function PasswordStrength({ value }: { value: string }) {
  const score = passwordScore(value);
  const labels = ["Trop court", "Faible", "Moyen", "Bon", "Solide"];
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
      <span className="w-16 text-right text-xs text-fg-muted">{labels[score]}</span>
    </motion.div>
  );
}

/** Six-box one-time-code input with paste and keyboard navigation. */
const OTP_LENGTH = 6;

/** True once all six boxes hold a digit. */
export function isCompleteOtp(value: string): boolean {
  return /^\d{6}$/.test(value);
}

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
  // An empty box is kept as a space so later digits keep their position.
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => (value[i] ?? "").trim());

  const commit = (next: string[]) => onChange(next.map((d) => d || " ").join("").trimEnd());

  /** Writes several digits from box `start` on (paste, SMS autofill, fast typing). */
  const fillFrom = (start: number, text: string) => {
    const next = digits.slice();
    const chars = text.slice(0, OTP_LENGTH - start).split("");
    chars.forEach((c, k) => (next[start + k] = c));
    commit(next);
    refs.current[Math.min(OTP_LENGTH - 1, start + chars.length)]?.focus();
  };

  const setAt = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    commit(next);
  };

  return (
    <motion.div
      className="flex justify-between gap-2"
      animate={invalid ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
      transition={{ duration: 0.4 }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text").replace(/\D/g, "");
        if (text) {
          e.preventDefault();
          fillFrom(0, text);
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
          value={d}
          disabled={disabled}
          aria-label={`Chiffre ${i + 1}`}
          aria-invalid={invalid || undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            // Typing over an existing digit: keep the new one.
            const single = d && typed.length === 2 ? typed.replace(d, "") || d : typed;
            if (single.length > 1) {
              fillFrom(i, single);
              return;
            }
            setAt(i, single);
            if (single && i < OTP_LENGTH - 1) refs.current[i + 1]?.focus();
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
