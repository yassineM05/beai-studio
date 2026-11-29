"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { PortraitSpec } from "@/types/domain";

/** Mix a hex colour toward white (amt > 0) or black (amt < 0). */
function shade(hex: string, amt: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  const mix = (c: number) => Math.round((t - c) * p + c);
  return `#${((1 << 24) | (mix(r) << 16) | (mix(g) << 8) | mix(b)).toString(16).slice(1)}`;
}

const HAIR_BACK: Partial<Record<PortraitSpec["hairStyle"], string>> = {
  long: "M64 118 C 60 84 80 68 100 68 C 122 68 142 84 136 118 C 138 146 142 170 146 198 C 132 204 120 200 114 192 L 86 192 C 80 200 68 204 54 198 C 58 170 62 146 64 118 Z",
  bob: "M63 118 C 59 86 80 70 100 70 C 120 70 141 86 137 118 C 139 136 139 150 135 161 C 127 166 118 163 114 157 L 86 157 C 82 163 73 166 65 161 C 61 150 61 136 63 118 Z",
  waves:
    "M64 118 C 60 84 80 68 100 68 C 122 68 142 84 136 118 C 138 136 140 150 143 168 C 137 174 131 170 127 174 C 121 178 116 172 114 168 L 86 168 C 84 172 79 178 73 174 C 69 170 63 174 57 168 C 60 150 62 136 64 118 Z",
};

const HAIR_FRONT: Record<PortraitSpec["hairStyle"], string> = {
  short: "M67 115 C 63 88 81 72 102 73 C 123 74 139 90 133 115 C 130 103 123 96 111 93 C 99 91 91 96 81 98 C 74 100 70 106 67 115 Z",
  buzz: "M69 108 C 69 88 84 77 100 77 C 117 77 131 88 131 108 C 125 96 114 89 100 89 C 86 89 75 96 69 108 Z",
  long: "M67 120 C 63 90 80 73 101 73 C 123 73 138 90 133 120 C 129 104 121 95 106 93 C 97 103 83 110 67 120 Z",
  bob: "M67 114 C 65 90 82 74 100 74 C 118 74 135 90 133 114 C 127 102 116 96 100 96 C 84 96 73 102 67 114 Z",
  bun: "M68 112 C 66 90 82 76 100 76 C 118 76 134 90 132 112 C 126 99 115 92 100 92 C 85 92 74 99 68 112 Z",
  curly: "M66 116 C 62 88 80 72 100 72 C 120 72 138 88 134 116 C 128 101 116 94 100 94 C 84 94 72 101 66 116 Z",
  waves: "M67 119 C 63 90 80 73 101 73 C 123 73 138 90 133 119 C 127 103 118 95 103 93 C 94 103 82 110 67 119 Z",
};

const CURLS = Array.from({ length: 11 }, (_, i) => {
  const a = Math.PI + (i / 10) * Math.PI;
  return {
    cx: Math.round((100 + Math.cos(a) * 33) * 100) / 100,
    cy: Math.round((110 + Math.sin(a) * 36) * 100) / 100,
    r: i % 2 ? 11 : 12.5,
  };
});

const VIEWBOX = {
  bust: "0 0 200 240",
  portrait: "14 48 172 192",
  head: "52 66 96 104",
} as const;

export interface PortraitProps {
  spec: PortraitSpec;
  className?: string;
  speaking?: boolean;
  processing?: boolean;
  style?: "photoreal" | "illustrated";
  imageUrl?: string;
  alt?: string;
  /** `portrait` (default) for cards, `bust` for wide stages, `head` for round avatars. */
  framing?: keyof typeof VIEWBOX;
  /** Skip the backdrop — for compositing over custom backgrounds. */
  bare?: boolean;
  expression?: "neutral" | "happy" | "serious" | "surprised" | "warm";
}

/**
 * Placeholder digital-human renderer. Pure SVG, no network requests.
 * Pass `imageUrl` to show a real avatar render instead.
 */
export const Portrait = React.memo(function Portrait({
  spec,
  className,
  speaking,
  processing,
  style = "photoreal",
  imageUrl,
  alt = "Avatar",
  framing = "portrait",
  bare,
  expression = "neutral",
}: PortraitProps) {
  const rawId = React.useId();
  const id = rawId.replace(/[^a-zA-Z0-9]/g, "");
  const flat = style === "illustrated";

  if (imageUrl) {
    return (
      <div className={cn("relative overflow-hidden", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt={alt} className="size-full object-cover" loading="lazy" />
      </div>
    );
  }

  const skinLight = shade(spec.skin, 0.16);
  const skinDark = shade(spec.skin, -0.18);
  const feature = shade(spec.skin, -0.55);
  const hairLight = shade(spec.hair, 0.14);
  const outfitLight = shade(spec.outfit, 0.12);
  const outfitDark = shade(spec.outfit, -0.22);

  const mouth =
    expression === "happy" || expression === "warm"
      ? "M92 142.5 C 96 147.5 104 147.5 108 142.5"
      : expression === "serious"
        ? "M93.5 144 C 97 144.6 103 144.6 106.5 144"
        : expression === "surprised"
          ? ""
          : "M93 143 C 97 145.4 103 145.4 107 143";
  const browLift = expression === "surprised" ? -2.5 : expression === "serious" ? 1 : 0;

  const backdrop = bare
    ? undefined
    : {
        background: `radial-gradient(110% 80% at 26% 10%, rgb(255 255 255 / ${flat ? 0.22 : 0.42}), transparent 62%), linear-gradient(168deg, ${spec.backdrop[0]}, ${spec.backdrop[1]})`,
        boxShadow: flat ? undefined : "inset 0 0 90px rgb(0 0 0 / 0.16)",
      };

  return (
    <div className={cn("relative overflow-hidden", className)} role="img" aria-label={alt} style={backdrop}>
      {flat && !bare && (
        <div
          className="absolute top-[12%] left-1/2 aspect-square w-[72%] -translate-x-1/2 rounded-full opacity-25"
          style={{ background: spec.accent ?? spec.backdrop[1] }}
        />
      )}
      <svg
        viewBox={VIEWBOX[framing]}
        preserveAspectRatio={framing === "head" ? "xMidYMid slice" : "xMidYMax meet"}
        className="absolute inset-0 size-full"
      >
        <defs>
          <linearGradient id={`skin${id}`} x1="0.2" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor={flat ? spec.skin : skinLight} />
            <stop offset="0.55" stopColor={spec.skin} />
            <stop offset="1" stopColor={flat ? spec.skin : skinDark} />
          </linearGradient>
          <linearGradient id={`neck${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={shade(spec.skin, -0.3)} />
            <stop offset="0.45" stopColor={skinDark} />
            <stop offset="1" stopColor={spec.skin} />
          </linearGradient>
          <linearGradient id={`hair${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={flat ? spec.hair : hairLight} />
            <stop offset="1" stopColor={spec.hair} />
          </linearGradient>
          <linearGradient id={`outfit${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={flat ? spec.outfit : outfitLight} />
            <stop offset="0.6" stopColor={spec.outfit} />
            <stop offset="1" stopColor={flat ? spec.outfit : outfitDark} />
          </linearGradient>
          <linearGradient id={`rim${id}`} x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0.34" />
            <stop offset="0.22" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g className={cn(speaking && "animate-breathe")} style={{ transformOrigin: "100px 240px", transformBox: "view-box" }}>
          <ellipse cx="100" cy="238" rx="96" ry="16" fill="#000" opacity={flat ? 0.05 : 0.1} />

          {HAIR_BACK[spec.hairStyle] && <path d={HAIR_BACK[spec.hairStyle]} fill={shade(spec.hair, -0.12)} />}

          {/* torso */}
          <path
            d="M16 240 C 18 206 42 186 78 179 C 86 185 93 188 100 188 C 107 188 114 185 122 179 C 158 186 182 206 184 240 Z"
            fill={`url(#outfit${id})`}
          />
          <path d="M87 144 L 87 184 C 91 189 96 191 100 191 C 104 191 109 189 113 184 L 113 144 Z" fill={`url(#neck${id})`} />
          <path d="M81 181 L 100 205 L 119 181 C 113 186 107 189 100 189 C 93 189 87 186 81 181 Z" fill={flat ? spec.skin : skinDark} opacity="0.9" />
          <path d="M78 179 C 84 186 92 191 100 191 C 108 191 116 186 122 179" stroke={shade(spec.outfit, -0.35)} strokeOpacity="0.4" strokeWidth="1.2" fill="none" />

          {/* ears */}
          <ellipse cx="67.5" cy="121" rx="4.6" ry="8.2" fill={skinDark} />
          <ellipse cx="132.5" cy="121" rx="4.6" ry="8.2" fill={spec.skin} />

          {/* head */}
          <path
            d="M100 80 C 121 80 132 97 132 117 C 132 137 124 150 113 157 C 108 160 104 161 100 161 C 96 161 92 160 87 157 C 76 150 68 137 68 117 C 68 97 79 80 100 80 Z"
            fill={`url(#skin${id})`}
          />
          {!flat && (
            <path
              d="M100 80 C 121 80 132 97 132 117 C 132 137 124 150 113 157 C 108 160 104 161 100 161 C 96 161 92 160 87 157 C 76 150 68 137 68 117 C 68 97 79 80 100 80 Z"
              fill={`url(#rim${id})`}
            />
          )}

          {/* face */}
          <g opacity={flat ? 0.95 : 0.88}>
            <g transform={`translate(0 ${browLift})`} stroke={shade(spec.hair, 0.05)} strokeWidth="2.3" strokeLinecap="round" fill="none" opacity="0.85">
              <path d="M83.5 109.5 C 86.5 107.4 90.5 107.2 94 108.6" />
              <path d="M106 108.6 C 109.5 107.2 113.5 107.4 116.5 109.5" />
            </g>
            <g className="portrait-blink" style={{ transformBox: "fill-box", transformOrigin: "center" }}>
              <ellipse cx="89" cy="119" rx={expression === "surprised" ? 2.8 : 2.5} ry={expression === "surprised" ? 2.8 : 2.1} fill={feature} />
              <ellipse cx="111" cy="119" rx={expression === "surprised" ? 2.8 : 2.5} ry={expression === "surprised" ? 2.8 : 2.1} fill={feature} />
              <circle cx="89.9" cy="118.3" r="0.7" fill="#fff" opacity="0.7" />
              <circle cx="111.9" cy="118.3" r="0.7" fill="#fff" opacity="0.7" />
            </g>
            <path d="M101 121 C 100.4 127 98.2 130.6 99.4 132.4 C 100.4 133.4 102.6 133.4 104 132.6" stroke={skinDark} strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.9" />
            <ellipse cx="84" cy="133" rx="6" ry="3.6" fill="#E0796B" opacity={flat ? 0.18 : 0.1} />
            <ellipse cx="116" cy="133" rx="6" ry="3.6" fill="#E0796B" opacity={flat ? 0.18 : 0.1} />
            {speaking ? (
              <ellipse
                cx="100"
                cy="143.6"
                rx="5"
                ry="2.6"
                fill={shade(spec.skin, -0.5)}
                className="portrait-talk"
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
              />
            ) : expression === "surprised" ? (
              <ellipse cx="100" cy="144" rx="3.2" ry="3.6" fill={shade(spec.skin, -0.5)} />
            ) : (
              <path d={mouth} stroke={shade(spec.skin, -0.42)} strokeWidth="1.9" strokeLinecap="round" fill="none" />
            )}
          </g>

          {/* hair */}
          {spec.hairStyle === "bun" && <circle cx="100" cy="68" r="14" fill={`url(#hair${id})`} />}
          {spec.hairStyle === "curly" && CURLS.map((c, i) => <circle key={i} cx={c.cx} cy={c.cy} r={c.r} fill={`url(#hair${id})`} />)}
          <path d={HAIR_FRONT[spec.hairStyle]} fill={`url(#hair${id})`} />
        </g>
      </svg>

      {processing && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden bg-white/10 backdrop-saturate-50">
          <div
            className="absolute inset-x-0 h-1/2 bg-gradient-to-b from-transparent via-white/35 to-transparent"
            style={{ animation: "scan 2.2s var(--ease-in-out) infinite" }}
          />
        </div>
      )}
    </div>
  );
});
