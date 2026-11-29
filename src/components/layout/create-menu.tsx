"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bot, Clapperboard, ScanFace, Upload } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";

export const CREATE_ACTIONS = [
  { id: "agent", label: "AI Agent", description: "Synthetic persona with a knowledge base", href: "/create?path=agent", icon: Bot, tone: "cobalt" },
  { id: "clone", label: "Digital twin", description: "Clone yourself — consent required", href: "/create?path=clone", icon: ScanFace, tone: "ember" },
  { id: "video", label: "AI video", description: "Scripted multi-scene video", href: "/studio/new", icon: Clapperboard, tone: "neutral" },
] as const;

export function CreateMenu({ children, collapsed }: { children: React.ReactNode; collapsed?: boolean }) {
  const router = useRouter();
  return (
    <Menu>
      <MenuTrigger asChild>{children}</MenuTrigger>
      <MenuContent align={collapsed ? "start" : "start"} side={collapsed ? "right" : "bottom"} className="w-72">
        <MenuLabel>Create</MenuLabel>
        {CREATE_ACTIONS.map((a) => (
          <MenuItem key={a.id} onSelect={() => router.push(a.href)} className="h-auto py-2">
            <span className="flex items-start gap-3">
              <span
                className={
                  a.tone === "cobalt"
                    ? "flex size-8 items-center justify-center rounded-lg bg-cobalt-soft text-cobalt-fg"
                    : a.tone === "ember"
                      ? "flex size-8 items-center justify-center rounded-lg bg-ember-soft text-ember-fg"
                      : "flex size-8 items-center justify-center rounded-lg bg-surface-2 text-fg-muted"
                }
              >
                <a.icon className="size-4" />
              </span>
              <span className="flex flex-col">
                <span className="text-[13px] font-medium">{a.label}</span>
                <span className="text-xs text-fg-subtle">{a.description}</span>
              </span>
            </span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={<Upload />} onSelect={() => router.push("/avatars?upload=1")}>
          Upload an avatar
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
