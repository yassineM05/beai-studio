"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/input";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { formatJoinCode, normalizeJoinCode } from "@/lib/join-code";
import { toast } from "@/stores/toast";
import { AuthHeader, FormError, OtpInput, PasswordStrength, isCompleteOtp } from "./shared";

const HOME_BY_ROLE: Record<string, string> = {
  STUDENT: "/eleve",
  TEACHER: "/prof",
  SCHOOL_ADMIN: "/admin",
  PLATFORM_ADMIN: "/admin",
};

/** Only same-site paths are followed after sign-in. */
function safeNext(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

const email = z.email("Adresse e-mail invalide");
const password = z
  .string()
  .min(10, "10 caractères minimum")
  .max(128, "128 caractères maximum");

// ── Connexion ────────────────────────────────────────────────────────────────

const signInSchema = z.object({ email, password: z.string().min(1, "Mot de passe requis") });

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = React.useState<string | null>(null);
  const form = useForm({ resolver: zodResolver(signInSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { data, error } = await authClient.signIn.email(values);
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        router.push(`/verifier-email?email=${encodeURIComponent(values.email)}`);
        return;
      }
      setError(authErrorMessage(error));
      return;
    }
    const role = (data?.user as { role?: string } | undefined)?.role ?? "STUDENT";
    router.replace(safeNext(params.get("suite")) ?? HOME_BY_ROLE[role] ?? "/");
    router.refresh();
  });

  return (
    <>
      <AuthHeader title="Connexion" subtitle="Retrouvez vos professeurs et vos conversations." />
      <FormError message={error} />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Adresse e-mail" error={form.formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...form.register("email")} />}
        </Field>
        <Field
          label="Mot de passe"
          error={form.formState.errors.password?.message}
          aside={
            <Link href="/mot-de-passe-oublie" className="text-cobalt-fg text-xs font-medium hover:underline">
              Mot de passe oublié ?
            </Link>
          }
        >
          {(p) => <PasswordInput {...p} autoComplete="current-password" {...form.register("password")} />}
        </Field>
        <Button type="submit" size="lg" className="mt-2" loading={form.formState.isSubmitting}>
          Se connecter
        </Button>
      </form>
      <p className="text-fg-muted mt-8 text-sm">
        Élève sans compte ?{" "}
        <Link href="/inscription" className="text-fg font-medium hover:underline">
          Rejoindre ma classe
        </Link>
      </p>
    </>
  );
}

// ── Inscription (élèves) ─────────────────────────────────────────────────────

const signUpSchema = z.object({
  joinCode: z
    .string()
    .refine((v) => normalizeJoinCode(v) !== null, "Le code comporte 8 caractères, par ex. ABCD-2345"),
  name: z.string().trim().min(2, "Indiquez votre prénom et votre nom").max(80),
  email,
  password,
});

export function SignUpForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = React.useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(signUpSchema),
    defaultValues: { joinCode: params.get("code") ?? "", name: "", email: "", password: "" },
  });
  const pw = form.watch("password");

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { error } = await authClient.signUp.email({
      name: values.name,
      email: values.email,
      password: values.password,
      // Read by the server sign-up hook; decides the student's school and class.
      joinCode: normalizeJoinCode(values.joinCode),
    } as Parameters<typeof authClient.signUp.email>[0]);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    router.push(`/verifier-email?email=${encodeURIComponent(values.email)}`);
  });

  return (
    <>
      <AuthHeader
        title="Rejoindre ma classe"
        subtitle="Votre professeur vous a donné un code de classe de 8 caractères."
      />
      <FormError message={error} />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Code de classe" error={form.formState.errors.joinCode?.message}>
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD-2345"
              className="font-mono tracking-widest uppercase"
              {...form.register("joinCode", {
                onBlur: (e) => {
                  const code = normalizeJoinCode(e.target.value);
                  if (code) form.setValue("joinCode", formatJoinCode(code));
                },
              })}
            />
          )}
        </Field>
        <Field label="Prénom et nom" error={form.formState.errors.name?.message}>
          {(p) => <Input {...p} autoComplete="name" {...form.register("name")} />}
        </Field>
        <Field label="Adresse e-mail" error={form.formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...form.register("email")} />}
        </Field>
        <Field label="Mot de passe" error={form.formState.errors.password?.message}>
          {(p) => <PasswordInput {...p} autoComplete="new-password" {...form.register("password")} />}
        </Field>
        <PasswordStrength value={pw} />
        <p className="text-fg-subtle text-xs leading-relaxed">
          Les professeurs que vous rencontrerez ici sont des avatars créés par intelligence
          artificielle, avec l&apos;accord des personnes représentées.
        </p>
        <Button type="submit" size="lg" className="mt-1" loading={form.formState.isSubmitting}>
          Créer mon compte
        </Button>
      </form>
      <p className="text-fg-muted mt-8 text-sm">
        Déjà inscrit ?{" "}
        <Link href="/connexion" className="text-fg font-medium hover:underline">
          Se connecter
        </Link>
      </p>
    </>
  );
}

// ── Vérification de l'adresse ────────────────────────────────────────────────

export function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const address = params.get("email") ?? "";
  const [otp, setOtp] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [resending, setResending] = React.useState(false);

  const verify = async (code: string) => {
    setBusy(true);
    setError(null);
    const { error } = await authClient.emailOtp.verifyEmail({ email: address, otp: code });
    setBusy(false);
    if (error) {
      setError(authErrorMessage(error));
      setOtp("");
      return;
    }
    router.replace("/");
    router.refresh();
  };

  const resend = async () => {
    setResending(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: address,
      type: "email-verification",
    });
    setResending(false);
    if (error) setError(authErrorMessage(error));
    else toast.success("Nouveau code envoyé");
  };

  if (!address) {
    return (
      <>
        <AuthHeader title="Vérifier mon adresse" subtitle="Lien incomplet." />
        <Button asChild variant="secondary">
          <Link href="/connexion">Retour à la connexion</Link>
        </Button>
      </>
    );
  }

  return (
    <>
      <div className="bg-cobalt-soft text-cobalt-fg mb-6 flex size-11 items-center justify-center rounded-xl">
        <MailCheck className="size-5" />
      </div>
      <AuthHeader
        title="Vérifiez votre adresse"
        subtitle={
          <>
            Saisissez le code à 6 chiffres envoyé à <span className="text-fg font-medium">{address}</span>.
          </>
        }
      />
      <FormError message={error} />
      <OtpInput
        value={otp}
        invalid={!!error}
        disabled={busy}
        onChange={(v) => {
          setOtp(v);
          if (isCompleteOtp(v)) void verify(v);
        }}
      />
      <Button
        size="lg"
        className="mt-6 w-full"
        loading={busy}
        disabled={!isCompleteOtp(otp)}
        onClick={() => verify(otp)}
      >
        Vérifier
      </Button>
      <p className="text-fg-muted mt-6 text-sm">
        Pas reçu ?{" "}
        <Button variant="link" onClick={resend} loading={resending} className="text-sm">
          Renvoyer un code
        </Button>
      </p>
    </>
  );
}

// ── Mot de passe oublié / première connexion ─────────────────────────────────

const resetSchema = z
  .object({ otp: z.string().regex(/^\d{6}$/, "Code à 6 chiffres"), password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "Les mots de passe ne correspondent pas",
  });

export function ResetPasswordFlow() {
  const router = useRouter();
  const [address, setAddress] = React.useState("");
  const [step, setStep] = React.useState<"email" | "code">("email");
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const form = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { otp: "", password: "", confirm: "" },
  });
  const pw = form.watch("password");
  const otp = form.watch("otp");

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!email.safeParse(address).success) {
      setError("Adresse e-mail invalide.");
      return;
    }
    setSending(true);
    setError(null);
    const { error } = await authClient.emailOtp.requestPasswordReset({ email: address });
    setSending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    setStep("code");
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const { error } = await authClient.emailOtp.resetPassword({
      email: address,
      otp: values.otp,
      password: values.password,
    });
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    toast.success("Mot de passe enregistré. Vous pouvez vous connecter.");
    router.replace("/connexion");
  });

  if (step === "email") {
    return (
      <>
        <AuthHeader
          title="Choisir un mot de passe"
          subtitle="Mot de passe oublié, ou compte créé par votre établissement : recevez un code par e-mail."
        />
        <FormError message={error} />
        <form onSubmit={sendCode} className="flex flex-col gap-4" noValidate>
          <Field label="Adresse e-mail">
            {(p) => (
              <Input
                {...p}
                type="email"
                autoComplete="email"
                value={address}
                onChange={(e) => setAddress(e.target.value.trim())}
              />
            )}
          </Field>
          <Button type="submit" size="lg" loading={sending}>
            Recevoir un code
          </Button>
        </form>
        <Link
          href="/connexion"
          className="text-fg-muted hover:text-fg mt-8 inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-4" /> Retour à la connexion
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeader
        title="Nouveau mot de passe"
        subtitle={
          <>
            Si un compte existe pour <span className="text-fg font-medium">{address}</span>, un code
            vient d&apos;y être envoyé.
          </>
        }
      />
      <FormError message={error} />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Code reçu" error={form.formState.errors.otp?.message}>
          {() => (
            <OtpInput
              value={otp}
              invalid={!!form.formState.errors.otp}
              onChange={(v) => form.setValue("otp", v, { shouldValidate: isCompleteOtp(v) })}
            />
          )}
        </Field>
        <Field label="Nouveau mot de passe" error={form.formState.errors.password?.message}>
          {(p) => <PasswordInput {...p} autoComplete="new-password" {...form.register("password")} />}
        </Field>
        <PasswordStrength value={pw} />
        <Field label="Confirmer" error={form.formState.errors.confirm?.message}>
          {(p) => <PasswordInput {...p} autoComplete="new-password" {...form.register("confirm")} />}
        </Field>
        <Button type="submit" size="lg" className="mt-1" loading={form.formState.isSubmitting}>
          Enregistrer
        </Button>
      </form>
      <Button variant="link" className="mt-6 text-sm" onClick={() => sendCode()} loading={sending}>
        Renvoyer un code
      </Button>
    </>
  );
}
