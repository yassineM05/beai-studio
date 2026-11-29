"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, Tooltip } from "@/components/ui/overlay";
import { Logo } from "@/components/brand/logo";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { slide } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { PersonaPath } from "@/types/domain";
import { getCaptureFile, setCaptureFile, stepBlocker, stepsFor, useWizard, type StepId } from "./store";
import { StepPath } from "./step-path";
import { StepSource } from "./step-source";
import { StepVoice } from "./step-voice";
import { StepPersona } from "./step-persona";
import { StepKnowledge } from "./step-knowledge";
import { StepGenerate, useRenderState } from "./step-generate";
import { StepReview } from "./step-review";
import { StepPublish } from "./step-publish";

function hasWork(s: { touchedAt?: string; draft: { name: string; avatarId?: string; script: string } }) {
  return !!s.touchedAt && !!(s.draft.name || s.draft.avatarId || s.draft.script);
}

export function CreateWizard() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const state = useWizard();
  const { draft, capture, jobId, approved, publish, touchedAt } = state;
  const render = useRenderState();
  const steps = stepsFor(draft);
  const requested = params.get("step") as StepId | null;
  // A saved draft on the other path? Ask before replacing it.
  const [resumeFrom, setResumeFrom] = React.useState<PersonaPath | null>(() => {
    const qPath = params.get("path") as PersonaPath | null;
    const s = useWizard.getState();
    if (s.publish.publishedAt || !qPath || qPath === s.draft.path) return null;
    return hasWork(s) ? qPath : null;
  });
  const [advancing, setAdvancing] = React.useState(false);
  const [exitOpen, setExitOpen] = React.useState(false);
  const initialised = React.useRef(false);

  const blockerFor = React.useCallback((id: StepId) => stepBlocker(id, { draft, capture, jobId, approved }, render.done), [draft, capture, jobId, approved, render.done]);

  /** Furthest step the user may visit: everything before it is complete. */
  const reachable = React.useMemo(() => {
    let i = 0;
    while (i < steps.length - 1 && !blockerFor(steps[i].id)) i++;
    return i;
  }, [steps, blockerFor]);

  const go = React.useCallback(
    (id: StepId, mode: "push" | "replace" = "push") => {
      const url = `/create?path=${useWizard.getState().draft.path}&step=${id}`;
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [router],
  );

  // First visit: reconcile the URL's path with any saved draft.
  React.useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    const qPath = params.get("path") as PersonaPath | null;
    const s = useWizard.getState();
    if (s.publish.publishedAt) {
      // Previous flow finished — start clean.
      s.reset(qPath ?? "agent");
      if (requested && requested !== "path") go("path", "replace");
      return;
    }
    if (qPath && qPath !== s.draft.path && !hasWork(s)) s.setPath(qPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the URL on a step the user can actually be on.
  const currentIndex = React.useMemo(() => {
    const i = requested ? steps.findIndex((s) => s.id === requested) : 0;
    if (i < 0) return 0;
    return Math.min(i, reachable);
  }, [requested, steps, reachable]);
  const current = steps[currentIndex];

  React.useEffect(() => {
    if (requested && requested !== current.id && !resumeFrom) go(current.id, "replace");
  }, [requested, current.id, go, resumeFrom]);

  // Slide direction follows step order (derived during render, no refs).
  const [nav, setNav] = React.useState({ index: currentIndex, dir: 1 });
  if (nav.index !== currentIndex) setNav({ index: currentIndex, dir: currentIndex > nav.index ? 1 : -1 });
  const dir = nav.index !== currentIndex ? (currentIndex > nav.index ? 1 : -1) : nav.dir;

  const blocker = blockerFor(current.id);
  const next = steps[currentIndex + 1];
  const prev = steps[currentIndex - 1];

  const advance = async () => {
    if (blocker || !next) return;
    // Clone path: the twin avatar is created only after consent and liveness.
    if (current.id === "source" && draft.path === "clone" && !capture.avatarId) {
      setAdvancing(true);
      try {
        const file = getCaptureFile() ?? new File([], capture.fileName ?? "capture.jpg");
        const a = await services.avatars.upload({ name: `${draft.name.trim() || "My"} twin`.replace(/^My twin$/, "My digital twin"), file, kind: "twin" });
        state.patchCapture({ avatarId: a.id, uploadedFor: capture.fileName });
        state.patchDraft({ avatarId: a.id });
        void qc.invalidateQueries({ queryKey: ["avatars"] });
        toast.success("Consent recorded", { description: "Your twin is being prepared while you continue." });
      } catch {
        toast.error("Couldn't upload your capture", { description: "Please try again." });
        setAdvancing(false);
        return;
      }
      setAdvancing(false);
    }
    go(next.id);
  };

  const isGenerateFlow = current.id === "generate" || current.id === "review" || current.id === "publish";
  const hideFooter = current.id === "publish" && !!publish.publishedAt;

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-4 md:px-6">
          <Link href="/dashboard" aria-label="BEAI Studio home" className="shrink-0">
            <Logo className="h-5" />
          </Link>
          <Stepper steps={steps} current={currentIndex} reachable={reachable} onGo={(id) => go(id)} tone={draft.path === "clone" ? "ember" : "cobalt"} />
          <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={() => (touchedAt && !publish.publishedAt ? setExitOpen(true) : router.push("/dashboard"))}>
            <X /> <span className="hidden sm:inline">Save & exit</span>
          </Button>
        </div>
        <MobileProgress steps={steps} current={currentIndex} tone={draft.path === "clone" ? "ember" : "cobalt"} />
      </header>

      <main id="main" className="relative flex-1">
        <div className="mx-auto max-w-[1200px] px-4 py-8 md:px-8 md:py-10">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={current.id} custom={dir} variants={slide} initial="enter" animate="center" exit="exit">
              {current.id === "path" && <StepPath onChoose={() => go("source")} />}
              {current.id === "source" && <StepSource />}
              {current.id === "voice" && <StepVoice />}
              {current.id === "persona" && <StepPersona />}
              {current.id === "knowledge" && <StepKnowledge />}
              {current.id === "generate" && <StepGenerate onReview={() => go("review")} onEdit={() => go("persona")} />}
              {current.id === "review" && <StepReview onRegenerate={() => go("generate")} onApprove={() => go("publish")} />}
              {current.id === "publish" && (
                <StepPublish
                  onCreateAnother={() => {
                    state.reset(draft.path);
                    setCaptureFile(null);
                    go("path");
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {!hideFooter && (
        <footer className="sticky bottom-0 z-30 border-t border-line bg-canvas/90 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 md:px-8">
            <Button variant="ghost" onClick={() => prev && go(prev.id)} disabled={!prev} className={cn(!prev && "invisible")}>
              <ArrowLeft /> Back
            </Button>
            <AnimatePresence mode="wait">
              {blocker && current.id !== "path" && !isGenerateFlow && (
                <motion.p
                  key={blocker}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="ml-auto hidden items-center gap-1.5 text-[13px] text-fg-muted md:flex"
                >
                  <Info className="size-3.5" /> {blocker}
                </motion.p>
              )}
            </AnimatePresence>
            {next && (
              <Tooltip content={blocker ?? ""} disabled={!blocker}>
                <span className={cn(!(blocker && current.id !== "path" && !isGenerateFlow) && "ml-auto", "inline-flex")}>
                  <Button
                    onClick={advance}
                    disabled={!!blocker}
                    loading={advancing}
                    loadingText="Saving consent…"
                    variant={draft.path === "clone" ? "ember" : "accent"}
                    className="min-w-32"
                  >
                    {current.id === "path" ? "Get started" : `Continue to ${next.short.toLowerCase()}`}
                    <ArrowRight />
                  </Button>
                </span>
              </Tooltip>
            )}
          </div>
        </footer>
      )}

      <Dialog
        open={!!resumeFrom}
        onOpenChange={(v) => !v && setResumeFrom(null)}
        title="Pick up where you left off?"
        description={`You have an unfinished ${draft.path === "clone" ? "digital twin" : "AI agent"}${draft.name ? ` — “${draft.name}”` : ""}.`}
        size="sm"
        hideClose
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                state.reset(resumeFrom!);
                setCaptureFile(null);
                setResumeFrom(null);
                go("path", "replace");
              }}
            >
              Start new {resumeFrom === "clone" ? "twin" : "agent"}
            </Button>
            <Button
              onClick={() => {
                setResumeFrom(null);
                go(current.id, "replace");
              }}
            >
              Resume draft
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-fg-muted">Starting new discards the saved draft. Projects you already generated stay in your library.</p>
      </Dialog>

      <Dialog
        open={exitOpen}
        onOpenChange={setExitOpen}
        title="Leave the creator?"
        description="Your progress is saved on this device. Come back any time from Create new."
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                state.reset(draft.path);
                setCaptureFile(null);
                setExitOpen(false);
                router.push("/dashboard");
              }}
            >
              Discard draft
            </Button>
            <Button
              onClick={() => {
                setExitOpen(false);
                toast.success("Draft saved");
                router.push("/dashboard");
              }}
            >
              Save & exit
            </Button>
          </>
        }
      />
    </div>
  );
}

function Stepper({
  steps,
  current,
  reachable,
  onGo,
  tone,
}: {
  steps: ReturnType<typeof stepsFor>;
  current: number;
  reachable: number;
  onGo: (id: StepId) => void;
  tone: "cobalt" | "ember";
}) {
  return (
    <nav aria-label="Creation steps" className="mx-auto hidden min-w-0 lg:block">
      <ol className="flex items-center gap-1">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          const can = i <= reachable && !active;
          return (
            <li key={s.id} className="flex items-center gap-1">
              {i > 0 && <span className={cn("h-px w-4 transition-colors duration-300 xl:w-6", i <= current ? (tone === "ember" ? "bg-ember/60" : "bg-cobalt/60") : "bg-line")} aria-hidden />}
              <button
                type="button"
                onClick={() => can && onGo(s.id)}
                disabled={!can}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-[12.5px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-cobalt",
                  active ? "font-medium text-fg" : done ? "text-fg-muted hover:text-fg" : can ? "text-fg-muted hover:text-fg" : "text-fg-subtle",
                )}
              >
                {active && <motion.span layoutId="step-pill" className="absolute inset-0 rounded-full bg-surface-2" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <span
                  className={cn(
                    "relative flex size-5 items-center justify-center rounded-full text-[10.5px] font-medium transition-colors duration-300",
                    done || active ? (tone === "ember" ? "bg-ember text-on-ember" : "bg-cobalt text-on-cobalt") : "border border-line-strong",
                  )}
                >
                  {done ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className="relative">{s.short}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function MobileProgress({ steps, current, tone }: { steps: ReturnType<typeof stepsFor>; current: number; tone: "cobalt" | "ember" }) {
  return (
    <div className="lg:hidden">
      <div className="flex items-center justify-between px-4 pb-2 text-xs text-fg-muted">
        <span>
          Step {current + 1} of {steps.length} · <span className="font-medium text-fg">{steps[current].label}</span>
        </span>
      </div>
      <div className="h-0.5 bg-line">
        <motion.div
          className={cn("h-full", tone === "ember" ? "bg-ember" : "bg-cobalt")}
          animate={{ width: `${((current + 1) / steps.length) * 100}%` }}
          transition={{ type: "spring", stiffness: 200, damping: 30 }}
        />
      </div>
    </div>
  );
}
