"use client";

import * as React from "react";
import { motion } from "motion/react";
import { CheckCircle2, RefreshCw, ThumbsUp, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/display";
import { Chip, Slider } from "@/components/ui/controls";
import { Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/overlay";
import { SimPlayer } from "@/components/media/sim-player";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useLanguages } from "@/hooks/queries";
import { DEFAULT_RETRIEVAL } from "@/mocks/seed";
import { cn } from "@/lib/utils";
import type { Expression } from "@/types/domain";
import { Playground } from "@/features/agents/playground";
import { draftFingerprint, SCRIPT_MAX, useWizard } from "./store";
import { StepHeader } from "./step-source";

const EXPRESSIONS: Expression[] = ["warm", "happy", "neutral", "serious", "surprised"];

export function StepReview({ onRegenerate, onApprove }: { onRegenerate: () => void; onApprove: () => void }) {
  const draft = useWizard((s) => s.draft);
  const renderedFrom = useWizard((s) => s.renderedFrom);
  const approved = useWizard((s) => s.approved);
  const setApproved = useWizard((s) => s.setApproved);
  const avatars = useAvatarMap();
  const { data: languages } = useLanguages();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const lang = languages?.find((l) => l.code === draft.language);
  const live = draft.deliveryMode === "live";
  const [speaking, setSpeaking] = React.useState(false);
  const changed = renderedFrom !== draftFingerprint(draft);

  return (
    <div>
      <StepHeader
        title={live ? "Talk to your persona" : "Review your video"}
        description={live ? "Have a test conversation. Refine the persona if something feels off, then approve." : "Watch it through, refine what you'd change, then approve it for publishing."}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {live ? (
            <div className="grid gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-surface-2 md:aspect-auto">
                {avatar && <Portrait spec={avatar.portrait} style={avatar.style} expression={draft.expression} speaking={speaking} className="absolute inset-0 size-full" />}
                <span className="absolute top-3 left-3 rounded-md bg-black/50 px-2 py-1 text-[10.5px] font-medium tracking-wide text-white/90 backdrop-blur">DEMO PREVIEW · NO LIVE STREAM</span>
                <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[11px] text-white backdrop-blur">
                  <span className={cn("size-1.5 rounded-full", speaking ? "animate-pulse bg-success" : "bg-white/60")} />
                  {speaking ? "Speaking" : "Listening"}
                </span>
              </div>
              <Playground
                agentName={draft.name}
                greeting={draft.personality?.greeting}
                sources={draft.knowledge ?? []}
                retrieval={draft.retrieval ?? DEFAULT_RETRIEVAL}
                avatar={avatar}
                onSpeakingChange={setSpeaking}
                height="h-[360px]"
              />
            </div>
          ) : (
            <SimPlayer avatar={avatar} script={draft.script} expression={draft.expression} title={draft.name} subtitleLabel={lang?.name} />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5">
            <p className="text-[13px] text-fg-muted">
              {approved ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-success-fg">
                  <CheckCircle2 className="size-4" /> Approved for publishing
                </span>
              ) : changed ? (
                "You've made changes — regenerate to apply them before approving."
              ) : (
                "Happy with it? Approve to move on to publishing."
              )}
            </p>
            <div className="flex gap-2">
              {changed ? (
                <Button variant={draft.path === "clone" ? "ember" : "accent"} onClick={onRegenerate}>
                  <RefreshCw /> Regenerate with changes
                </Button>
              ) : (
                <Button
                  variant={approved ? "secondary" : "success"}
                  onClick={() => {
                    setApproved(true);
                    onApprove();
                  }}
                >
                  <ThumbsUp /> {approved ? "Continue to publish" : "Approve"}
                </Button>
              )}
            </div>
          </div>
        </div>
        <Refine />
      </div>
    </div>
  );
}

function Refine() {
  const draft = useWizard((s) => s.draft);
  const patchDraft = useWizard((s) => s.patchDraft);
  const { data: languages } = useLanguages();
  const vs = draft.voiceSettings;
  const live = draft.deliveryMode === "live";

  return (
    <motion.aside initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }} className="lg:sticky lg:top-6 lg:self-start">
      <Card>
        <CardHeader title="Refine" description="Changes apply on the next generation." icon={<Wand2 className="size-4" />} />
        <div className="flex flex-col gap-5 px-5 pb-5">
          {live ? (
            <div>
              <Label htmlFor="refine-greet" className="mb-1.5 block text-[13px]">
                Greeting
              </Label>
              <Textarea id="refine-greet" rows={3} value={draft.personality?.greeting ?? ""} onChange={(e) => patchDraft({ personality: { ...draft.personality, greeting: e.target.value } })} />
            </div>
          ) : (
            <div>
              <Label htmlFor="refine-script" className="mb-1.5 block text-[13px]">
                Script
              </Label>
              <Textarea id="refine-script" rows={6} maxLength={SCRIPT_MAX} value={draft.script} onChange={(e) => patchDraft({ script: e.target.value })} className="text-[13px]" />
            </div>
          )}
          <div>
            <p className="mb-2 text-[13px] font-medium">Expression</p>
            <div className="flex flex-wrap gap-1.5">
              {EXPRESSIONS.map((e) => (
                <Chip key={e} selected={draft.expression === e} onClick={() => patchDraft({ expression: e })} tone={draft.path === "clone" ? "ember" : "cobalt"}>
                  {e === "surprised" ? "Animated" : e[0].toUpperCase() + e.slice(1)}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between text-[13px]">
              <span className="font-medium">Speaking speed</span>
              <span className="font-mono text-xs text-fg-muted">{vs.speed.toFixed(2)}×</span>
            </div>
            <Slider aria-label="Speaking speed" min={0.5} max={2} step={0.05} value={[vs.speed]} onValueChange={([v]) => patchDraft({ voiceSettings: { ...vs, speed: v } })} />
          </div>
          <div>
            <Label htmlFor="refine-lang" className="mb-1.5 block text-[13px]">
              {live ? "Primary language" : "Language (dub)"}
            </Label>
            <Select id="refine-lang" value={draft.language} onValueChange={(v) => patchDraft({ language: v })} options={(languages ?? []).map((l) => ({ value: l.code, label: l.name }))} />
            <p className="mt-1.5 text-[11.5px] text-fg-subtle">Changing language re-voices the persona and regenerates subtitles.</p>
          </div>
        </div>
      </Card>
    </motion.aside>
  );
}
