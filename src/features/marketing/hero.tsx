"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BadgeCheck, FileText, Languages, PlayCircle, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/components/media/portrait";
import { Waveform } from "@/components/media/waveform";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { PortraitSpec } from "@/types/domain";

const HERO_SPEC: PortraitSpec = {
  skin: "#DDB08E",
  hair: "#2A1D17",
  hairStyle: "bob",
  outfit: "#1E2638",
  backdrop: ["#3A3F4C", "#15171C"],
};

const CAPTIONS = [
  { code: "EN", label: "English", text: "Your order shipped this morning — it should arrive by Thursday.", dir: "ltr" },
  { code: "ES", label: "Español", text: "Tu pedido salió esta mañana y debería llegar el jueves.", dir: "ltr" },
  { code: "FR", label: "Français", text: "Votre commande est partie ce matin : elle arrivera jeudi.", dir: "ltr" },
  { code: "JA", label: "日本語", text: "ご注文は今朝発送されました。木曜日に到着予定です。", dir: "ltr" },
  { code: "AR", label: "العربية", text: "تم شحن طلبك هذا الصباح، ومن المتوقع أن يصل يوم الخميس.", dir: "rtl" },
  { code: "HI", label: "हिन्दी", text: "आपका ऑर्डर आज सुबह भेज दिया गया — गुरुवार तक पहुँच जाएगा।", dir: "ltr" },
] as const;

function useTypewriter(text: string, speed = 28) {
  const reduce = useReducedMotion();
  const [typed, setTyped] = React.useState({ text, n: 0 });
  // Restart from zero whenever the caption changes (derived-state reset, no effect needed).
  if (typed.text !== text) setTyped({ text, n: 0 });
  React.useEffect(() => {
    if (reduce) return;
    const total = Array.from(text).length;
    const t = setInterval(() => {
      setTyped((s) => {
        if (s.n >= total) {
          clearInterval(t);
          return s;
        }
        return { text, n: s.n + 1 };
      });
    }, speed);
    return () => clearInterval(t);
  }, [text, speed, reduce]);
  return reduce ? text : Array.from(text).slice(0, typed.n).join("");
}

function HeroStage() {
  const [idx, setIdx] = React.useState(0);
  const [auto, setAuto] = React.useState(true);
  const cap = CAPTIONS[idx];
  const typed = useTypewriter(cap.text);

  React.useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % CAPTIONS.length), 4200);
    return () => clearInterval(t);
  }, [auto]);

  return (
    <div className="relative">
      {/* Floating proof cards */}
      <motion.div
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 1, duration: 0.7, ease: ease.out }}
        className="absolute top-[18%] -left-6 z-20 hidden xl:block"
      >
        <div className="animate-float rounded-xl border border-line bg-surface/90 p-3 pr-4 shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-success-soft text-success">
              <ShieldCheck className="size-4" />
            </span>
            <div>
              <p className="text-[13px] font-medium">Consent verified</p>
              <p className="text-[11px] text-fg-subtle">Liveness check passed</p>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 1.25, duration: 0.7, ease: ease.out }}
        className="absolute -right-8 bottom-[26%] z-20 hidden xl:block"
      >
        <div className="animate-float rounded-xl border border-line bg-surface/90 p-3 pr-4 shadow-lg backdrop-blur-md [animation-delay:-3s]">
          <p className="mb-1.5 text-[10.5px] font-medium tracking-wider text-fg-subtle uppercase">Grounded answer</p>
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-cobalt-soft text-cobalt-fg">
              <FileText className="size-4" />
            </span>
            <div>
              <p className="text-[13px] font-medium">shipping-faq.pdf</p>
              <p className="text-[11px] text-fg-subtle">p.1 · confidence high</p>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0.35, duration: 0.9, ease: ease.out }}
        className="relative overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl"
      >
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl sm:aspect-[16/9]">
          <Portrait spec={HERO_SPEC} speaking framing="bust" className="absolute inset-0" alt="Nova, a digital human support agent" />

          {/* top chrome */}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 to-transparent p-3 sm:p-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-white/12 px-2 text-[11px] font-medium text-white backdrop-blur-md">
                <span className="size-1.5 animate-pulse-dot rounded-full bg-[#3CC98F] text-[#3CC98F]" />
                Live
              </span>
              <span className="text-[13px] font-medium text-white/90">Nova · Support agent</span>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full bg-white/12 px-2 py-1 font-mono text-[11px] text-white/85 backdrop-blur-md sm:inline-flex">
              <span className="flex items-end gap-[2px]">
                {[3, 5, 7, 9].map((h) => (
                  <span key={h} className="w-[2px] rounded-full bg-white/80" style={{ height: h }} />
                ))}
              </span>
              412 ms
            </span>
          </div>

          {/* caption */}
          <div className="absolute inset-x-3 bottom-3 flex flex-col items-center gap-2.5 sm:inset-x-10 sm:bottom-5">
            <div className="min-h-[52px] max-w-xl rounded-xl bg-black/55 px-4 py-2.5 text-center backdrop-blur-md">
              <p dir={cap.dir} className="text-[13.5px] leading-snug text-white sm:text-[15px]">
                {typed}
                <span className="ml-0.5 inline-block h-[1em] w-px translate-y-[2px] animate-pulse bg-white/70" />
              </p>
            </div>
            <Waveform seed={idx + 3} bars={36} playing className="h-5 w-40 opacity-80" barClassName="bg-white/50" />
          </div>
        </div>
      </motion.div>

      {/* language switcher */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9, duration: 0.5 }}
        className="mt-4 flex flex-wrap items-center justify-center gap-1.5"
        role="tablist"
        aria-label="Caption language"
      >
        <Languages className="mr-1 size-4 text-fg-subtle" aria-hidden />
        {CAPTIONS.map((c, i) => (
          <button
            key={c.code}
            role="tab"
            aria-selected={i === idx}
            onClick={() => {
              setIdx(i);
              setAuto(false);
            }}
            className={cn(
              "relative h-7 rounded-full px-3 text-xs font-medium transition-colors",
              i === idx ? "text-inverse-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {i === idx && (
              <motion.span
                layoutId="hero-lang"
                className="absolute inset-0 rounded-full bg-inverse"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{c.label}</span>
          </button>
        ))}
      </motion.div>
    </div>
  );
}

export function Hero() {
  const words = ["Digital", "humans,"];
  return (
    <section className="relative overflow-hidden">
      <div className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-[0.35]" aria-hidden />
      <div
        className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/0.07),transparent)]"
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-5 pt-14 pb-20 md:px-8 md:pt-24 md:pb-28">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <motion.a
            href="#product"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: ease.out }}
            className="group mb-7 inline-flex items-center gap-2 rounded-full border border-line bg-surface/60 py-1 pr-3 pl-1 text-[12.5px] text-fg-muted backdrop-blur transition-colors hover:border-line-strong hover:text-fg"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-cobalt-soft px-2 py-0.5 text-[11px] font-medium text-cobalt-fg">
              <Sparkles className="size-3" /> New
            </span>
            Real-time agents with grounded, cited answers
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </motion.a>

          <h1 className="text-[2.75rem] leading-[1.02] font-semibold tracking-[-0.04em] text-balance sm:text-display-md lg:text-display-lg">
            <span className="sr-only">Digital humans, built on consent.</span>
            <span aria-hidden className="block">
              {words.map((w, i) => (
                <motion.span
                  key={w}
                  initial={{ opacity: 0, y: 24, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{ delay: 0.08 + i * 0.08, duration: 0.7, ease: ease.out }}
                  className="mr-[0.22em] inline-block"
                >
                  {w}
                </motion.span>
              ))}
            </span>
            <motion.span
              aria-hidden
              initial={{ opacity: 0, y: 24, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.26, duration: 0.8, ease: ease.out }}
              className="block font-serif font-normal tracking-[-0.02em] text-fg-muted italic"
            >
              built on consent.
            </motion.span>
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.6, ease: ease.out }}
            className="mt-6 max-w-xl text-[17px] leading-relaxed text-fg-muted text-pretty"
          >
            Create AI presenters, real-time conversational agents and your own verified digital twin —
            then publish in 120+ languages from one studio.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.6, ease: ease.out }}
            className="mt-9 flex flex-col items-center gap-3 sm:flex-row"
          >
            <Button asChild size="xl">
              <Link href="/sign-up">
                Start creating — it&apos;s free
                <ArrowRight className="transition-transform duration-200 group-hover/button:translate-x-0.5" />
              </Link>
            </Button>
            <Button asChild size="xl" variant="secondary">
              <a href="#product">
                <PlayCircle />
                See it in action
              </a>
            </Button>
          </motion.div>

          <motion.ul
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7, duration: 0.6 }}
            className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-fg-subtle"
          >
            {["No credit card required", "120+ languages", "Consent verified by design"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <BadgeCheck className="size-3.5 text-fg-muted" />
                {t}
              </li>
            ))}
          </motion.ul>
        </div>

        <div className="mx-auto mt-16 max-w-4xl md:mt-20">
          <HeroStage />
        </div>
      </div>
    </section>
  );
}

export function IndustriesMarquee() {
  const items = ["Education", "Healthcare", "Retail", "Financial services", "Media & publishing", "HR & People", "Hospitality", "Public sector", "SaaS onboarding", "Customer support"];
  return (
    <section aria-label="Industries" className="border-y border-line py-7">
      <p className="mb-5 text-center text-xs font-medium tracking-[0.12em] text-fg-subtle uppercase">Built for teams in</p>
      <div className="mask-fade-x overflow-hidden">
        <div className="flex w-max animate-marquee gap-12 pr-12 hover:[animation-play-state:paused]">
          {[...items, ...items].map((t, i) => (
            <span key={i} className="font-serif text-[22px] whitespace-nowrap text-fg-muted italic" aria-hidden={i >= items.length}>
              {t}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

