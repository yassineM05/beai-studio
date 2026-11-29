"use client";

import * as React from "react";
import { cn, seeded } from "@/lib/utils";

/**
 * Static or animated bar waveform. Deterministic per `seed` so it renders
 * identically on server and client.
 */
export function Waveform({
  seed = 7,
  bars = 40,
  progress = 0,
  playing,
  className,
  barClassName,
  activeClassName = "bg-cobalt",
  levels,
}: {
  seed?: number;
  bars?: number;
  progress?: number; // 0–1, bars before this point use the active colour
  playing?: boolean;
  className?: string;
  barClassName?: string;
  activeClassName?: string;
  /** Live input levels (0–1) — overrides the seeded shape, used while recording. */
  levels?: number[];
}) {
  const heights = React.useMemo(() => {
    const rand = seeded(seed * 97 + bars);
    return Array.from({ length: bars }, (_, i) => {
      const env = Math.sin((i / bars) * Math.PI) * 0.55 + 0.35;
      return Math.max(0.12, Math.min(1, env * (0.45 + rand() * 0.75)));
    });
  }, [seed, bars]);

  const values = levels ?? heights;

  return (
    <div className={cn("flex h-8 items-center gap-[2px]", className)} aria-hidden>
      {values.map((h, i) => {
        const active = i / values.length < progress;
        return (
          <span
            key={i}
            className={cn(
              "w-[3px] flex-1 rounded-full transition-[background-color,height] duration-150",
              active ? activeClassName : "bg-fg/15",
              barClassName,
            )}
            style={{
              height: `${Math.max(8, h * 100).toFixed(1)}%`,
              animation: playing && !levels ? `wave ${(0.7 + (i % 5) * 0.12).toFixed(2)}s ${((i % 7) * 0.06).toFixed(2)}s var(--ease-in-out) infinite` : undefined,
              transformOrigin: "center",
            }}
          />
        );
      })}
    </div>
  );
}
