"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Bot,
  Clapperboard,
  Copy,
  Download,
  Eye,
  MoreHorizontal,
  Pencil,
  Play,
  ScanFace,
  Share2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress, StatusBadge } from "@/components/ui/display";
import {
  ConfirmDialog,
  Dialog,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/overlay";
import { Input } from "@/components/ui/input";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useProjectMutations } from "@/hooks/queries";
import { toast } from "@/stores/toast";
import { formatCompact, formatDuration, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project } from "@/types/domain";
import { ShareDialog } from "./share-dialog";

export const kindMeta = {
  video: { label: "AI video", icon: Clapperboard },
  twin: { label: "Digital twin", icon: ScanFace },
  agent: { label: "Live agent", icon: Bot },
} as const;

export function projectHref(p: Project) {
  if (p.kind === "agent") return "/agents";
  if (p.status === "draft") return `/studio/${p.id}`;
  return `/videos/${p.id}`;
}

/** Menu + dialogs shared by grid cards, list rows and the detail page. */
export function useProjectActions(p: Project) {
  const router = useRouter();
  const { duplicate, remove, update } = useProjectMutations();
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [title, setTitle] = React.useState(p.title);

  const dialogs = (
    <>
      <Dialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Rename project"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={update.isPending}
              disabled={!title.trim()}
              onClick={async () => {
                await update.mutateAsync({ id: p.id, patch: { title: title.trim() } });
                setRenameOpen(false);
                toast.success("Project renamed");
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Project name"
          autoFocus
          onKeyDown={(e) =>
            e.key === "Enter" &&
            title.trim() &&
            update
              .mutateAsync({ id: p.id, patch: { title: title.trim() } })
              .then(() => setRenameOpen(false))
          }
        />
      </Dialog>
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete “${p.title}”?`}
        description="The project, its renders and share links will be removed. This can't be undone."
        confirmLabel="Delete project"
        destructive
        loading={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync(p.id);
          setDeleteOpen(false);
          toast.success("Project deleted");
        }}
      />
      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} project={p} />
    </>
  );

  const canShare = p.status === "completed" || p.status === "published";

  const items = (
    <>
      <MenuItem icon={<Eye />} onSelect={() => router.push(projectHref(p))}>
        Open
      </MenuItem>
      {p.kind !== "agent" && (
        <MenuItem icon={<Pencil />} onSelect={() => router.push(`/studio/${p.id}`)}>
          Edit in studio
        </MenuItem>
      )}
      <MenuItem icon={<Share2 />} disabled={!canShare} onSelect={() => setShareOpen(true)}>
        Share
      </MenuItem>
      <MenuItem
        icon={<Download />}
        disabled={!canShare || p.kind === "agent"}
        onSelect={() =>
          toast.info("MP4 download is prepared by the rendering service", {
            description: "Demo mode — no video file exists yet for this project.",
          })
        }
      >
        Download MP4
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={<Pencil />}
        onSelect={() => {
          setTitle(p.title);
          setRenameOpen(true);
        }}
      >
        Rename
      </MenuItem>
      <MenuItem
        icon={<Copy />}
        onSelect={() =>
          toast.promise(duplicate.mutateAsync(p.id), {
            loading: "Duplicating…",
            success: "Project duplicated",
          })
        }
      >
        Duplicate
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<Trash2 />} destructive onSelect={() => setDeleteOpen(true)}>
        Delete
      </MenuItem>
    </>
  );

  return { dialogs, items };
}

export function ProjectCard({ project: p, index = 0 }: { project: Project; index?: number }) {
  const avatars = useAvatarMap();
  const avatar = avatars.get(p.avatarId);
  const { dialogs, items } = useProjectActions(p);
  const K = kindMeta[p.kind];

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
      transition={{ duration: 0.4, delay: Math.min(index, 8) * 0.04, ease: [0.22, 1, 0.36, 1] }}
      className="group border-line bg-surface hover:border-line-strong edge-highlight relative flex flex-col overflow-hidden rounded-xl border transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <Link
        href={projectHref(p)}
        className="bg-surface-2 relative block aspect-video overflow-hidden"
        aria-label={`Open ${p.title}`}
      >
        {avatar ? (
          <Portrait
            spec={avatar.portrait}
            style={avatar.style}
            framing="bust"
            processing={p.status === "processing"}
            className={cn(
              "absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03]",
              p.status === "failed" && "grayscale-[0.6]",
            )}
          />
        ) : (
          <div className="skeleton absolute inset-0" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
        <div className="absolute top-2.5 left-2.5">
          <StatusBadge status={p.status} onMedia />
        </div>
        {p.durationSec && p.status !== "processing" && (
          <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10.5px] text-white backdrop-blur">
            {formatDuration(p.durationSec)}
          </span>
        )}
        {(p.status === "completed" || p.status === "published") && p.kind !== "agent" && (
          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <span className="flex size-11 scale-90 items-center justify-center rounded-full bg-white/90 text-[#111215] shadow-lg transition-transform duration-200 group-hover:scale-100">
              <Play className="ml-0.5 size-4 fill-current" />
            </span>
          </span>
        )}
        {p.status === "processing" && (
          <div className="absolute inset-x-2.5 bottom-2.5">
            <Progress
              value={p.progress ?? 0.1}
              size="xs"
              tone="fg"
              className="bg-white/30 [&>div]:bg-white"
              label={`${p.title} progress`}
            />
          </div>
        )}
        {p.status === "failed" && (
          <span className="bg-danger absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-white">
            <AlertTriangle className="size-3" /> Needs attention
          </span>
        )}
      </Link>
      <div className="flex items-start justify-between gap-2 p-3.5">
        <div className="min-w-0">
          <Link
            href={projectHref(p)}
            className="block truncate text-[13.5px] font-medium hover:underline"
          >
            {p.title}
          </Link>
          <p className="text-fg-subtle mt-1 flex items-center gap-1.5 text-xs">
            <K.icon className="size-3.5" />
            {K.label}
            <span aria-hidden>·</span>
            {p.views ? `${formatCompact(p.views)} views` : formatRelative(p.updatedAt)}
          </p>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${p.title}`}
              className="-mr-1.5 shrink-0 opacity-70 group-hover:opacity-100"
            >
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>{items}</MenuContent>
        </Menu>
      </div>
      {dialogs}
    </motion.article>
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="border-line bg-surface overflow-hidden rounded-xl border">
      <div className="skeleton aspect-video rounded-none" />
      <div className="space-y-2 p-3.5">
        <div className="skeleton h-3.5 w-3/4 rounded" />
        <div className="skeleton h-3 w-1/3 rounded" />
      </div>
    </div>
  );
}
