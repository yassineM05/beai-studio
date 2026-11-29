"use client";

import * as React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Single-series trend line for stat tiles. 2px line, soft area, hover readout
 * snapped to the nearest point (the headline number carries the value itself).
 */
export function Sparkline({
  data,
  className,
  color = "var(--series-1)",
  format = (n: number) => String(n),
  label,
}: {
  data: number[];
  className?: string;
  color?: string;
  format?: (n: number) => string;
  label: string;
}) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hover, setHover] = React.useState<number | null>(null);
  const w = 120;
  const h = 36;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const x = (i: number) => (i / Math.max(1, data.length - 1)) * w;
  const y = (v: number) => h - 3 - ((v - min) / (max - min || 1)) * (h - 6);
  const line = data
    .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`)
    .join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;

  return (
    <div className={cn("relative", className)}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
        role="img"
        aria-label={`${label} trend`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={`sg${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.18" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <motion.path
          d={area}
          fill={`url(#sg${id})`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.3 }}
        />
        <motion.path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        />
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1="0"
            y2={h}
            stroke="var(--fg-subtle)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            strokeDasharray="2 2"
          />
        )}
      </svg>
      {hover !== null && (
        <span
          className="bg-inverse text-inverse-fg pointer-events-none absolute -top-7 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] whitespace-nowrap shadow-md"
          style={{
            left: `${(hover / Math.max(1, data.length - 1)) * 100}%`,
            transform: "translateX(-50%)",
          }}
        >
          {format(data[hover])}
        </span>
      )}
    </div>
  );
}
