"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Layers, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Progress, ProgressRing } from "@/components/ui/display";
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from "@/components/ui/overlay";
import { useJobs } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatEta } from "@/lib/format";
import type { GenerationJob } from "@/types/domain";
import { useSettingsStore } from "@/stores/settings";

const statusTone = {
  queued: "neutral",
  running: "cobalt",
  completed: "success",
  failed: "danger",
  cancelled: "neutral",
} as const;

function JobRow({ job, onOpen }: { job: GenerationJob; onOpen: () => void }) {
  const stage = job.stages[job.stageIndex];
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="border-line bg-surface rounded-lg border p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium">{job.title}</p>
          <p className="text-fg-muted mt-0.5 text-xs">
            {job.status === "queued"
              ? `#${job.queuePosition} in queue`
              : job.status === "running"
                ? `${stage?.label} · ${formatEta(job.etaSec)} left`
                : job.status === "failed"
                  ? "Generation failed"
                  : job.status === "cancelled"
                    ? "Cancelled"
                    : job.mode === "live"
                      ? "Agent ready"
                      : "Ready to review"}
          </p>
        </div>
        <Badge tone={statusTone[job.status]} size="sm" dot pulse={job.status === "running"}>
          {job.status === "running" ? `${Math.round(job.progress * 100)}%` : job.status}
        </Badge>
      </div>
      {(job.status === "running" || job.status === "queued") && (
        <Progress
          value={job.progress}
          size="xs"
          className="mt-2.5"
          indeterminate={job.status === "queued"}
          label={`${job.title} progress`}
        />
      )}
      <div className="mt-2 flex justify-end gap-1">
        {job.status === "failed" && (
          <Button size="xs" variant="ghost" onClick={() => services.generation.retry(job.id)}>
            <RotateCcw /> Retry
          </Button>
        )}
        {(job.status === "completed" || job.status === "failed" || job.status === "cancelled") && (
          <Button size="xs" variant="ghost" onClick={() => services.generation.dismiss(job.id)}>
            <X /> Dismiss
          </Button>
        )}
        <Button size="xs" variant="secondary" onClick={onOpen}>
          Open <ArrowUpRight />
        </Button>
      </div>
    </motion.li>
  );
}

export function JobsIndicator() {
  const jobs = useJobs();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const active = jobs.filter((j) => j.status === "running" || j.status === "queued");
  const avg = active.length ? active.reduce((s, j) => s + j.progress, 0) / active.length : 0;

  if (!jobs.length) return null;

  const openJob = (j: GenerationJob) => {
    setOpen(false);
    router.push(
      j.kind === "agent" && j.status === "completed" ? "/agents" : `/videos/${j.projectId}`,
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={active.length ? `${active.length} generating` : "Recent generations"}>
        <PopoverTrigger asChild>
          <motion.button
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-fg-muted hover:bg-surface-2 hover:text-fg flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium transition-colors"
            aria-label="Generation jobs"
          >
            {active.length ? (
              <ProgressRing value={avg} size={18} stroke={2.5}>
                <span />
              </ProgressRing>
            ) : (
              <Layers className="size-4" />
            )}
            <span className="tabular">{active.length || jobs.length}</span>
          </motion.button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[min(360px,calc(100vw-1.5rem))]">
        <div className="border-line border-b px-4 py-3">
          <p className="text-sm font-semibold">Generations</p>
          <p className="text-fg-muted text-xs">Processing continues while you work elsewhere.</p>
        </div>
        <ul className="flex max-h-[380px] flex-col gap-2 overflow-y-auto p-2.5">
          <AnimatePresence initial={false}>
            {[...jobs].reverse().map((j) => (
              <JobRow key={j.id} job={j} onOpen={() => openJob(j)} />
            ))}
          </AnimatePresence>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Announces job completion/failure anywhere in the app (except inside the wizard, which shows it inline). */
export function JobsWatcher() {
  const jobs = useJobs();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const seen = React.useRef(new Map<string, GenerationJob["status"]>());

  React.useEffect(() => {
    jobs.forEach((j) => {
      const prev = seen.current.get(j.id);
      if (prev && prev !== j.status) {
        if (j.status === "completed" || j.status === "failed") {
          qc.invalidateQueries({ queryKey: ["projects"] });
          qc.invalidateQueries({ queryKey: ["notifications"] });
          qc.invalidateQueries({ queryKey: ["activity"] });
        }
        if (
          !pathname.startsWith("/create") &&
          useSettingsStore.getState().notifications.inAppJobs
        ) {
          if (j.status === "completed")
            toast.success(j.mode === "live" ? "Agent is ready" : "Your video is ready", {
              description: j.title,
              action: { label: "Open", onClick: () => router.push(`/videos/${j.projectId}`) },
            });
          if (j.status === "failed")
            toast.error("Generation failed", {
              description: j.title,
              action: { label: "Retry", onClick: () => services.generation.retry(j.id) },
            });
        }
      }
      seen.current.set(j.id, j.status);
    });
  }, [jobs, pathname, router, qc]);

  return null;
}
