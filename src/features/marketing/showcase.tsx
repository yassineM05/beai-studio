"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ArrowRight, Check, FileText, Film, MessageSquareText, Type, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, SimulatedBadge } from "@/components/ui/display";
import { SegmentedControl } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { Reveal } from "@/components/motion/reveal";
import { AVATARS } from "@/mocks/catalog";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

type ShowTab = "humans" | "video" | "agents";

const COPY: Record<ShowTab, { title: string; body: string; points: string[]; cta: string }> = {
  humans: {
    title: "A cast of digital humans — or your own",
    body: "Pick from studio-quality presenters, or create an avatar from a single photo or a one-minute video. Every custom likeness is consent-verified before it can speak.",
    points: ["Standard, Express, Premium and Studio quality tiers", "Photoreal and illustrated styles", "Personal digital twins with liveness checks"],
    cta: "Browse avatars",
  },
  video: {
    title: "Scripted video without cameras or reshoots",
    body: "Write a script, choose a voice and lay out scenes with backgrounds, overlays and captions. Edit one line and regenerate — no studio booking required.",
    points: ["Multi-scene timeline with transitions", "Subtitles and dubbing in 120+ languages", "Brand backgrounds, logos and lower-thirds"],
    cta: "Open video studio",
  },
  agents: {
    title: "Agents that listen, answer and cite their sources",
    body: "Give an avatar a role, a personality and a knowledge base. Test grounded answers in the playground, then embed the agent on your site with one snippet.",
    points: ["Knowledge from PDFs, docs and websites", "Answers cite the page they came from", "Embed widget, REST API and webhooks"],
    cta: "Build an agent",
  },
};

function HumansVisual() {
  const picks = AVATARS.filter((a) => a.status === "ready").slice(0, 8);
  const [selected, setSelected] = React.useState(picks[0].id);
  return (
    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
      {picks.map((a, i) => (
        <motion.button
          key={a.id}
          type="button"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: i * 0.04, duration: 0.4, ease: ease.out }}
          onClick={() => setSelected(a.id)}
          aria-pressed={selected === a.id}
          className={cn(
            "group relative aspect-[4/5] overflow-hidden rounded-xl border transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5",
            selected === a.id ? "border-cobalt shadow-[0_0_0_3px_var(--cobalt-soft)]" : "border-line",
          )}
        >
          <Portrait spec={a.portrait} style={a.style} className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.04]" alt={a.name} />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/60 to-transparent px-2 pt-6 pb-1.5">
            <span className="text-[11.5px] font-medium text-white">{a.name}</span>
            {selected === a.id && (
              <motion.span layoutId="show-sel" className="flex size-4 items-center justify-center rounded-full bg-cobalt text-white">
                <Check className="size-2.5" strokeWidth={3} />
              </motion.span>
            )}
          </div>
          <span className="absolute top-1.5 left-1.5 rounded-md bg-black/40 px-1.5 py-0.5 text-[9.5px] font-medium tracking-wide text-white/90 capitalize backdrop-blur">
            {a.quality}
          </span>
        </motion.button>
      ))}
    </div>
  );
}

function VideoVisual() {
  const [scene, setScene] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setScene((s) => (s + 1) % 4), 2200);
    return () => clearInterval(t);
  }, []);
  const bgs = ["linear-gradient(135deg,#1C2233,#2E3A55)", "linear-gradient(135deg,#E9E4DA,#D7CDBD)", "linear-gradient(135deg,#1F2A27,#3D5A4F)", "linear-gradient(135deg,#2B2E36,#4A3A35)"];
  const lines = ["Welcome to Q4 at Northlake.", "Three launches shipped on time.", "Customer NPS rose to 61.", "Here's what's next for 2027."];
  const nova = AVATARS[0];
  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-video overflow-hidden rounded-xl border border-line">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={scene}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="absolute inset-0"
            style={{ background: bgs[scene] }}
          />
        </AnimatePresence>
        <motion.div
          animate={{ x: scene % 2 ? "-22%" : "0%" }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
          className="absolute inset-x-[25%] bottom-0 top-[12%]"
        >
          <Portrait spec={nova.portrait} bare speaking className="size-full" />
        </motion.div>
        <AnimatePresence mode="wait">
          <motion.div
            key={`l${scene}`}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: ease.out }}
            className="absolute bottom-4 left-4 rounded-md bg-white/92 px-3 py-1.5 shadow-md"
          >
            <p className="text-[11px] font-semibold text-[#111215]">{lines[scene]}</p>
          </motion.div>
        </AnimatePresence>
        <span className="absolute top-3 right-3 rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white/90 backdrop-blur">
          Scene {scene + 1}/4
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {bgs.map((bg, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setScene(i)}
            className={cn(
              "relative h-14 overflow-hidden rounded-lg border text-left transition-all",
              i === scene ? "border-cobalt shadow-[0_0_0_2px_var(--cobalt-soft)]" : "border-line opacity-70 hover:opacity-100",
            )}
            style={{ background: bg }}
            aria-label={`Scene ${i + 1}`}
          >
            <span className="absolute bottom-1 left-1.5 font-mono text-[9px] text-white/80 mix-blend-difference">0{i + 1}</span>
            {i === scene && (
              <motion.span
                key={`p${scene}`}
                className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-cobalt"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 2.2, ease: "linear" }}
              />
            )}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-[11px] text-fg-muted">
        {[
          [Type, "Lower-third"],
          [Film, "Fade transition"],
          [UserRound, "Avatar left"],
        ].map(([Icon, t]) => {
          const I = Icon as typeof Type;
          return (
            <span key={t as string} className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-2 py-1">
              <I className="size-3" /> {t as string}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function AgentVisual() {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (!inView) return;
    const timers = [setTimeout(() => setStep(1), 400), setTimeout(() => setStep(2), 1300), setTimeout(() => setStep(3), 2400)];
    return () => timers.forEach(clearTimeout);
  }, [inView]);
  const nova = AVATARS[0];
  return (
    <div ref={ref} className="overflow-hidden rounded-xl border border-line bg-surface-2/50">
      <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Portrait spec={nova.portrait} framing="head" className="size-8 rounded-full" />
          <div>
            <p className="text-[13px] font-medium">Support Nova</p>
            <p className="flex items-center gap-1 text-[11px] text-success-fg">
              <span className="size-1.5 rounded-full bg-success" /> Online · 5 sources
            </p>
          </div>
        </div>
        <SimulatedBadge label="Preview" />
      </div>
      <div className="flex min-h-[260px] flex-col gap-3 p-4">
        <AnimatePresence>
          {step >= 1 && (
            <motion.div
              key="q"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-inverse px-3.5 py-2 text-[13px] text-inverse-fg"
            >
              What&apos;s your return policy?
            </motion.div>
          )}
          {step === 2 && (
            <motion.div key="typing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex gap-1 px-2">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 rounded-full bg-fg-subtle" style={{ animation: `typing 1.2s ${i * 0.15}s infinite` }} />
              ))}
            </motion.div>
          )}
          {step >= 3 && (
            <motion.div
              key="a"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: ease.out }}
              className="max-w-[88%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5 text-[13px] leading-relaxed"
            >
              You can return unworn items within <strong className="font-semibold">30 days</strong> with a receipt. Refunds reach your original payment method in 5–7 business days.
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3 }}
                className="mt-2 flex flex-wrap items-center gap-1.5"
              >
                <span className="inline-flex items-center gap-1 rounded-md bg-cobalt-soft px-1.5 py-0.5 text-[11px] font-medium text-cobalt-fg">
                  <FileText className="size-3" /> returns-policy.pdf · p.2
                </span>
                <Badge tone="success" size="sm">confidence high</Badge>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Showcase() {
  const [tab, setTab] = React.useState<ShowTab>("humans");
  const c = COPY[tab];
  return (
    <section id="product" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-medium tracking-[0.14em] text-fg-subtle uppercase">The studio</p>
        <h2 className="mt-3 text-[2.25rem] leading-[1.08] font-semibold tracking-[-0.03em] text-balance md:text-display-sm">
          One studio. <span className="font-serif font-normal text-fg-muted italic">Three ways to show up.</span>
        </h2>
      </Reveal>

      <Reveal delay={0.1} className="mt-10 flex justify-center">
        <SegmentedControl<ShowTab>
          aria-label="Product area"
          value={tab}
          onChange={setTab}
          options={[
            { value: "humans", label: "Digital humans", icon: <UserRound /> },
            { value: "video", label: "AI video", icon: <Film /> },
            { value: "agents", label: "Interactive agents", icon: <MessageSquareText /> },
          ]}
        />
      </Reveal>

      <Reveal delay={0.15} className="mt-10">
        <div className="grid items-center gap-10 rounded-2xl border border-line bg-surface p-6 edge-highlight md:p-10 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.3, ease: ease.out }}
            >
              <h3 className="text-2xl font-semibold tracking-tight text-balance">{c.title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-fg-muted">{c.body}</p>
              <ul className="mt-6 flex flex-col gap-3">
                {c.points.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg">
                      <Check className="size-3" strokeWidth={2.5} />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <Button asChild variant="secondary" className="mt-8">
                <Link href="/sign-up">
                  {c.cta} <ArrowRight className="transition-transform group-hover/button:translate-x-0.5" />
                </Link>
              </Button>
            </motion.div>
          </AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ duration: 0.35, ease: ease.out }}
            >
              {tab === "humans" && <HumansVisual />}
              {tab === "video" && <VideoVisual />}
              {tab === "agents" && <AgentVisual />}
            </motion.div>
          </AnimatePresence>
        </div>
      </Reveal>
    </section>
  );
}

export function TwoPaths() {
  const paths = [
    {
      key: "agent",
      eyebrow: "Path A",
      title: "Build an AI Agent",
      body: "Design a synthetic persona from a library avatar and a chosen voice, ground it in your knowledge, and deploy it live.",
      steps: ["Associate an avatar", "Pick a voice", "Connect knowledge sources", "Test, then deploy"],
      meta: "About 5 minutes · no camera needed",
      tone: "cobalt" as const,
      avatar: AVATARS[0],
    },
    {
      key: "clone",
      eyebrow: "Path B",
      title: "Clone Myself",
      body: "Create a personal digital twin from your own face and voice. Consent and a liveness check come first — not buried in the terms.",
      steps: ["Capture a photo or short video", "Confirm consent + liveness", "Record a voice sample", "Script and generate"],
      meta: "About 8 minutes · photo or 1-min video",
      tone: "ember" as const,
      avatar: AVATARS.find((a) => a.kind === "twin")!,
    },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 pb-24 md:px-8 md:pb-32">
      <Reveal className="max-w-2xl">
        <p className="text-xs font-medium tracking-[0.14em] text-fg-subtle uppercase">Two paths, one pipeline</p>
        <h2 className="mt-3 text-[2.25rem] leading-[1.08] font-semibold tracking-[-0.03em] text-balance md:text-display-sm">
          Agents and twins carry different risks. <span className="font-serif font-normal text-fg-muted italic">So they start differently.</span>
        </h2>
      </Reveal>
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        {paths.map((p, i) => (
          <Reveal key={p.key} delay={i * 0.1}>
            <Link
              href="/sign-up"
              className={cn(
                "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface p-7 transition-[border-color,transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg edge-highlight",
                p.tone === "cobalt" ? "hover:border-cobalt/50" : "hover:border-ember/50",
              )}
            >
              <div
                className={cn(
                  "pointer-events-none absolute -top-24 -right-24 size-64 rounded-full opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100",
                  p.tone === "cobalt" ? "bg-cobalt/15" : "bg-ember/15",
                )}
              />
              <div className="flex items-start justify-between gap-6">
                <div>
                  <span className={cn("text-xs font-semibold tracking-wider uppercase", p.tone === "cobalt" ? "text-cobalt-fg" : "text-ember-fg")}>
                    {p.eyebrow}
                  </span>
                  <h3 className="mt-2 text-2xl font-semibold tracking-tight">{p.title}</h3>
                </div>
                <div className={cn("relative size-16 shrink-0 overflow-hidden rounded-2xl ring-2", p.tone === "cobalt" ? "ring-cobalt/40" : "ring-ember/40")}>
                  <Portrait spec={p.avatar.portrait} framing="head" className="absolute inset-0" />
                </div>
              </div>
              <p className="mt-4 text-[15px] leading-relaxed text-fg-muted">{p.body}</p>
              <ol className="mt-6 flex flex-col gap-2.5">
                {p.steps.map((s, j) => (
                  <li key={s} className="flex items-center gap-3 text-sm">
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-medium",
                        p.tone === "cobalt" ? "bg-cobalt-soft text-cobalt-fg" : "bg-ember-soft text-ember-fg",
                      )}
                    >
                      {j + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
              <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
                <span className="text-[13px] text-fg-subtle">{p.meta}</span>
                <span className="inline-flex items-center gap-1 text-sm font-medium">
                  Start <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

