"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clapperboard, FileText, PauseCircle, Radio, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, RadioCard, RadioGroup } from "@/components/ui/controls";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/overlay";
import { SegmentedControl } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useUsage } from "@/hooks/queries";
import { estimateSpeechSeconds, formatDuration, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Expression, Tone } from "@/types/domain";
import { SCRIPT_MAX, useWizard } from "./store";
import { StepHeader, WithPreview } from "./step-source";

const TEMPLATES = [
  {
    name: "Welcome message",
    text: "Hi, I'm {name}. Welcome aboard! Over the next two minutes I'll show you where everything lives, who to ask for help, and the three things worth doing in your first week. [pause 1s] Let's get started.",
  },
  {
    name: "Product update",
    text: "Hello everyone, {name} here with this week's product update. We shipped three improvements you asked for. [pause 1s] First, exports are now twice as fast. Second, you can share drafts with your team. And third, the new dashboard is live for everyone.",
  },
  {
    name: "Training introduction",
    text: "Welcome to this training module. I'm {name}, and I'll be your guide. By the end of this lesson you'll understand the key safety procedures and know exactly what to do if something goes wrong. [pause 1s] Let's begin with the basics.",
  },
];

const EXPRESSIONS: { value: Expression; label: string }[] = [
  { value: "warm", label: "Warm" },
  { value: "happy", label: "Happy" },
  { value: "neutral", label: "Neutral" },
  { value: "serious", label: "Serious" },
  { value: "surprised", label: "Animated" },
];

const TONES: Tone[] = ["friendly", "professional", "empathetic", "playful", "concise"];

/** 1 credit per 2 seconds of rendered video — mirrors the indicative pricing page. */
export function estimateCredits(script: string, mode: "video" | "live") {
  if (mode === "live") return 25;
  return Math.max(5, Math.ceil(estimateSpeechSeconds(script) / 2));
}

export function StepPersona() {
  const draft = useWizard((s) => s.draft);
  const patchDraft = useWizard((s) => s.patchDraft);
  const avatars = useAvatarMap();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const p = draft.personality ?? {};
  const setP = (patch: Partial<typeof p>) => patchDraft({ personality: { ...p, ...patch } });
  const isClone = draft.path === "clone";

  return (
    <WithPreview>
      <StepHeader title="Shape the persona" description="Name it, choose how it reaches people, and decide what it says." />

      <div className="flex flex-col gap-7">
        <Field label="Persona name" hint={isClone ? "How your twin is labelled in projects and disclosures." : "Shown to viewers and in the agent widget."}>
          {(a) => <Input {...a} value={draft.name} maxLength={60} onChange={(e) => patchDraft({ name: e.target.value })} placeholder={isClone ? "e.g. Alex — weekly updates" : "e.g. Nova, support guide"} />}
        </Field>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">Delivery mode</legend>
          <RadioGroup value={draft.deliveryMode} onValueChange={(v) => patchDraft({ deliveryMode: v as "video" | "live" })} className="sm:grid-cols-2">
            <RadioCard value="video" icon={<Clapperboard className="size-4" />} title="Pre-recorded video" description="Render a scripted video to share, download or embed." />
            <RadioCard value="live" icon={<Radio className="size-4" />} title="Live interactive" description="Real-time conversations grounded in your knowledge base." />
          </RadioGroup>
        </fieldset>

        <AnimatePresence mode="wait" initial={false}>
          {draft.deliveryMode === "video" ? (
            <motion.div key="video" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
              <ScriptEditor />
            </motion.div>
          ) : (
            <motion.div key="live" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="grid gap-5">
              <Field label="Role" hint="One line on who this agent is and who it serves.">
                {(a) => <Input {...a} value={p.role ?? ""} onChange={(e) => setP({ role: e.target.value })} placeholder="e.g. Customer support guide for Northlake's online store" />}
              </Field>
              <div>
                <p className="mb-2 text-[13px] font-medium">Tone</p>
                <div className="flex flex-wrap gap-1.5">
                  {TONES.map((t) => (
                    <Chip key={t} selected={p.tone === t} onClick={() => setP({ tone: t })}>
                      {t[0].toUpperCase() + t.slice(1)}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium">Response length</p>
                <SegmentedControl
                  aria-label="Response length"
                  value={p.responseStyle ?? "balanced"}
                  onChange={(v) => setP({ responseStyle: v })}
                  options={[
                    { value: "brief", label: "Brief" },
                    { value: "balanced", label: "Balanced" },
                    { value: "detailed", label: "Detailed" },
                  ]}
                />
              </div>
              <Field label="Opening greeting">
                {(a) => <Textarea {...a} rows={2} value={p.greeting ?? ""} onChange={(e) => setP({ greeting: e.target.value })} placeholder={`Hi, I'm ${draft.name || "Nova"}. What can I help you with today?`} />}
              </Field>
              <Field label="Instructions" optional hint="How the agent should behave, in plain language.">
                {(a) => <Textarea {...a} rows={3} value={p.instructions ?? ""} onChange={(e) => setP({ instructions: e.target.value })} placeholder="Answer from the knowledge base. Offer to connect a human for billing disputes." />}
              </Field>
              <Field label="Boundaries" optional hint="Topics to decline or redirect.">
                {(a) => <Textarea {...a} rows={2} value={p.boundaries ?? ""} onChange={(e) => setP({ boundaries: e.target.value })} placeholder="No legal or medical advice. Never discuss competitors' pricing." />}
              </Field>
            </motion.div>
          )}
        </AnimatePresence>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">Expression</legend>
          <div role="radiogroup" aria-label="Expression" className="flex flex-wrap gap-2">
            {EXPRESSIONS.map((e) => {
              const on = draft.expression === e.value;
              return (
                <button
                  key={e.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => patchDraft({ expression: e.value })}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-xl border p-2 pb-1.5 transition-[border-color,box-shadow] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
                    on ? (isClone ? "border-ember ring-2 ring-ember/25" : "border-cobalt ring-2 ring-cobalt/25") : "border-line hover:border-line-strong",
                  )}
                >
                  {avatar ? <Portrait spec={avatar.portrait} style={avatar.style} framing="head" expression={e.value} className="size-14 rounded-lg" /> : <span className="size-14 rounded-lg bg-surface-2" />}
                  <span className={cn("text-xs", on ? "font-medium text-fg" : "text-fg-muted")}>{e.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </WithPreview>
  );
}

function ScriptEditor() {
  const draft = useWizard((s) => s.draft);
  const patchDraft = useWizard((s) => s.patchDraft);
  const { data: usage } = useUsage();
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const script = draft.script;
  const words = script.trim() ? script.trim().split(/\s+/).length : 0;
  const secs = estimateSpeechSeconds(script.replace(/\[pause[^\]]*\]/g, "")) + (script.match(/\[pause/g)?.length ?? 0);
  const credits = estimateCredits(script, "video");
  const left = usage ? usage.creditsTotal - usage.creditsUsed : undefined;
  const over = script.length > SCRIPT_MAX;

  const insert = (text: string) => {
    const el = ref.current;
    if (!el) return patchDraft({ script: script + text });
    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const next = script.slice(0, start) + text + script.slice(end);
    patchDraft({ script: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <div>
      <div className="mb-2 flex items-end justify-between gap-2">
        <label htmlFor="script" className="text-[13px] font-medium">
          Script
        </label>
        <div className="flex gap-1">
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="xs">
                <FileText /> Templates
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>Start from a template</MenuLabel>
              {TEMPLATES.map((t) => (
                <MenuItem key={t.name} onSelect={() => patchDraft({ script: t.text.replaceAll("{name}", draft.name.trim() || "your host") })}>
                  {t.name}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <Button variant="ghost" size="xs" onClick={() => insert(" [pause 1s] ")}>
            <PauseCircle /> Pause
          </Button>
        </div>
      </div>
      <div className={cn("overflow-hidden rounded-xl border bg-surface transition-colors focus-within:border-cobalt focus-within:ring-3 focus-within:ring-cobalt/15", over ? "border-danger" : "border-line-strong")}>
        <textarea
          id="script"
          ref={ref}
          value={script}
          onChange={(e) => patchDraft({ script: e.target.value })}
          rows={9}
          placeholder="Write what your persona will say. Use [pause 1s] for a beat between ideas."
          className="block w-full resize-y bg-transparent px-4 py-3 text-[14.5px] leading-relaxed outline-none placeholder:text-fg-subtle"
          aria-describedby="script-meta"
          aria-invalid={over}
        />
        <div id="script-meta" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-2/50 px-4 py-2 text-xs text-fg-muted">
          <span className="tabular">{formatNumber(words)} words</span>
          <span className="tabular">≈ {formatDuration(secs)}</span>
          <span className={cn("tabular", over && "font-medium text-danger-fg")}>
            {formatNumber(script.length)} / {formatNumber(SCRIPT_MAX)}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 tabular">
            <Zap className="size-3" /> ≈ {credits} credits
            {left !== undefined && <span className="text-fg-subtle"> · {formatNumber(left)} left</span>}
          </span>
        </div>
      </div>
    </div>
  );
}
