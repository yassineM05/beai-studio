"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clapperboard, Languages, Mic2, Radio, UserRound } from "lucide-react";
import { Portrait } from "@/components/media/portrait";
import { Badge } from "@/components/ui/display";
import { useAvatarMap, useLanguages, useVoiceMap } from "@/hooks/queries";
import { cn } from "@/lib/utils";
import { useWizard } from "./store";

/** Live summary of the persona being built — sticky beside the form steps. */
export function PersonaPreview({
  className,
  speaking,
}: {
  className?: string;
  speaking?: boolean;
}) {
  const draft = useWizard((s) => s.draft);
  const capture = useWizard((s) => s.capture);
  const avatars = useAvatarMap();
  const voices = useVoiceMap();
  const { data: languages } = useLanguages();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const voice = draft.voiceId ? voices.get(draft.voiceId) : undefined;
  const lang = languages?.find((l) => l.code === draft.language);
  const isClone = draft.path === "clone";
  const localPreview =
    isClone && capture.previewUrl && capture.fileKind === "image" ? capture.previewUrl : undefined;

  return (
    <div
      className={cn(
        "border-line bg-surface edge-highlight overflow-hidden rounded-2xl border shadow-sm",
        className,
      )}
    >
      <div className="bg-surface-2 relative aspect-[4/5] overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          {localPreview ? (
            <motion.img
              key="local"
              src={localPreview}
              alt="Your uploaded source"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 size-full object-cover"
            />
          ) : avatar ? (
            <motion.div
              key={avatar.id}
              initial={{ opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
            >
              <Portrait
                spec={avatar.portrait}
                style={avatar.style}
                expression={draft.expression}
                speaking={speaking}
                processing={avatar.status === "processing"}
                className="size-full"
              />
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-fg-subtle absolute inset-0 flex flex-col items-center justify-center gap-2"
            >
              <div className="border-line-strong flex size-14 items-center justify-center rounded-full border border-dashed">
                <UserRound className="size-6" />
              </div>
              <p className="text-xs">
                {isClone ? "Your capture appears here" : "Choose an avatar"}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="absolute top-3 left-3 flex gap-1.5">
          <Badge tone={isClone ? "ember" : "cobalt"} size="sm" onMedia>
            {isClone ? "Digital twin" : "AI agent"}
          </Badge>
        </div>
        {avatar?.status === "processing" && (
          <p className="absolute inset-x-3 bottom-3 rounded-md bg-black/55 px-2 py-1 text-center text-[11px] text-white backdrop-blur">
            Avatar is still being prepared
          </p>
        )}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div>
          <p
            className={cn(
              "truncate text-[15px] font-semibold tracking-tight",
              !draft.name && "text-fg-subtle",
            )}
          >
            {draft.name || "Untitled persona"}
          </p>
          <p className="text-fg-muted truncate text-xs">
            {draft.personality?.role || (avatar ? avatar.name : "No avatar yet")}
          </p>
        </div>
        <dl className="grid gap-2 text-xs">
          <Row
            icon={<Mic2 />}
            label="Voice"
            value={voice ? `${voice.name} · ${voice.accent}` : "Not selected"}
            muted={!voice}
          />
          <Row
            icon={draft.deliveryMode === "live" ? <Radio /> : <Clapperboard />}
            label="Delivery"
            value={draft.deliveryMode === "live" ? "Live interactive" : "Pre-recorded video"}
          />
          <Row
            icon={<Languages />}
            label="Language"
            value={lang ? `${lang.name}` : draft.language}
          />
        </dl>
      </div>
    </div>
  );
}

function Row({
  icon,
  label,
  value,
  muted,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-fg-subtle [&_svg]:size-3.5">{icon}</span>
      <dt className="text-fg-subtle w-16 shrink-0">{label}</dt>
      <dd className={cn("min-w-0 truncate", muted ? "text-fg-subtle" : "text-fg")}>{value}</dd>
    </div>
  );
}
