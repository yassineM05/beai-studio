"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Laptop, LogOut, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, UserAvatar } from "@/components/ui/display";
import { Field, Input, PasswordInput } from "@/components/ui/input";
import { ConfirmDialog, Select } from "@/components/ui/overlay";
import { PasswordStrength } from "@/features/auth/shared";
import { services, ServiceError } from "@/services";
import { useSessionStore } from "@/stores/session";
import { toast } from "@/stores/toast";
import { formatDate, formatRelative } from "@/lib/format";
import { SettingsSection } from "./shell";

const TIMEZONES = [
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Africa/Tunis",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

/* ---------------------------------- Profile --------------------------------- */

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(80, "Keep it under 80 characters"),
  role: z.string().trim().max(80, "Keep it under 80 characters"),
  company: z.string().trim().max(80, "Keep it under 80 characters"),
  timezone: z.string().min(1),
});
type ProfileValues = z.infer<typeof profileSchema>;

export function ProfileSettings() {
  const session = useSessionStore((s) => s.session);
  const setSession = useSessionStore((s) => s.setSession);
  const user = session?.user;
  const { register, handleSubmit, formState, reset, setValue, watch } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name ?? "",
      role: user?.role ?? "",
      company: user?.company ?? "",
      timezone: user?.timezone ?? "Europe/London",
    },
  });
  const name = watch("name");
  const timezone = watch("timezone");

  const onSubmit = handleSubmit(async (v) => {
    try {
      const next = await services.account.updateProfile(v);
      const s = useSessionStore.getState().session;
      if (s) setSession({ ...s, user: next });
      reset(v);
      toast.success("Profile saved");
    } catch (e) {
      toast.error(e instanceof ServiceError ? e.message : "Couldn't save your profile");
    }
  });

  if (!user) return null;
  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} noValidate>
        <SettingsSection
          title="Profile"
          description="How you appear to teammates and on shared videos."
          footer={
            <>
              <AnimatePresence>
                {formState.isDirty && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="text-fg-muted mr-auto text-xs"
                  >
                    Unsaved changes
                  </motion.span>
                )}
              </AnimatePresence>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!formState.isDirty || formState.isSubmitting}
                onClick={() => reset()}
              >
                Discard
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!formState.isDirty}
                loading={formState.isSubmitting}
                loadingText="Saving…"
              >
                Save changes
              </Button>
            </>
          }
        >
          <div className="mb-6 flex items-center gap-4">
            <UserAvatar name={name || user.name} size={56} />
            <div className="min-w-0">
              <p className="truncate font-medium">{name || user.name}</p>
              <p className="text-fg-muted text-xs">
                Member since {formatDate(user.createdAt, { month: "long", year: "numeric" })}
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" error={formState.errors.name?.message}>
              {(a) => <Input {...a} {...register("name")} autoComplete="name" />}
            </Field>
            <Field
              label="Email"
              hint="Email changes need re-verification and are handled by the account service."
              aside={
                user.emailVerified ? (
                  <Badge tone="success" size="sm">
                    <CheckCircle2 className="size-3" /> Verified
                  </Badge>
                ) : undefined
              }
            >
              {(a) => <Input {...a} value={user.email} readOnly className="text-fg-muted" />}
            </Field>
            <Field label="Role" optional error={formState.errors.role?.message}>
              {(a) => (
                <Input
                  {...a}
                  {...register("role")}
                  autoComplete="organization-title"
                  placeholder="e.g. Head of Learning"
                />
              )}
            </Field>
            <Field label="Company" optional error={formState.errors.company?.message}>
              {(a) => <Input {...a} {...register("company")} autoComplete="organization" />}
            </Field>
            <Field label="Time zone" hint="Used for render notifications and analytics days.">
              {(a) => (
                <Select
                  id={a.id}
                  aria-describedby={a["aria-describedby"]}
                  value={timezone}
                  onValueChange={(v) => setValue("timezone", v, { shouldDirty: true })}
                  options={TIMEZONES.map((t) => ({ value: t, label: t.replace("_", " ") }))}
                />
              )}
            </Field>
          </div>
        </SettingsSection>
      </form>
    </div>
  );
}

/* ---------------------------------- Security -------------------------------- */

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string().min(1, "Repeat the new password"),
  })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" })
  .refine((v) => v.next !== v.current, {
    path: ["next"],
    message: "Choose a password you haven't used here",
  });
type PasswordValues = z.infer<typeof passwordSchema>;

interface DeviceSession {
  id: string;
  device: string;
  location: string;
  lastActive: string;
  current?: boolean;
  mobile?: boolean;
}

function initialSessions(): DeviceSession[] {
  const now = Date.now();
  return [
    {
      id: "s_current",
      device: "This browser",
      location: "Current session",
      lastActive: new Date(now).toISOString(),
      current: true,
    },
    {
      id: "s_mac",
      device: "Chrome on macOS",
      location: "London, UK",
      lastActive: new Date(now - 3 * 3_600_000).toISOString(),
    },
    {
      id: "s_ios",
      device: "Safari on iPhone",
      location: "Manchester, UK",
      lastActive: new Date(now - 2 * 86_400_000).toISOString(),
      mobile: true,
    },
  ];
}

export function SecuritySettings() {
  const { register, handleSubmit, formState, reset, setError, watch } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { current: "", next: "", confirm: "" },
  });
  const next = watch("next");
  const [sessions, setSessions] = React.useState(initialSessions);
  const [confirmAll, setConfirmAll] = React.useState(false);
  const others = sessions.filter((s) => !s.current);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await services.account.changePassword({ current: v.current, next: v.next });
      reset();
      toast.success("Password updated", { description: "Use it the next time you sign in." });
    } catch (e) {
      if (e instanceof ServiceError && e.code === "invalid_credentials")
        setError("current", { message: e.message });
      else toast.error("Couldn't update your password");
    }
  });

  const revoke = (id: string) => {
    setSessions((list) => list.filter((s) => s.id !== id));
    toast.success("Signed out of that device");
  };

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} noValidate>
        <SettingsSection
          title="Password"
          description="Use at least 8 characters. A mix of cases, numbers and symbols makes it stronger."
          footer={
            <Button
              type="submit"
              size="sm"
              loading={formState.isSubmitting}
              loadingText="Updating…"
            >
              Update password
            </Button>
          }
        >
          <div className="grid max-w-md gap-4">
            <Field label="Current password" error={formState.errors.current?.message}>
              {(a) => (
                <PasswordInput {...a} {...register("current")} autoComplete="current-password" />
              )}
            </Field>
            <Field label="New password" error={formState.errors.next?.message}>
              {(a) => (
                <div className="flex flex-col gap-2">
                  <PasswordInput {...a} {...register("next")} autoComplete="new-password" />
                  <PasswordStrength value={next} />
                </div>
              )}
            </Field>
            <Field label="Confirm new password" error={formState.errors.confirm?.message}>
              {(a) => <PasswordInput {...a} {...register("confirm")} autoComplete="new-password" />}
            </Field>
          </div>
        </SettingsSection>
      </form>

      <SettingsSection
        title="Active sessions"
        description="Devices signed in to your account. Sign out anything you don't recognise."
        aside={
          services.mode === "mock" ? (
            <Badge tone="warning" size="sm">
              Sample devices
            </Badge>
          ) : undefined
        }
        footer={
          others.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setConfirmAll(true)}>
              <LogOut /> Sign out all other sessions
            </Button>
          ) : undefined
        }
      >
        <ul className="divide-line divide-y">
          <AnimatePresence initial={false}>
            {sessions.map((s) => (
              <motion.li
                key={s.id}
                layout
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="bg-surface-2 text-fg-muted flex size-9 shrink-0 items-center justify-center rounded-lg">
                  {s.mobile ? <Smartphone className="size-4" /> : <Laptop className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[13.5px] font-medium">
                    {s.device}
                    {s.current && (
                      <Badge tone="success" size="sm" dot>
                        Active now
                      </Badge>
                    )}
                  </span>
                  <span className="text-fg-muted text-xs">
                    {s.location}
                    {!s.current && ` · ${formatRelative(s.lastActive)}`}
                  </span>
                </span>
                {!s.current && (
                  <Button variant="ghost" size="sm" onClick={() => revoke(s.id)}>
                    Sign out
                  </Button>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </SettingsSection>

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Sign out all other sessions?"
        description={`${others.length} other ${others.length === 1 ? "device" : "devices"} will need to sign in again. This browser stays signed in.`}
        confirmLabel="Sign out others"
        destructive
        onConfirm={() => {
          setSessions((l) => l.filter((s) => s.current));
          setConfirmAll(false);
          toast.success("Other sessions signed out");
        }}
      />
    </div>
  );
}
