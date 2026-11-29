"use client";

import * as React from "react";
import { motion } from "motion/react";
import { Bot, Check, ScanFace } from "lucide-react";
import { Portrait } from "@/components/media/portrait";
import { getAvatar } from "@/mocks/catalog";
import { cn } from "@/lib/utils";
import type { PersonaPath } from "@/types/domain";
import { useWizard } from "./store";

const PATHS: {
  id: PersonaPath;
  title: string;
  body: string;
  icon: typeof Bot;
  points: string[];
  time: string;
  avatars: string[];
}[] = [
  {
    id: "agent",
    title: "Create an AI agent",
    body: "A synthetic persona with its own face and voice — answers from your knowledge base, live or on video.",
    icon: Bot,
    points: ["Pick from 100+ stock avatars", "Grounded in your documents", "Embed on any site"],
    time: "About 5 minutes",
    avatars: ["av_nova", "av_haruto", "av_mei"],
  },
  {
    id: "clone",
    title: "Clone myself",
    body: "A digital twin of you, built from your own photo or video and voice — with consent recorded at every step.",
    icon: ScanFace,
    points: ["Upload or record yourself", "Optional voice clone", "Consent & liveness verified"],
    time: "About 8 minutes",
    avatars: ["av_twin_alex"],
  },
];

export function StepPath({ onChoose }: { onChoose: () => void }) {
  const path = useWizard((s) => s.draft.path);
  const setPath = useWizard((s) => s.setPath);

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] md:text-[32px]">
          What would you like to <span className="font-serif font-normal italic">create</span>?
        </h1>
        <p className="mt-2 text-sm text-fg-muted">Both paths end in a video or live persona. You can switch later without losing your script.</p>
      </header>
      <div role="radiogroup" aria-label="Persona path" className="grid gap-4 md:grid-cols-2">
        {PATHS.map((p, i) => {
          const selected = path === p.id;
          const tone = p.id === "agent" ? "cobalt" : "ember";
          return (
            <motion.button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={selected}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.06 + i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => setPath(p.id)}
              onDoubleClick={() => {
                setPath(p.id);
                onChoose();
              }}
              className={cn(
                "group relative flex flex-col overflow-hidden rounded-2xl border bg-surface text-left transition-[border-color,box-shadow,transform] duration-200 outline-none hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
                selected
                  ? tone === "cobalt"
                    ? "border-cobalt shadow-[0_0_0_1px_var(--cobalt),0_12px_32px_-12px_color-mix(in_oklab,var(--cobalt)_45%,transparent)]"
                    : "border-ember shadow-[0_0_0_1px_var(--ember),0_12px_32px_-12px_color-mix(in_oklab,var(--ember)_45%,transparent)]"
                  : "border-line hover:border-line-strong hover:shadow-md",
              )}
            >
              <div className={cn("relative h-44 overflow-hidden", tone === "cobalt" ? "bg-cobalt-soft" : "bg-ember-soft")}>
                <div className="absolute inset-0 bg-grid opacity-40 mask-radial" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-center gap-2">
                  {p.avatars.map((id, k) => {
                    const a = getAvatar(id);
                    if (!a) return null;
                    const center = p.avatars.length === 1 || k === 1;
                    return (
                      <motion.div
                        key={id}
                        className={cn("overflow-hidden rounded-t-xl border border-b-0 border-white/40 shadow-lg", center ? "z-10 h-36 w-28" : "h-28 w-22 opacity-90")}
                        animate={selected ? { y: 0 } : { y: center ? 6 : 12 }}
                        transition={{ type: "spring", stiffness: 260, damping: 24 }}
                      >
                        <Portrait spec={a.portrait} style={a.style} framing="bust" speaking={selected && center} className="size-full" />
                      </motion.div>
                    );
                  })}
                </div>
                <span
                  className={cn(
                    "absolute top-3 right-3 flex size-6 items-center justify-center rounded-full border transition-all duration-200",
                    selected
                      ? tone === "cobalt"
                        ? "scale-100 border-cobalt bg-cobalt text-on-cobalt"
                        : "scale-100 border-ember bg-ember text-on-ember"
                      : "scale-90 border-line-strong bg-surface/80",
                  )}
                >
                  {selected && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-center gap-2.5">
                  <span className={cn("flex size-8 items-center justify-center rounded-lg", tone === "cobalt" ? "bg-cobalt-soft text-cobalt-fg" : "bg-ember-soft text-ember-fg")}>
                    <p.icon className="size-4" />
                  </span>
                  <h2 className="text-lg font-semibold tracking-tight">{p.title}</h2>
                </div>
                <p className="mt-2 text-sm text-fg-muted">{p.body}</p>
                <ul className="mt-4 flex flex-col gap-1.5">
                  {p.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2 text-[13px]">
                      <Check className={cn("size-3.5", tone === "cobalt" ? "text-cobalt" : "text-ember")} />
                      {pt}
                    </li>
                  ))}
                </ul>
                <p className="mt-auto pt-5 text-xs text-fg-subtle">{p.time}</p>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
