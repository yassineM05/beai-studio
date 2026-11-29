"use client";

import * as React from "react";
import { Portrait } from "@/components/media/portrait";
import { cn } from "@/lib/utils";
import type { Avatar, Scene, TextOverlay, VideoProjectDoc } from "@/types/domain";

export const ASPECT_CLASS: Record<VideoProjectDoc["aspect"], string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "1:1": "aspect-square",
};

/** CSS background for a scene. Image backgrounds fall back to a neutral tone if the asset is gone. */
export function sceneBackground(s: Scene): React.CSSProperties {
  if (s.background.type === "image") return { backgroundColor: "#2a2c31", backgroundImage: `url("${s.background.value}")`, backgroundSize: "cover", backgroundPosition: "center" };
  if (s.background.type === "gradient") return { backgroundImage: s.background.value };
  return { backgroundColor: s.background.value };
}

function avatarBox(s: Scene): React.CSSProperties {
  // Sizes use container units so thumbnails and the full canvas render identically.
  const base = { aspectRatio: "200 / 240", position: "absolute" as const };
  switch (s.placement) {
    case "left":
      return { ...base, height: "min(90cqh, 100cqw)", bottom: 0, left: "6cqw" };
    case "right":
      return { ...base, height: "min(90cqh, 100cqw)", bottom: 0, right: "6cqw" };
    case "corner":
      return { ...base, height: "min(40cqh, 46cqw)", bottom: "4cqh", right: "4cqw", borderRadius: "3cqh", overflow: "hidden", boxShadow: "0 8px 24px rgb(0 0 0 / .25)" };
    case "custom":
      return {
        ...base,
        height: `min(${Math.round(90 * s.avatarScale)}cqh, ${Math.round(100 * s.avatarScale)}cqw)`,
        left: `${Math.round(s.avatarX * 1000) / 10}%`,
        top: `${Math.round(s.avatarY * 1000) / 10}%`,
        transform: "translate(-50%, -50%)",
      };
    default:
      return { ...base, height: "min(90cqh, 100cqw)", bottom: 0, left: "50%", transform: "translateX(-50%)" };
  }
}

const overlayStyle: Record<TextOverlay["style"], string> = {
  title: "font-semibold tracking-tight text-white [text-shadow:0_2px_12px_rgb(0_0_0/.45)] text-[6.5cqw] leading-[1.05]",
  caption: "rounded-[1cqw] bg-black/65 px-[1.6cqw] py-[0.8cqw] text-white text-[2.6cqw]",
  "lower-third": "border-l-[0.6cqw] border-[#3459E6] bg-white/92 px-[2cqw] py-[1cqw] text-[#111215] font-medium text-[2.8cqw] shadow-lg",
};

export function SceneCanvas({
  scene,
  avatar,
  aspect,
  subtitles,
  className,
  selectedOverlay,
  onSelectOverlay,
  onMoveOverlay,
  speaking,
}: {
  scene: Scene;
  avatar?: Avatar;
  aspect: VideoProjectDoc["aspect"];
  subtitles?: boolean;
  className?: string;
  selectedOverlay?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  /** When provided, overlays become draggable. Positions are 0–1 of the canvas. */
  onMoveOverlay?: (id: string, x: number, y: number) => void;
  speaking?: boolean;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
  const firstLine = scene.script.replace(/\[pause[^\]]*\]/g, "").match(/[^.!?]+[.!?]*/)?.[0]?.trim();

  return (
    <div
      ref={ref}
      className={cn("relative w-full overflow-hidden select-none [container-type:size]", ASPECT_CLASS[aspect], className)}
      style={sceneBackground(scene)}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onSelectOverlay?.(null);
      }}
    >
      {avatar && (
        <div style={avatarBox(scene)} className="pointer-events-none">
          <Portrait spec={avatar.portrait} style={avatar.style} framing="bust" bare={scene.placement !== "corner"} speaking={speaking} className="size-full" />
        </div>
      )}
      {scene.overlays.map((o) => {
        const pos = drag?.id === o.id ? { x: drag.x, y: drag.y } : { x: o.x, y: o.y };
        const interactive = !!onMoveOverlay;
        return (
          <div
            key={o.id}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={interactive ? `Text overlay: ${o.text}. Drag to move, arrow keys to nudge.` : undefined}
            onKeyDown={(e) => {
              if (!onMoveOverlay) return;
              const step = e.shiftKey ? 0.05 : 0.01;
              const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
              const d = map[e.key];
              if (!d) return;
              e.preventDefault();
              onMoveOverlay(o.id, clamp01(o.x + d[0]), clamp01(o.y + d[1]));
            }}
            onFocus={() => onSelectOverlay?.(o.id)}
            onPointerDown={(e) => {
              if (!onMoveOverlay || !ref.current) return;
              e.stopPropagation();
              onSelectOverlay?.(o.id);
              const r = ref.current.getBoundingClientRect();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              setDrag({ id: o.id, x: o.x, y: o.y, dx: (e.clientX - r.left) / r.width - o.x, dy: (e.clientY - r.top) / r.height - o.y });
            }}
            onPointerMove={(e) => {
              if (!drag || drag.id !== o.id || !ref.current) return;
              const r = ref.current.getBoundingClientRect();
              setDrag({ ...drag, x: clamp01((e.clientX - r.left) / r.width - drag.dx), y: clamp01((e.clientY - r.top) / r.height - drag.dy) });
            }}
            onPointerUp={() => {
              if (drag && drag.id === o.id) onMoveOverlay?.(o.id, drag.x, drag.y);
              setDrag(null);
            }}
            className={cn(
              "absolute max-w-[80%] whitespace-pre-wrap outline-none",
              overlayStyle[o.style],
              interactive && "cursor-grab touch-none active:cursor-grabbing",
              interactive && selectedOverlay === o.id && "outline-2 outline-offset-2 outline-[#3459E6]",
              interactive && "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3459E6]",
            )}
            style={{ left: `${Math.round(pos.x * 1000) / 10}%`, top: `${Math.round(pos.y * 1000) / 10}%` }}
          >
            {o.text || " "}
          </div>
        );
      })}
      {subtitles && firstLine && (
        <p className="pointer-events-none absolute inset-x-[8%] bottom-[5cqh] mx-auto w-fit max-w-[84%] rounded-[0.8cqw] bg-black/70 px-[1.4cqw] py-[0.6cqw] text-center text-[2.4cqw] text-white">
          {firstLine}
        </p>
      )}
    </div>
  );
}

function clamp01(n: number) {
  return Math.max(0, Math.min(0.95, n));
}
