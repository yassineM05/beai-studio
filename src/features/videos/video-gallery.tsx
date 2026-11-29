"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Clapperboard, LayoutGrid, List, MoreHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Progress, StatusBadge } from "@/components/ui/display";
import { SearchInput } from "@/components/ui/input";
import { Menu, MenuContent, MenuTrigger, Select } from "@/components/ui/overlay";
import { SegmentedControl } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useProjects } from "@/hooks/queries";
import { formatCompact, formatDuration, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project, ProjectKind, ProjectStatus } from "@/types/domain";
import { kindMeta, projectHref, ProjectCard, ProjectCardSkeleton, useProjectActions } from "@/features/projects/project-card";

type Sort = "updated" | "views" | "title";

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function VideoGallery() {
  const [q, setQ] = React.useState("");
  const [kind, setKind] = React.useState<ProjectKind | "all">("all");
  const [status, setStatus] = React.useState<ProjectStatus | "all">("all");
  const [sort, setSort] = React.useState<Sort>("updated");
  const [view, setView] = React.useState<"grid" | "list">("grid");
  const search = useDebounced(q);
  const { data, isLoading, isFetching, isPlaceholderData } = useProjects({ kind, status, search: search || undefined });

  const list = React.useMemo(
    () => [...(data ?? [])].sort((a, b) => (sort === "views" ? (b.views ?? 0) - (a.views ?? 0) : sort === "title" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt))),
    [data, sort],
  );
  const filtered = !!q || kind !== "all" || status !== "all";

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Videos</h1>
          <p className="mt-1 text-sm text-fg-muted">Everything you&apos;ve rendered, published or left in draft.</p>
        </div>
        <Button asChild>
          <Link href="/studio/new">
            <Plus /> New video
          </Link>
        </Button>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search by title" className="w-full sm:w-64" />
        <SegmentedControl
          aria-label="Type"
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: "All" },
            { value: "video", label: "AI video" },
            { value: "twin", label: "Twin" },
            { value: "agent", label: "Agent" },
          ]}
        />
        <div className="w-[calc(50%-4px)] sm:w-36">
          <Select
            aria-label="Status"
            size="sm"
            value={status}
            onValueChange={(v) => setStatus(v as ProjectStatus | "all")}
            options={[
              { value: "all", label: "Any status" },
              { value: "draft", label: "Draft" },
              { value: "processing", label: "Processing" },
              { value: "completed", label: "Completed" },
              { value: "published", label: "Published" },
              { value: "failed", label: "Failed" },
            ]}
          />
        </div>
        <div className="w-[calc(50%-4px)] sm:w-36">
          <Select
            aria-label="Sort"
            size="sm"
            value={sort}
            onValueChange={(v) => setSort(v as Sort)}
            options={[
              { value: "updated", label: "Last updated" },
              { value: "views", label: "Most viewed" },
              { value: "title", label: "Title A–Z" },
            ]}
          />
        </div>
        <div className="ml-auto">
          <SegmentedControl
            aria-label="View"
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "grid", label: <LayoutGrid className="size-4" />, title: "Grid view" },
              { value: "list", label: <List className="size-4" />, title: "List view" },
            ]}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <ProjectCardSkeleton key={i} />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Clapperboard />}
          title={filtered ? "Nothing matches" : "No videos yet"}
          description={filtered ? "Try a different search or filter." : "Create a video in the studio, or build a persona first."}
          action={
            filtered ? (
              <Button size="sm" variant="secondary" onClick={() => { setQ(""); setKind("all"); setStatus("all"); }}>
                Clear filters
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href="/studio/new">
                  <Plus /> New video
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <div className={cn("transition-opacity duration-200", isFetching && isPlaceholderData && "opacity-60")} aria-busy={isFetching}>
          {view === "grid" ? (
            <motion.div layout className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <AnimatePresence mode="popLayout">
                {list.map((p, i) => (
                  <ProjectCard key={p.id} project={p} index={i} />
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <div className="hidden grid-cols-[minmax(0,2.4fr)_130px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_44px] gap-4 border-b border-line px-4 py-2.5 text-xs font-medium text-fg-subtle md:grid">
                <span>Title</span>
                <span>Status</span>
                <span className="text-right">Length</span>
                <span className="text-right">Views</span>
                <span className="text-right">Updated</span>
                <span className="sr-only">Actions</span>
              </div>
              <ul className="divide-y divide-line">
                <AnimatePresence initial={false}>
                  {list.map((p) => (
                    <Row key={p.id} project={p} />
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ project: p }: { project: Project }) {
  const avatars = useAvatarMap();
  const av = avatars.get(p.avatarId);
  const { items, dialogs } = useProjectActions(p);
  const K = kindMeta[p.kind];
  return (
    <motion.li
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, height: 0 }}
      className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-2.5 transition-colors hover:bg-surface-2/60 md:grid-cols-[minmax(0,2.4fr)_130px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_44px]"
    >
      <Link href={projectHref(p)} className="flex min-w-0 items-center gap-3 after:absolute after:inset-0">
        <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-md bg-surface-2">
          {av && <Portrait spec={av.portrait} style={av.style} framing="bust" className="size-full" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-medium">{p.title}</span>
          <span className="flex items-center gap-1 text-xs text-fg-subtle">
            <K.icon className="size-3" /> {K.label}
          </span>
        </span>
      </Link>
      <div className="hidden md:block">
        {p.status === "processing" ? (
          <div className="flex items-center gap-2">
            <Progress value={p.progress ?? 0.1} size="xs" className="w-16" label={`${p.title} progress`} />
            <span className="text-xs text-fg-muted tabular">{Math.round((p.progress ?? 0) * 100)}%</span>
          </div>
        ) : (
          <StatusBadge status={p.status} />
        )}
      </div>
      <span className="hidden text-right text-[13px] text-fg-muted tabular md:block">{p.durationSec ? formatDuration(p.durationSec) : "—"}</span>
      <span className="hidden text-right text-[13px] text-fg-muted tabular md:block">{p.views ? formatCompact(p.views) : "—"}</span>
      <span className="hidden text-right text-[13px] text-fg-muted md:block">{formatRelative(p.updatedAt)}</span>
      <div className="relative z-10 flex justify-end">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${p.title}`}>
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>{items}</MenuContent>
        </Menu>
      </div>
      {dialogs}
    </motion.li>
  );
}
