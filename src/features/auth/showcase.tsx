"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Globe2, ShieldCheck, Sparkles } from "lucide-react";
import { Portrait } from "@/components/media/portrait";
import { Waveform } from "@/components/media/waveform";
import { AVATARS } from "@/mocks/catalog";
import { ease } from "@/lib/motion";

const SLIDES = [
  { avatar: "av_amara", icon: Sparkles, title: "Presenters that never need a reshoot", body: "Edit one line of script and regenerate — the rest of your video stays exactly as it was." },
  { avatar: "av_twin_alex", icon: ShieldCheck, title: "Your twin, with your consent", body: "Digital twins are created only after a recorded consent and a liveness check." },
  { avatar: "av_haruto", icon: Globe2, title: "Speak to every market", body: "Dub and subtitle into 120+ languages while keeping the same voice and presence." },
];

export function AuthShowcase() {
  const [i, setI] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % SLIDES.length), 5200);
    return () => clearInterval(t);
  }, []);
  const s = SLIDES[i];
  const avatar = AVATARS.find((a) => a.id === s.avatar)!;

  return (
    <aside className="dark relative hidden overflow-hidden bg-canvas p-3 text-fg lg:block" aria-hidden>
      <div className="relative h-full overflow-hidden rounded-2xl border border-line">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={s.avatar}
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: ease.out }}
            className="absolute inset-0"
          >
            <Portrait spec={avatar.portrait} speaking framing="bust" className="absolute inset-0" />
          </motion.div>
        </AnimatePresence>
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

        <div className="absolute top-5 right-5 left-5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
            <span className="size-1.5 animate-pulse-dot rounded-full bg-[#3CC98F] text-[#3CC98F]" />
            {avatar.name} · speaking
          </span>
          <Waveform seed={i + 4} bars={22} playing className="h-5 w-24" barClassName="bg-white/50" />
        </div>

        <div className="absolute right-8 bottom-8 left-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.5, ease: ease.out }}
            >
              <s.icon className="size-5 text-white/70" />
              <p className="mt-3 max-w-md text-2xl leading-snug font-semibold tracking-tight text-white">{s.title}</p>
              <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/65">{s.body}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-7 flex gap-1.5">
            {SLIDES.map((_, j) => (
              <span key={j} className="relative h-0.5 w-10 overflow-hidden rounded-full bg-white/20">
                {j === i && (
                  <motion.span
                    className="absolute inset-0 origin-left bg-white"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 5.2, ease: "linear" }}
                  />
                )}
                {j < i && <span className="absolute inset-0 bg-white/70" />}
              </span>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
