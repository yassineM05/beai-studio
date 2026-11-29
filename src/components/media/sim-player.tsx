"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Captions, Maximize2, Minimize2, Pause, Play, RotateCcw } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Tooltip } from "@/components/ui/overlay";
import { Portrait } from "@/components/media/portrait";
import { estimateSpeechSeconds, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Avatar, Expression } from "@/types/domain";

interface Cue {
  start: number;
  end: number;
  text: string;
}

function buildCues(script: string, total: number): Cue[] {
  const clean = script.replace(/\[pause[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  const parts = (clean.match(/[^.!?]+[.!?]*/g) ?? [clean]).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return [];
  const weights = parts.map((p) => Math.max(1, p.split(" ").length));
  const sum = weights.reduce((a, b) => a + b, 0);
  let t = 0;
  return parts.map((text, i) => {
    const d = (weights[i] / sum) * total;
    const cue = { start: t, end: t + d, text };
    t += d;
    return cue;
  });
}

/**
 * Frontend preview player. It animates the placeholder portrait against the
 * script timeline — it is *not* a rendered video, and says so on screen.
 * When the rendering service returns a real MP4, swap this for <video>.
 */
export function SimPlayer({
  avatar,
  script,
  expression = "neutral",
  title,
  background,
  aspect = "16:9",
  className,
  defaultSubtitles = true,
  subtitleLabel = "English",
  onEnded,
}: {
  avatar?: Avatar;
  script: string;
  expression?: Expression;
  title?: string;
  background?: string;
  aspect?: "16:9" | "9:16" | "1:1";
  className?: string;
  defaultSubtitles?: boolean;
  subtitleLabel?: string;
  onEnded?: () => void;
}) {
  const total = Math.max(4, estimateSpeechSeconds(script.replace(/\[pause[^\]]*\]/g, "")) + (script.match(/\[pause/g)?.length ?? 0));
  const cues = React.useMemo(() => buildCues(script, total), [script, total]);
  const [t, setT] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [subs, setSubs] = React.useState(defaultSubtitles);
  const [full, setFull] = React.useState(false);
  const [hover, setHover] = React.useState(false);
  const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
  const last = React.useRef(0);
  const raf = React.useRef(0);

  React.useEffect(() => {
    if (!playing) return;
    last.current = performance.now();
    const loop = (now: number) => {
      const dt = ((now - last.current) / 1000) * speed;
      last.current = now;
      setT((prev) => {
        const next = prev + dt;
        if (next >= total) {
          setPlaying(false);
          onEnded?.();
          return total;
        }
        return next;
      });
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, speed, total, onEnded]);

  React.useEffect(() => {
    const onFs = () => setFull(!!root && document.fullscreenElement === root);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [root]);

  // Restart when the script changes (e.g. after a refine).
  const [lastScript, setLastScript] = React.useState(script);
  if (lastScript !== script) {
    setLastScript(script);
    setT(0);
    setPlaying(false);
  }

  const toggle = () => {
    if (t >= total) setT(0);
    setPlaying((p) => !p);
  };
  const seek = (v: number) => setT(Math.max(0, Math.min(total, v)));
  const cue = cues.find((c) => t >= c.start && t < c.end);
  const ended = t >= total;
  const pauseActive = playing && /\[pause/.test(script) && !cue;

  return (
    <div
      ref={setRoot}
      tabIndex={0}
      aria-label={`${title ?? "Video"} preview player`}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "k") {
          e.preventDefault();
          toggle();
        }
        if (e.key === "ArrowRight") seek(t + 5);
        if (e.key === "ArrowLeft") seek(t - 5);
        if (e.key === "c") setSubs((s) => !s);
      }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      className={cn(
        "group/player relative overflow-hidden rounded-xl bg-[#0d0e10] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        aspect === "16:9" ? "aspect-video" : aspect === "9:16" ? "aspect-[9/16]" : "aspect-square",
        full && "rounded-none",
        className,
      )}
    >
      <div className="absolute inset-0" style={background ? { background } : undefined}>
        {avatar && (
          <Portrait
            spec={avatar.portrait}
            style={avatar.style}
            framing="bust"
            expression={expression}
            speaking={playing && !pauseActive}
            bare={!!background}
            className="size-full"
          />
        )}
      </div>

      <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={toggle} className="absolute inset-0 z-10 cursor-pointer" />

      <span className="pointer-events-none absolute top-3 left-3 z-20 rounded-md bg-black/50 px-2 py-1 text-[10.5px] font-medium tracking-wide text-white/90 backdrop-blur">
        DEMO PREVIEW · NOT A RENDERED VIDEO
      </span>

      <AnimatePresence>
        {subs && cue && (
          <motion.p
            key={cue.start}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none absolute inset-x-6 bottom-16 z-20 mx-auto w-fit max-w-[90%] rounded-md bg-black/70 px-3 py-1.5 text-center text-[13px] leading-snug text-white md:text-[15px]"
          >
            {cue.text}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!playing && (
          <motion.span
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            className="pointer-events-none absolute inset-0 z-20 m-auto flex size-14 items-center justify-center rounded-full bg-white/90 text-[#111215] shadow-xl"
          >
            {ended ? <RotateCcw className="size-5" /> : <Play className="ml-1 size-5 fill-current" />}
          </motion.span>
        )}
      </AnimatePresence>

      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pt-8 pb-2.5 text-white transition-opacity duration-200",
          playing && !hover ? "opacity-0 group-focus-within/player:opacity-100" : "opacity-100",
        )}
      >
        <input
          type="range"
          min={0}
          max={total}
          step={0.05}
          value={t}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          className="player-range block w-full"
          style={{ "--p": `${(t / total) * 100}%` } as React.CSSProperties}
        />
        <div className="mt-1.5 flex items-center gap-1">
          <PlayerButton label={playing ? "Pause (k)" : "Play (k)"} onClick={toggle}>
            {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
          </PlayerButton>
          <span className="ml-1 font-mono text-[11.5px] text-white/85 tabular">
            {formatDuration(Math.floor(t))} / {formatDuration(Math.round(total))}
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            <PlayerButton label={subs ? `Subtitles on · ${subtitleLabel} (c)` : "Subtitles off (c)"} onClick={() => setSubs((s) => !s)} active={subs}>
              <Captions className="size-4" />
            </PlayerButton>
            <Menu>
              <MenuTrigger asChild>
                <button type="button" aria-label="Playback speed" className="h-8 rounded-md px-2 font-mono text-[11.5px] text-white/90 hover:bg-white/15">
                  {speed}×
                </button>
              </MenuTrigger>
              <MenuContent align="end" container={full ? root : undefined}>
                <MenuLabel>Speed</MenuLabel>
                {[0.75, 1, 1.25, 1.5, 2].map((s) => (
                  <MenuItem key={s} onSelect={() => setSpeed(s)}>
                    {s}× {s === speed && "✓"}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
            <PlayerButton
              label={full ? "Exit full screen" : "Full screen"}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void root?.requestFullscreen?.().catch(() => {});
              }}
            >
              {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </PlayerButton>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className={cn("flex size-8 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15", active && "text-white")}
      >
        {children}
      </button>
    </Tooltip>
  );
}
