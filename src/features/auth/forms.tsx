"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, ArrowRight, CheckCircle2, MailCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";
import { services, ServiceError } from "@/services";
import { useSessionStore } from "@/stores/session";
import { toast } from "@/stores/toast";
import { ease } from "@/lib/motion";
import { AuthHeader, DemoHint, FormError, OrDivider, OtpInput, PasswordStrength, SocialButtons, passwordScore } from "./shared";

const email = z.string().trim().min(1, "Enter your email address").email("That doesn't look like a valid email");
const password = z.string().min(8, "Use at least 8 characters");

function useSocial(next: string) {
  const router = useRouter();
  const setSession = useSessionStore((s) => s.setSession);
  const [loading, setLoading] = React.useState<string | null>(null);
  const run = async (p: "google" | "linkedin" | "apple") => {
    setLoading(p);
    try {
      const s = await services.auth.signInWithProvider(p);
      setSession(s);
      toast.success(`Signed in with ${p === "linkedin" ? "LinkedIn" : p[0].toUpperCase() + p.slice(1)}`, {
        description: services.mode === "mock" ? "Demo sign-in — no external provider was contacted." : undefined,
      });
      router.push(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
      setLoading(null);
    }
  };
  return { loading, run };
}

/* --------------------------------- Sign in -------------------------------- */

const signInSchema = z.object({ email, password: z.string().min(1, "Enter your password"), remember: z.boolean() });

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/dashboard";
  const setSession = useSessionStore((s) => s.setSession);
  const [error, setError] = React.useState<string | null>(null);
  const social = useSocial(next);
  const { register, handleSubmit, formState, watch, setValue } = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "", remember: true },
  });
  const remember = watch("remember");

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      const s = await services.auth.signIn(v);
      setSession(s);
      router.push(next);
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : "Something went wrong. Please try again.");
    }
  });

  return (
    <>
      <AuthHeader title="Welcome back" subtitle="Sign in to continue to your studio." />
      <SocialButtons onProvider={social.run} loading={social.loading} />
      <OrDivider />
      <FormError message={error} />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field label="Work email" error={formState.errors.email?.message}>
          {(a) => <Input {...a} {...register("email")} type="email" autoComplete="email" placeholder="you@company.com" autoFocus />}
        </Field>
        <Field
          label="Password"
          error={formState.errors.password?.message}
          aside={
            <Link href="/forgot-password" className="text-xs font-medium text-cobalt-fg hover:underline">
              Forgot password?
            </Link>
          }
        >
          {(a) => <PasswordInput {...a} {...register("password")} autoComplete="current-password" placeholder="••••••••" />}
        </Field>
        <label className="flex items-center gap-2.5 text-[13px] text-fg-muted">
          <Checkbox checked={remember} onCheckedChange={(c) => setValue("remember", c === true)} />
          Keep me signed in for 30 days
        </label>
        <Button type="submit" size="lg" className="mt-2" loading={formState.isSubmitting} loadingText="Signing in…">
          Sign in <ArrowRight />
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-fg-muted">
        Don&apos;t have an account?{" "}
        <Link href="/sign-up" className="font-medium text-fg hover:underline">
          Sign up
        </Link>
      </p>
      <DemoHint>
        Demo mode: any email with an 8+ character password signs you in. Use the password <code className="font-mono">wrongpass</code> to see the error state.
      </DemoHint>
    </>
  );
}

/* --------------------------------- Sign up -------------------------------- */

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name"),
  email,
  password: password.refine((p) => passwordScore(p) >= 2, "Add upper and lower case letters, a number or a symbol"),
  terms: z.literal(true, { error: "Please accept the terms to continue" }),
});

export function SignUpForm() {
  const router = useRouter();
  const setPendingEmail = useSessionStore((s) => s.setPendingEmail);
  const [error, setError] = React.useState<string | null>(null);
  const social = useSocial("/dashboard");
  const { register, handleSubmit, formState, watch, setValue } = useForm<z.input<typeof signUpSchema>>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "", terms: false as unknown as true },
  });
  const pw = watch("password");
  const terms = watch("terms");

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      const r = await services.auth.signUp(v);
      setPendingEmail(r.email);
      router.push("/verify-email");
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : "Something went wrong. Please try again.");
    }
  });

  return (
    <>
      <AuthHeader title="Create your account" subtitle="Start free — no credit card required." />
      <SocialButtons onProvider={social.run} loading={social.loading} />
      <OrDivider label="or sign up with email" />
      <FormError message={error} />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field label="Full name" error={formState.errors.name?.message}>
          {(a) => <Input {...a} {...register("name")} autoComplete="name" placeholder="Alex Morgan" autoFocus />}
        </Field>
        <Field label="Work email" error={formState.errors.email?.message}>
          {(a) => <Input {...a} {...register("email")} type="email" autoComplete="email" placeholder="you@company.com" />}
        </Field>
        <Field label="Password" error={formState.errors.password?.message}>
          {(a) => (
            <div className="flex flex-col gap-2">
              <PasswordInput {...a} {...register("password")} autoComplete="new-password" placeholder="At least 8 characters" />
              <PasswordStrength value={pw} />
            </div>
          )}
        </Field>
        <div className="flex flex-col gap-1.5">
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-fg-muted">
            <Checkbox
              className="mt-0.5"
              checked={!!terms}
              onCheckedChange={(c) => setValue("terms", (c === true) as true, { shouldValidate: formState.isSubmitted })}
              aria-invalid={formState.errors.terms ? true : undefined}
            />
            <span>
              I agree to the Terms of Service and the <span className="text-fg">Responsible Use Policy</span>, including the rules on likeness and consent.
            </span>
          </label>
          {formState.errors.terms && <p className="pl-7 text-xs text-danger-fg">{formState.errors.terms.message}</p>}
        </div>
        <Button type="submit" size="lg" className="mt-2" loading={formState.isSubmitting} loadingText="Creating account…">
          Create account <ArrowRight />
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-fg-muted">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-fg hover:underline">
          Sign in
        </Link>
      </p>
      <DemoHint>
        Demo mode: use an address starting with <code className="font-mono">taken@</code> to see the “account exists” state.
      </DemoHint>
    </>
  );
}

/* ------------------------------ Verify email ------------------------------ */

export function VerifyEmailForm() {
  const router = useRouter();
  const pendingEmail = useSessionStore((s) => s.pendingEmail) ?? "your inbox";
  const setSession = useSessionStore((s) => s.setSession);
  const setPendingEmail = useSessionStore((s) => s.setPendingEmail);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [verified, setVerified] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(30);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const verify = React.useCallback(
    async (c: string) => {
      setBusy(true);
      setError(null);
      try {
        const s = await services.auth.verifyEmail({ email: pendingEmail, code: c });
        setVerified(true);
        setSession(s);
        setPendingEmail(null);
        setTimeout(() => router.push("/dashboard?welcome=1"), 1400);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Verification failed");
        setBusy(false);
      }
    },
    [pendingEmail, router, setPendingEmail, setSession],
  );


  return (
    <AnimatePresence mode="wait">
      {verified ? (
        <motion.div key="ok" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4, ease: ease.out }} className="flex flex-col items-center text-center">
          <SuccessMark />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight">Email verified</h1>
          <p className="mt-2 text-[15px] text-fg-muted">Setting up your studio…</p>
        </motion.div>
      ) : (
        <motion.div key="form" exit={{ opacity: 0, y: -8 }}>
          <div className="mb-6 flex size-12 items-center justify-center rounded-xl border border-line bg-surface shadow-xs">
            <MailCheck className="size-5 text-fg-muted" />
          </div>
          <AuthHeader
            title="Check your email"
            subtitle={
              <>
                We sent a 6-digit code to <span className="font-medium text-fg">{pendingEmail}</span>. Enter it below to verify your account.
              </>
            }
          />
          <OtpInput value={code} onChange={(v) => {
              setCode(v);
              setError(null);
              if (v.length === 6 && !busy && !verified) void verify(v);
            }} invalid={!!error} disabled={busy} />
          <AnimatePresence>
            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="mt-3 text-[13px] text-danger-fg">
                {error}
              </motion.p>
            )}
          </AnimatePresence>
          <Button size="lg" className="mt-6 w-full" loading={busy} loadingText="Verifying…" disabled={code.length < 6} onClick={() => verify(code)}>
            Verify email
          </Button>
          <div className="mt-5 flex items-center justify-between text-sm">
            <Link href="/sign-up" className="inline-flex items-center gap-1.5 text-fg-muted hover:text-fg">
              <ArrowLeft className="size-4" /> Change email
            </Link>
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={async () => {
                await services.auth.resendVerification(pendingEmail);
                setCooldown(30);
                toast.success("New code sent", { description: `Check ${pendingEmail}.` });
              }}
              className="inline-flex items-center gap-1.5 font-medium text-fg disabled:text-fg-subtle"
            >
              <RotateCcw className="size-3.5" />
              {cooldown > 0 ? <span className="tabular">Resend in {cooldown}s</span> : "Resend code"}
            </button>
          </div>
          <DemoHint>
            Demo mode: any 6 digits verify. <code className="font-mono">000000</code> shows the invalid-code state.
          </DemoHint>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SuccessMark({ className }: { className?: string }) {
  return (
    <div className={className}>
      <motion.svg viewBox="0 0 64 64" className="size-16" initial="hidden" animate="show">
        <motion.circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke="var(--success)"
          strokeWidth="3"
          variants={{ hidden: { pathLength: 0, opacity: 0 }, show: { pathLength: 1, opacity: 1, transition: { duration: 0.5, ease: ease.out } } }}
        />
        <motion.path
          d="M20 33 L28.5 41 L44 24"
          fill="none"
          stroke="var(--success)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          variants={{ hidden: { pathLength: 0 }, show: { pathLength: 1, transition: { delay: 0.35, duration: 0.35, ease: ease.out } } }}
        />
      </motion.svg>
    </div>
  );
}

/* ----------------------------- Forgot password ---------------------------- */

export function ForgotPasswordForm() {
  const [sent, setSent] = React.useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email })),
    defaultValues: { email: "" },
  });
  const onSubmit = handleSubmit(async (v) => {
    await services.auth.requestPasswordReset(v.email);
    setSent(v.email);
  });

  return (
    <AnimatePresence mode="wait">
      {sent ? (
        <motion.div key="sent" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: ease.out }}>
          <SuccessMark className="mb-6" />
          <AuthHeader
            title="Check your inbox"
            subtitle={
              <>
                If an account exists for <span className="font-medium text-fg">{sent}</span>, you&apos;ll receive a link to reset your password within a few minutes.
              </>
            }
          />
          <div className="flex flex-col gap-2">
            <Button asChild size="lg" variant="secondary">
              <Link href="/reset-password?token=demo">Open reset link (demo)</Link>
            </Button>
            <Button size="lg" variant="ghost" onClick={() => setSent(null)}>
              Use a different email
            </Button>
          </div>
        </motion.div>
      ) : (
        <motion.div key="form" exit={{ opacity: 0, y: -8 }}>
          <AuthHeader title="Reset your password" subtitle="Enter the email you use for BEAI Studio and we'll send you a reset link." />
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <Field label="Email" error={formState.errors.email?.message}>
              {(a) => <Input {...a} {...register("email")} type="email" autoComplete="email" placeholder="you@company.com" autoFocus />}
            </Field>
            <Button type="submit" size="lg" loading={formState.isSubmitting} loadingText="Sending link…">
              Send reset link
            </Button>
          </form>
          <Link href="/sign-in" className="mt-6 inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
            <ArrowLeft className="size-4" /> Back to sign in
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ----------------------------- Reset password ----------------------------- */

const resetSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [done, setDone] = React.useState(false);
  const { register, handleSubmit, formState, watch } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: "", confirm: "" },
  });
  const onSubmit = handleSubmit(async (v) => {
    await services.auth.resetPassword({ token: params.get("token") ?? "", password: v.password });
    setDone(true);
  });

  if (done)
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <SuccessMark className="mb-6" />
        <AuthHeader title="Password updated" subtitle="You can now sign in with your new password." />
        <Button size="lg" className="w-full" onClick={() => router.push("/sign-in")}>
          Continue to sign in <ArrowRight />
        </Button>
      </motion.div>
    );

  return (
    <>
      <AuthHeader title="Choose a new password" subtitle="Make it at least 8 characters, with a mix of letters, numbers and symbols." />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field label="New password" error={formState.errors.password?.message}>
          {(a) => (
            <div className="flex flex-col gap-2">
              <PasswordInput {...a} {...register("password")} autoComplete="new-password" autoFocus />
              <PasswordStrength value={watch("password")} />
            </div>
          )}
        </Field>
        <Field label="Confirm password" error={formState.errors.confirm?.message}>
          {(a) => <PasswordInput {...a} {...register("confirm")} autoComplete="new-password" />}
        </Field>
        <Button type="submit" size="lg" className="mt-2" loading={formState.isSubmitting} loadingText="Updating…">
          <CheckCircle2 /> Update password
        </Button>
      </form>
    </>
  );
}
