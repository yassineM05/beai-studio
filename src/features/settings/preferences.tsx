"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/display";
import { Switch } from "@/components/ui/controls";
import { ConfirmDialog, Select } from "@/components/ui/overlay";
import { SegmentedControl } from "@/components/ui/tabs";
import { useTheme, type ThemePreference } from "@/components/providers";
import { useLanguages } from "@/hooks/queries";
import { isDemoMode, resetDemoData } from "@/services";
import { useDemoStore } from "@/stores/demo";
import { useSettingsStore, type NotificationKey } from "@/stores/settings";
import { useWizard, setCaptureFile } from "@/features/create/store";
import { toast } from "@/stores/toast";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./shell";

function Row({
  title,
  description,
  control,
  htmlFor,
  extra,
}: {
  title: string;
  description?: string;
  control: React.ReactNode;
  htmlFor?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-3.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="text-[13.5px] font-medium">
          {title}
        </label>
        {description && (
          <p className="text-fg-muted mt-0.5 text-xs leading-relaxed">{description}</p>
        )}
        {extra && <div className="mt-2.5">{extra}</div>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

/* ------------------------------- Notifications ------------------------------ */

const EMAIL_ROWS: { key: NotificationKey; title: string; description: string }[] = [
  {
    key: "renderComplete",
    title: "Render finished",
    description: "When a video, twin or agent is ready to review.",
  },
  {
    key: "renderFailed",
    title: "Render failed",
    description: "With the reason and a link to retry.",
  },
  {
    key: "creditsLow",
    title: "Credits running low",
    description: "At 80% and 95% of your monthly credits.",
  },
  {
    key: "agentDigest",
    title: "Agent performance digest",
    description: "Conversations, unanswered questions and satisfaction.",
  },
  {
    key: "productNews",
    title: "Product news",
    description: "New avatars, voices and features. About once a month.",
  },
];

export function NotificationSettings() {
  const n = useSettingsStore((s) => s.notifications);
  const digest = useSettingsStore((s) => s.digest);
  const setNotification = useSettingsStore((s) => s.setNotification);
  const setDigest = useSettingsStore((s) => s.setDigest);
  const changed = () => toast.success("Notification preferences saved", { duration: 1800 });

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection
        title="Email"
        description="Choose what lands in your inbox. Security emails are always sent."
      >
        <div className="divide-line divide-y">
          {EMAIL_ROWS.map((r) => (
            <Row
              key={r.key}
              htmlFor={`n-${r.key}`}
              title={r.title}
              description={r.description}
              extra={
                r.key === "agentDigest" && n.agentDigest ? (
                  <Select
                    size="sm"
                    aria-label="Digest frequency"
                    value={digest}
                    onValueChange={(v) => {
                      setDigest(v as typeof digest);
                      changed();
                    }}
                    options={[
                      { value: "daily", label: "Daily" },
                      { value: "weekly", label: "Weekly" },
                    ]}
                    className="w-32"
                  />
                ) : undefined
              }
              control={
                <Switch
                  id={`n-${r.key}`}
                  checked={n[r.key]}
                  onCheckedChange={(v) => {
                    setNotification(r.key, v);
                    changed();
                  }}
                />
              }
            />
          ))}
        </div>
      </SettingsSection>
      <SettingsSection
        title="In the app"
        description="Toasts and the activity bell while you work."
      >
        <Row
          htmlFor="n-inAppJobs"
          title="Background job updates"
          description="Show a toast when a render you started finishes or fails."
          control={
            <Switch
              id="n-inAppJobs"
              checked={n.inAppJobs}
              onCheckedChange={(v) => {
                setNotification("inAppJobs", v);
                changed();
              }}
            />
          }
        />
      </SettingsSection>
      <p className="text-fg-subtle text-xs">
        Preferences are stored in this browser until the notifications service is connected.
      </p>
    </div>
  );
}

/* -------------------------------- Preferences ------------------------------- */

const THEMES: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
  { value: "light", label: "Light", icon: <Sun className="size-4" /> },
  { value: "dark", label: "Dark", icon: <Moon className="size-4" /> },
  { value: "system", label: "System", icon: <Monitor className="size-4" /> },
];

function ThemeSwatch({ mode }: { mode: "light" | "dark" | "system" }) {
  const pane = (dark: boolean) => (
    <span
      key={dark ? "dark" : "light"}
      className={cn(
        "flex h-full flex-1 flex-col gap-1 p-2",
        dark ? "bg-[#111215]" : "bg-[#F7F7F4]",
      )}
    >
      <span className={cn("h-1.5 w-8 rounded-full", dark ? "bg-white/25" : "bg-black/15")} />
      <span className={cn("h-1.5 w-12 rounded-full", dark ? "bg-white/15" : "bg-black/10")} />
      <span className="mt-auto h-3 w-6 rounded-[3px] bg-[#3459E6]" />
    </span>
  );
  return (
    <span className="border-line flex h-16 w-full overflow-hidden rounded-md border">
      {mode === "system" ? [pane(false), pane(true)] : pane(mode === "dark")}
    </span>
  );
}

export function PreferenceSettings() {
  const { theme, setTheme } = useTheme();
  const reduceMotion = useSettingsStore((s) => s.reduceMotion);
  const setReduceMotion = useSettingsStore((s) => s.setReduceMotion);
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const setDefaultLanguage = useSettingsStore((s) => s.setDefaultLanguage);
  const { data: languages } = useLanguages();

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection
        title="Appearance"
        description="System follows your operating system and switches automatically."
      >
        <div role="radiogroup" aria-label="Theme" className="grid max-w-lg grid-cols-3 gap-3">
          {THEMES.map((t) => {
            const on = theme === t.value;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTheme(t.value)}
                className={cn(
                  "flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-[border-color,box-shadow]",
                  on
                    ? "border-cobalt shadow-[0_0_0_3px_var(--cobalt-soft)]"
                    : "border-line hover:border-line-strong",
                  "focus-visible:outline-cobalt focus-visible:outline-2 focus-visible:outline-offset-2",
                )}
              >
                <ThemeSwatch mode={t.value} />
                <span className="flex items-center gap-1.5 px-0.5 text-[13px] font-medium">
                  {t.icon}
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
        <div className="divide-line border-line mt-6 divide-y border-t pt-5">
          <Row
            htmlFor="pref-motion"
            title="Always reduce motion"
            description="Turns off page transitions and animated charts even if your system allows motion."
            control={
              <Switch
                id="pref-motion"
                checked={reduceMotion === "always"}
                onCheckedChange={(v) => setReduceMotion(v ? "always" : "system")}
              />
            }
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Defaults"
        description="Pre-filled when you start something new. You can still change it per project."
      >
        <Row
          title="Default language"
          description="Used for new personas, scripts and subtitles."
          control={
            <Select
              aria-label="Default language"
              value={defaultLanguage}
              onValueChange={(v) => {
                setDefaultLanguage(v);
                toast.success("Default language updated", { duration: 1800 });
              }}
              options={(languages ?? [{ code: "en", name: "English", native: "English" }]).map(
                (l) => ({ value: l.code, label: l.name }),
              )}
              className="w-44"
            />
          }
        />
      </SettingsSection>

      {isDemoMode && <DemoControls />}
    </div>
  );
}

function DemoControls() {
  const qc = useQueryClient();
  const simulateFailures = useDemoStore((s) => s.simulateFailures);
  const latency = useDemoStore((s) => s.latency);
  const setSimulateFailures = useDemoStore((s) => s.setSimulateFailures);
  const setLatency = useDemoStore((s) => s.setLatency);
  const [confirm, setConfirm] = React.useState(false);

  return (
    <SettingsSection
      title="Demo controls"
      description="This build runs on in-browser mock services. Use these to present error and slow-network states on purpose."
      aside={
        <Badge tone="warning" size="sm">
          Mock mode
        </Badge>
      }
      footer={
        <Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>
          <RotateCcw /> Reset demo data
        </Button>
      }
    >
      <div className="divide-line divide-y">
        <Row
          htmlFor="demo-fail"
          title="Simulate failures"
          description="Sign-in, renders, uploads, billing and analytics requests fail so you can see recovery flows."
          control={
            <Switch
              id="demo-fail"
              checked={simulateFailures}
              onCheckedChange={(v) => {
                setSimulateFailures(v);
                toast.info(v ? "Failures on — requests will fail" : "Failures off");
              }}
            />
          }
        />
        <Row
          title="Network speed"
          description="Scales every simulated request and render."
          control={
            <SegmentedControl
              aria-label="Network speed"
              size="sm"
              value={latency}
              onChange={setLatency}
              options={[
                { value: "fast", label: "Fast" },
                { value: "realistic", label: "Realistic" },
                { value: "slow", label: "Slow" },
              ]}
            />
          }
        />
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Reset demo data?"
        description="Projects, avatars, agents, API keys and your persona draft go back to the seeded sample workspace. You stay signed in."
        confirmLabel="Reset data"
        destructive
        onConfirm={() => {
          resetDemoData();
          useWizard.getState().reset("agent");
          setCaptureFile(null);
          qc.clear();
          setConfirm(false);
          toast.success("Demo data reset", {
            description: "The sample workspace has been restored.",
          });
        }}
      />
    </SettingsSection>
  );
}
