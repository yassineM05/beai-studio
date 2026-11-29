"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clapperboard,
  Download,
  Eye,
  FileText,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Progress,
  Skeleton,
  StatusBadge,
} from "@/components/ui/display";
import { CopyButton } from "@/components/ui/code-block";
import { Menu, MenuContent, MenuTrigger } from "@/components/ui/overlay";
import { SimPlayer } from "@/components/media/sim-player";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useJobs, useLanguages, useProject, useVoiceMap } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatCompact, formatDate, formatDuration, formatEta, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Language, PersonaDraft, Project } from "@/types/domain";
import { kindMeta, useProjectActions } from "@/features/projects/project-card";
import { ShareDialog } from "@/features/projects/share-dialog";

export function languageLabel(langs: Language[] | undefined, value: string) {
  return langs?.find((l) => l.code === value || l.name === value)?.name ?? value;
}

export function draftFromProject(p: Project): PersonaDraft {
  return {
    path: p.kind === "twin" ? "clone" : "agent",
    name: p.title,
    avatarId: p.avatarId,
    voiceId: p.voiceId,
    voiceSettings: { speed: 1, pitch: 0, stability: 60 },
    deliveryMode: p.kind === "agent" ? "live" : "video",
    script: p.script ?? "",
    language: p.language,
    expression: "neutral",
  };
}

export function VideoDetail({ id }: { id: string }) {
  const { data: project, isLoading, isError } = useProject(id);
  if (isLoading)
    return (
      <div className="mx-auto max-w-[1300px] px-4 py-6 md:px-8 md:py-8">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-5 h-8 w-72" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="aspect-video rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  if (isError || !project)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<Clapperboard />}
          title="Video not found"
          description="It may have been deleted, or the link is incomplete."
          action={
            <Button asChild size="sm" variant="secondary">
              <Link href="/videos">Back to videos</Link>
            </Button>
          }
        />
      </div>
    );
  return <Detail project={project} />;
}

function Detail({ project: p }: { project: Project }) {
  const router = useRouter();
  const qc = useQueryClient();
  const avatars = useAvatarMap();
  const voices = useVoiceMap();
  const { data: languages } = useLanguages();
  const jobs = useJobs();
  const job = jobs.filter((j) => j.projectId === p.id).at(-1);
  const avatar = avatars.get(p.avatarId);
  const voice = p.voiceId ? voices.get(p.voiceId) : undefined;
  const { items, dialogs } = useProjectActions(p);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const K = kindMeta[p.kind];
  const ready = p.status === "completed" || p.status === "published";

  // Refresh the project when its job finishes so status flips without a reload.
  const jobStatus = job?.status;
  React.useEffect(() => {
    if (jobStatus === "completed" || jobStatus === "failed")
      void qc.invalidateQueries({ queryKey: ["project", p.id] });
  }, [jobStatus, p.id, qc]);

  const retry = async () => {
    setRetrying(true);
    try {
      if (job && job.status === "failed") await services.generation.retry(job.id);
      else
        await services.generation.start({
          draft: draftFromProject(p),
          title: p.title,
          kind: p.kind,
          projectId: p.id,
        });
      await qc.invalidateQueries({ queryKey: ["project", p.id] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
      toast.info("Generation restarted");
    } finally {
      setRetrying(false);
    }
  };

  const publish = async () => {
    await services.projects.update(p.id, { status: "published" });
    await qc.invalidateQueries({ queryKey: ["project", p.id] });
    void qc.invalidateQueries({ queryKey: ["projects"] });
    toast.success("Published", { description: "Anyone with access can now view it." });
  };

  return (
    <div className="mx-auto max-w-[1300px] px-4 py-6 md:px-8 md:py-8">
      <Link
        href="/videos"
        className="text-fg-muted hover:text-fg inline-flex items-center gap-1.5 text-[13px] transition-colors"
      >
        <ArrowLeft className="size-3.5" /> Videos
      </Link>
      <header className="mt-4 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">{p.title}</h1>
            <StatusBadge status={p.status} />
          </div>
          <p className="text-fg-muted mt-1 flex items-center gap-1.5 text-sm">
            <K.icon className="size-3.5" /> {K.label} · updated {formatRelative(p.updatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.kind !== "agent" && (
            <Button variant="secondary" onClick={() => router.push(`/studio/${p.id}`)}>
              <Pencil /> Edit in studio
            </Button>
          )}
          {p.status === "completed" && (
            <Button variant="success" onClick={publish}>
              <Check /> Publish
            </Button>
          )}
          <Button variant="secondary" disabled={!ready} onClick={() => setShareOpen(true)}>
            <Share2 /> Share
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label="More actions">
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>{items}</MenuContent>
          </Menu>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {p.status === "processing" ? (
            <div className="bg-surface-2 relative aspect-video overflow-hidden rounded-xl">
              {avatar && (
                <Portrait
                  spec={avatar.portrait}
                  style={avatar.style}
                  framing="bust"
                  processing
                  className="absolute inset-0 size-full opacity-80"
                />
              )}
              <div className="absolute inset-x-4 bottom-4 rounded-xl bg-black/60 p-4 text-white backdrop-blur-md">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium">
                    {job
                      ? job.status === "queued"
                        ? "Queued"
                        : job.stages[job.stageIndex]?.label
                      : "Rendering"}
                  </span>
                  <span className="tabular font-mono">
                    {Math.round((job?.progress ?? p.progress ?? 0) * 100)}%
                  </span>
                </div>
                <Progress
                  value={job?.progress ?? p.progress ?? 0.1}
                  size="sm"
                  className="mt-2 bg-white/25 [&>div]:bg-white"
                  label="Render progress"
                />
                {job ? (
                  <p className="mt-2 text-xs text-white/70">
                    About {formatEta(job.etaSec)} remaining
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-white/70">
                      This demo render started in an earlier session — simulated progress isn&apos;t
                      kept after a reload.
                    </p>
                    <Button size="xs" variant="secondary" onClick={retry} loading={retrying}>
                      <RefreshCw /> Restart render
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : p.status === "failed" ? (
            <div className="border-danger/30 bg-danger-soft/40 flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center">
              <span className="bg-danger-soft text-danger-fg flex size-12 items-center justify-center rounded-full">
                <AlertTriangle className="size-6" />
              </span>
              <div>
                <p className="font-medium">Generation failed</p>
                <p className="text-fg-muted mt-1 max-w-md text-[13px]">
                  {job?.error ?? p.failureReason ?? "The render didn't complete."}
                </p>
              </div>
              <div className="flex gap-2">
                {p.kind !== "agent" && (
                  <Button variant="secondary" onClick={() => router.push(`/studio/${p.id}`)}>
                    <Pencil /> Edit
                  </Button>
                )}
                <Button onClick={retry} loading={retrying}>
                  <RefreshCw /> Retry
                </Button>
              </div>
            </div>
          ) : p.status === "draft" ? (
            <div className="border-line-strong bg-surface-2/50 flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center">
              <p className="font-medium">Not generated yet</p>
              <p className="text-fg-muted max-w-sm text-[13px]">
                Finish editing in the studio, then generate to see it here.
              </p>
              <Button asChild>
                <Link href={`/studio/${p.id}`}>
                  <Pencil /> Open in studio
                </Link>
              </Button>
            </div>
          ) : (
            <SimPlayer
              avatar={avatar}
              script={p.script ?? "This project has no script on record."}
              title={p.title}
              subtitleLabel={languageLabel(languages, p.language)}
            />
          )}

          {p.script && (
            <Card>
              <CardHeader
                title="Transcript"
                icon={<FileText className="size-4" />}
                action={
                  <CopyButton
                    value={p.script.replace(/\[pause[^\]]*\]/g, "")}
                    size="sm"
                    variant="ghost"
                    showLabel
                    label="Copy"
                  />
                }
              />
              <p className="text-fg-muted px-5 pb-5 text-[14px] leading-relaxed whitespace-pre-line">
                {p.script.replace(/\[pause[^\]]*\]/g, "…")}
              </p>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader title="Details" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5 text-[13px]">
              <Meta label="Presenter">
                <span className="flex items-center gap-1.5">
                  {avatar && (
                    <Portrait
                      spec={avatar.portrait}
                      style={avatar.style}
                      framing="head"
                      className="size-5 rounded-full"
                    />
                  )}
                  <span className="truncate">{avatar?.name ?? "—"}</span>
                </span>
              </Meta>
              <Meta label="Voice">{voice?.name ?? "—"}</Meta>
              <Meta label="Language">{languageLabel(languages, p.language)}</Meta>
              <Meta label="Length">{p.durationSec ? formatDuration(p.durationSec) : "—"}</Meta>
              <Meta label="Scenes">{p.scenes ?? 1}</Meta>
              <Meta label="Resolution">{p.resolution ?? "1080p"}</Meta>
              <Meta label="Created">{formatDate(p.createdAt)}</Meta>
              <Meta label="Updated">{formatRelative(p.updatedAt)}</Meta>
            </dl>
          </Card>
          <Card>
            <CardHeader
              title="Performance"
              description={
                p.status === "published" ? "Since publishing" : "Publish to start tracking"
              }
            />
            <div className="grid grid-cols-2 gap-3 px-5 pb-5">
              <div className="bg-surface-2 rounded-lg p-3">
                <p className="text-fg-subtle flex items-center gap-1 text-xs">
                  <Eye className="size-3" /> Views
                </p>
                <p className="tabular mt-1 text-lg font-semibold">
                  {p.views ? formatCompact(p.views) : "—"}
                </p>
              </div>
              <div className="bg-surface-2 rounded-lg p-3">
                <p className="text-fg-subtle flex items-center gap-1 text-xs">
                  <Share2 className="size-3" /> Shares
                </p>
                <p className="tabular mt-1 text-lg font-semibold">
                  {p.shares ? formatCompact(p.shares) : "—"}
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-4">
            <Button
              variant="secondary"
              className="w-full"
              disabled={!ready || p.kind === "agent"}
              onClick={() =>
                toast.info("MP4 download is prepared by the rendering service", {
                  description: "Demo mode — no video file exists for this project.",
                })
              }
            >
              <Download /> Download MP4
            </Button>
            <p className={cn("text-fg-subtle mt-2 text-center text-[11.5px]")}>
              <Badge size="sm" tone="warning" className="mr-1">
                Demo
              </Badge>
              Playback above is an animated preview, not a rendered file.
            </p>
          </Card>
        </aside>
      </div>

      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} project={p} />
      {dialogs}
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-fg-subtle text-xs">{label}</dt>
      <dd className="mt-0.5 truncate">{children}</dd>
    </div>
  );
}
