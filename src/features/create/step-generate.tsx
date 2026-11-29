"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check, Clapperboard, Clock, Languages, LayoutDashboard, Mic2, Pencil, Radio, RefreshCw, Sparkles, X, Zap } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge, ProgressRing, SimulatedBadge } from "@/components/ui/display";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useJob, useLanguages, useProject, useUsage, useVoiceMap } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { estimateSpeechSeconds, formatDuration, formatEta, formatNumber, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GenerationJob, ProjectKind } from "@/types/domain";
import { draftFingerprint, useWizard } from "./store";
import { estimateCredits } from "./step-persona";
import { StepHeader } from "./step-source";

export function projectKindFor(path: "agent" | "clone", mode: "video" | "live"): ProjectKind {
  if (path === "clone") return "twin";
  return mode === "live" ? "agent" : "video";
}

/** Whether the wizard's current render is finished and still matches the draft. */
export function useRenderState() {
  const { jobId, projectId, renderedFrom, draft } = useWizard();
  const job = useJob(jobId);
  const { data: project } = useProject(jobId && !job ? projectId : undefined);
  const fresh = renderedFrom === draftFingerprint(draft);
  // Jobs live in memory; after a refresh fall back to the project's stored status.
  const done = job ? job.status === "completed" : project ? project.status === "completed" || project.status === "published" : false;
  return { job, project, fresh, done: done && fresh, finishedButStale: done && !fresh };
}

export function StepGenerate({ onReview, onEdit }: { onReview: () => void; onEdit: () => void }) {
  const draft = useWizard((s) => s.draft);
  const jobId = useWizard((s) => s.jobId);
  const projectId = useWizard((s) => s.projectId);
  const setJob = useWizard((s) => s.setJob);
  const { job, project, done, finishedButStale } = useRenderState();
  const [starting, setStarting] = React.useState(false);
  const qc = useQueryClient();

  const start = async () => {
    setStarting(true);
    try {
      const fp = draftFingerprint(draft);
      const title = draft.name.trim() || "Untitled persona";
      const j = await services.generation.start({ draft, title, kind: projectKindFor(draft.path, draft.deliveryMode), projectId });
      setJob(j.id, j.projectId, fp);
      void qc.invalidateQueries({ queryKey: ["projects"] });
    } catch {
      toast.error("Couldn't start generation", { description: "Please try again." });
    } finally {
      setStarting(false);
    }
  };

  const showSummary = !jobId || finishedButStale || (!job && !project) || job?.status === "cancelled";

  return (
    <div className="mx-auto max-w-3xl">
      <AnimatePresence mode="wait">
        {showSummary ? (
          <motion.div key="summary" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Summary
              onStart={start}
              starting={starting}
              onEdit={onEdit}
              note={
                finishedButStale
                  ? "You changed the persona since the last render — generate again to see the update."
                  : job?.status === "cancelled"
                    ? "The previous generation was cancelled. Nothing was charged."
                    : jobId && !job && !project
                      ? "The previous demo session ended before the render finished."
                      : undefined
              }
            />
          </motion.div>
        ) : (
          <motion.div key="progress" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Progressing job={job} done={done} onReview={onReview} onEdit={onEdit} onRestart={start} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Summary({ onStart, starting, onEdit, note }: { onStart: () => void; starting: boolean; onEdit: () => void; note?: string }) {
  const draft = useWizard((s) => s.draft);
  const avatars = useAvatarMap();
  const voices = useVoiceMap();
  const { data: languages } = useLanguages();
  const { data: usage } = useUsage();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const voice = draft.voiceId ? voices.get(draft.voiceId) : undefined;
  const lang = languages?.find((l) => l.code === draft.language)?.name ?? draft.language;
  const live = draft.deliveryMode === "live";
  const credits = estimateCredits(draft.script, draft.deliveryMode);
  const left = usage ? usage.creditsTotal - usage.creditsUsed : undefined;
  const insufficient = left !== undefined && credits > left;

  return (
    <>
      <StepHeader title="Ready to generate" description={live ? "We'll provision your live persona — avatar, voice and knowledge — so you can test it before going public." : "We'll render your video. You can leave this page; we'll notify you when it's done."} />
      {note && (
        <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-soft p-3 text-[13px] text-warning-fg">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {note}
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface edge-highlight">
        <div className="flex flex-col gap-5 p-5 sm:flex-row">
          <div className="aspect-[4/5] w-full shrink-0 overflow-hidden rounded-xl sm:w-40">
            {avatar && <Portrait spec={avatar.portrait} style={avatar.style} expression={draft.expression} className="size-full" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold tracking-tight">{draft.name || "Untitled persona"}</p>
                <p className="text-[13px] text-fg-muted">{draft.path === "clone" ? "Digital twin" : "AI agent"} · {avatar?.name}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={onEdit}>
                <Pencil /> Edit
              </Button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <Item icon={live ? <Radio /> : <Clapperboard />} label="Delivery" value={live ? "Live interactive" : "Pre-recorded video"} />
              <Item icon={<Mic2 />} label="Voice" value={voice ? `${voice.name} · ${draft.voiceSettings.speed.toFixed(2)}×` : "—"} />
              <Item icon={<Languages />} label="Language" value={lang} />
              <Item icon={<Clock />} label={live ? "Knowledge" : "Length"} value={live ? pluralize(draft.knowledge?.length ?? 0, "source") : `≈ ${formatDuration(estimateSpeechSeconds(draft.script))}`} />
            </dl>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/50 px-5 py-4">
          <div className="text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Zap className="size-4 text-cobalt" /> ≈ {credits} credits {live && <span className="font-normal text-fg-muted">to provision</span>}
            </span>
            {left !== undefined && <p className={cn("text-xs", insufficient ? "text-danger-fg" : "text-fg-subtle")}>{insufficient ? "Not enough credits — top up in Billing." : `${formatNumber(left)} credits available`}</p>}
          </div>
          {insufficient ? (
            <Button asChild variant="secondary">
              <Link href="/settings/billing">Top up credits</Link>
            </Button>
          ) : (
            <Button size="lg" variant={draft.path === "clone" ? "ember" : "accent"} onClick={onStart} loading={starting} loadingText="Starting…">
              <Sparkles /> {live ? "Provision persona" : "Generate video"}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

function Item({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 text-fg-subtle [&_svg]:size-3.5">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-fg-subtle">{label}</dt>
        <dd className="truncate">{value}</dd>
      </div>
    </div>
  );
}

function Progressing({ job, done, onReview, onEdit, onRestart }: { job?: GenerationJob; done: boolean; onReview: () => void; onEdit: () => void; onRestart: () => void }) {
  const draft = useWizard((s) => s.draft);
  const avatars = useAvatarMap();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const tone = draft.path === "clone" ? "ember" : "cobalt";
  const failed = job?.status === "failed";
  const queued = job?.status === "queued";
  const progress = done ? 1 : (job?.progress ?? 0);

  return (
    <div className="flex flex-col items-center text-center">
      <div className="mb-3 flex items-center gap-2">
        <SimulatedBadge label="Simulated pipeline" />
      </div>
      <div className="relative">
        <ProgressRing value={progress} size={168} stroke={6} tone={failed ? "danger" : done ? "success" : tone}>
          <div className="size-[132px] overflow-hidden rounded-full">
            {avatar && <Portrait spec={avatar.portrait} style={avatar.style} framing="head" expression={draft.expression} speaking={done} processing={!done && !failed} className="size-full" />}
          </div>
        </ProgressRing>
        <AnimatePresence>
          {done && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.1 }}
              className="absolute right-2 bottom-2 flex size-9 items-center justify-center rounded-full bg-success text-white shadow-lg ring-4 ring-canvas"
            >
              <Check className="size-5" strokeWidth={3} />
            </motion.span>
          )}
          {failed && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-2 bottom-2 flex size-9 items-center justify-center rounded-full bg-danger text-white shadow-lg ring-4 ring-canvas">
              <X className="size-5" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <h1 className="mt-6 text-xl font-semibold tracking-tight md:text-2xl" aria-live="polite">
        {done ? (draft.deliveryMode === "live" ? "Your persona is live in preview" : "Your video is ready") : failed ? "Generation failed" : queued ? "Queued" : `${Math.round(progress * 100)}% — ${job?.stages[job.stageIndex]?.label ?? "Working"}`}
      </h1>
      <p className="mt-1.5 text-sm text-fg-muted">
        {done
          ? "Review it, refine anything, then publish."
          : failed
            ? job?.error
            : queued
              ? `Position ${job?.queuePosition} in queue · starts in a few seconds`
              : `About ${formatEta(job?.etaSec ?? 0)} remaining`}
      </p>

      {job && (
        <ol className="mt-8 w-full max-w-md text-left">
          {job.stages.map((s, i) => {
            const state = done || i < job.stageIndex ? "done" : i === job.stageIndex && !queued ? (failed ? "failed" : "active") : "pending";
            return (
              <li key={s.id} className="flex items-center gap-3 py-2">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] transition-colors duration-300",
                    state === "done" && "border-success bg-success text-white",
                    state === "active" && (tone === "ember" ? "border-ember text-ember" : "border-cobalt text-cobalt"),
                    state === "failed" && "border-danger bg-danger text-white",
                    state === "pending" && "border-line-strong text-fg-subtle",
                  )}
                >
                  {state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : state === "failed" ? <X className="size-3.5" /> : state === "active" ? <span className="size-2 animate-pulse rounded-full bg-current" /> : i + 1}
                </span>
                <span className={cn("text-[13.5px]", state === "pending" ? "text-fg-subtle" : "text-fg", state === "active" && "font-medium")}>{s.label}</span>
                {state === "active" && <Badge size="sm" tone={tone} className="ml-auto">In progress</Badge>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-2">
        {done ? (
          <Button size="lg" variant={tone === "ember" ? "ember" : "accent"} onClick={onReview}>
            Review result <ArrowRight />
          </Button>
        ) : failed ? (
          <>
            <Button variant="secondary" onClick={onEdit}>
              <Pencil /> Edit persona
            </Button>
            <Button
              loading={retrying}
              onClick={async () => {
                if (!job) return onRestart();
                setRetrying(true);
                try {
                  await services.generation.retry(job.id);
                } finally {
                  setRetrying(false);
                }
              }}
            >
              <RefreshCw /> Retry
            </Button>
          </>
        ) : (
          <>
            <Button asChild variant="secondary">
              <Link href="/dashboard">
                <LayoutDashboard /> Continue in background
              </Link>
            </Button>
            <Button variant="ghost" onClick={() => setConfirmCancel(true)}>
              Cancel
            </Button>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel generation?"
        description="Progress so far will be discarded. Your persona settings are kept, and no credits are charged."
        confirmLabel="Cancel generation"
        destructive
        loading={cancelling}
        onConfirm={async () => {
          if (!job) return;
          setCancelling(true);
          await services.generation.cancel(job.id);
          setCancelling(false);
          setConfirmCancel(false);
          toast.info("Generation cancelled");
        }}
      />
    </div>
  );
}
