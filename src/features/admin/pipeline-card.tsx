"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  CircleDashed,
  Globe,
  EyeOff,
  RotateCcw,
  Rocket,
  ServerCog,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Progress } from "@/components/ui/display";
import { ConfirmDialog, Tooltip } from "@/components/ui/overlay";
import { formatDateTime, formatRelative } from "@/lib/format";
import { JOB_STATUS, JOB_TYPE, KNOWLEDGE_STATUS, MANNER_SOURCE } from "@/lib/labels";
import type { PipelineView } from "@/server/jobs/view";
import type { JobDto } from "@/server/teachers/dto";
import { toast } from "@/stores/toast";
import { api } from "./api";

const ACTIVE = new Set(["QUEUED", "RUNNING"]);

/** Live pipeline state: polls every 2.5 s while a job is pending. */
export function usePipeline(teacherId: string, initial: PipelineView) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ["pipeline", teacherId],
    queryFn: () => api<PipelineView>(`/api/admin/teachers/${teacherId}/pipeline`),
    initialData: initial,
    refetchInterval: (q) =>
      q.state.data?.jobs.some((j) => ACTIVE.has(j.status)) ||
      q.state.data?.teacherStatus === "GENERATING"
        ? 2500
        : false,
  });
  // The page header (status badge, journal) comes from the server: refresh it when the status moves.
  const status = query.data.teacherStatus;
  const first = React.useRef(status);
  React.useEffect(() => {
    if (status !== first.current) {
      first.current = status;
      router.refresh();
    }
  }, [status, router]);
  return query.data;
}

function WorkerBadge({ worker }: { worker: PipelineView["worker"] }) {
  if (worker.state === "up") {
    const w = worker.workers[0];
    return (
      <Tooltip
        content={`${worker.workers.length} worker(s) · ${w.host} · vu ${formatRelative(w.lastSeenAt)}`}
      >
        <Badge tone="success" size="sm" dot>
          Worker actif
        </Badge>
      </Tooltip>
    );
  }
  return (
    <Tooltip content="Lancez « npm run worker » : les traitements attendent dans la file en attendant.">
      <Badge tone={worker.state === "down" ? "warning" : "neutral"} size="sm" dot>
        {worker.state === "down" ? "Aucun worker démarré" : "File injoignable"}
      </Badge>
    </Tooltip>
  );
}

function JobRow({ job, teacherId }: { job: JobDto; teacherId: string }) {
  const client = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const status = JOB_STATUS[job.status];

  const act = async (action: "retry" | "cancel") => {
    setBusy(true);
    try {
      await api(`/api/admin/jobs/${job.id}/${action}`, { method: "POST" });
      toast.success(action === "retry" ? "Traitement relancé" : "Traitement annulé");
      setConfirm(false);
      await client.invalidateQueries({ queryKey: ["pipeline", teacherId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-fg min-w-0 flex-1 text-[13px] font-medium">
          {JOB_TYPE[job.type] ?? job.type}
        </span>
        <Badge size="sm" tone={status?.tone} dot pulse={job.status === "RUNNING"}>
          {status?.label ?? job.status}
        </Badge>
        <span className="text-fg-subtle w-14 text-right text-xs tabular-nums">
          {job.attempts}/{job.maxAttempts} essai{job.maxAttempts > 1 ? "s" : ""}
        </span>
        {ACTIVE.has(job.status) ? (
          <>
            <Tooltip content="Annuler">
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Annuler"
                onClick={() => setConfirm(true)}
              >
                <Square />
              </Button>
            </Tooltip>
            <ConfirmDialog
              open={confirm}
              onOpenChange={setConfirm}
              title="Annuler ce traitement ?"
              description="Le traitement s'arrête et son résultat est abandonné. Vous pourrez le relancer."
              confirmLabel="Annuler le traitement"
              cancelLabel="Continuer"
              destructive
              loading={busy}
              onConfirm={() => act("cancel")}
            />
          </>
        ) : job.status === "FAILED" || job.status === "CANCELLED" ? (
          <Tooltip content="Relancer">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Relancer"
              loading={busy}
              onClick={() => act("retry")}
            >
              <RotateCcw />
            </Button>
          </Tooltip>
        ) : (
          <span className="size-6" />
        )}
      </div>
      {job.status === "RUNNING" && (
        <Progress value={job.progress / 100} size="xs" label="Progression" />
      )}
      {job.error && (
        <p className={job.status === "FAILED" ? "text-danger-fg text-xs" : "text-fg-muted text-xs"}>
          {job.error}
        </p>
      )}
      {job.warnings.length > 0 && job.status === "SUCCEEDED" && (
        <ul className="text-warning-fg flex flex-col gap-0.5 text-xs">
          {job.warnings.map((w) => (
            <li key={w} className="flex gap-1.5">
              <AlertTriangle className="mt-px size-3 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
      <div className="text-fg-subtle text-[11px]">
        {job.provider ? `${job.provider} ${job.providerVersion ?? ""} · ` : ""}
        {job.finishedAt
          ? `terminé ${formatDateTime(job.finishedAt)}`
          : `créé ${formatDateTime(job.createdAt)}`}
      </div>
    </li>
  );
}

function LaunchButton({
  teacherId,
  blockers,
  again,
}: {
  teacherId: string;
  blockers: string[];
  again: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const launch = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/teachers/${teacherId}/generation`, { method: "POST" });
      toast.success("Génération lancée", {
        description: "Vous serez notifié à la fin des traitements.",
      });
      await client.invalidateQueries({ queryKey: ["pipeline", teacherId] });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Lancement impossible");
    } finally {
      setBusy(false);
    }
  };
  const button = (
    <Button
      size="sm"
      variant={again ? "secondary" : "primary"}
      onClick={launch}
      loading={busy}
      disabled={blockers.length > 0}
    >
      <Rocket /> {again ? "Relancer la génération" : "Lancer la génération"}
    </Button>
  );
  return blockers.length ? (
    <Tooltip content={blockers.join(" ")}>
      <span>{button}</span>
    </Tooltip>
  ) : (
    button
  );
}

export function PipelineCard({
  teacherId,
  pipeline,
  blockers,
  historical = false,
}: {
  teacherId: string;
  pipeline: PipelineView;
  historical?: boolean;
  /** Why generation can't start (missing files, consent); null when it can't be requested at all. */
  blockers: string[] | null;
}) {
  const runs = React.useMemo(() => {
    // Latest run first; older finished jobs are folded away.
    const latestRun = pipeline.jobs.find((j) => j.runId)?.runId ?? null;
    const current = pipeline.jobs.filter(
      (j) => j.runId === latestRun || ACTIVE.has(j.status) || !j.runId,
    );
    const older = pipeline.jobs.filter((j) => !current.includes(j));
    return { current, older };
  }, [pipeline.jobs]);
  const [showOlder, setShowOlder] = React.useState(false);

  return (
    <Card>
      <CardHeader
        icon={<Rocket />}
        title="Traitements IA"
        description="Exécutés par le worker, avec reprises automatiques en cas d'erreur passagère."
        action={<WorkerBadge worker={pipeline.worker} />}
      />
      <div className="px-5 pb-5">
        {blockers && ["DRAFT", "FAILED", "REVIEW"].includes(pipeline.teacherStatus) && (
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <LaunchButton
              teacherId={teacherId}
              blockers={blockers}
              again={pipeline.jobs.length > 0}
            />
            {pipeline.teacherStatus === "REVIEW" && (
              <span className="text-fg-subtle text-xs">
                Régénère l&apos;avatar{historical ? "" : ", la voix"} et un nouveau brouillon de
                manières.
              </span>
            )}
          </div>
        )}
        {pipeline.jobs.length === 0 ? (
          <p className="text-fg-muted text-[13px]">Aucune génération lancée.</p>
        ) : (
          <>
            <ul className="divide-line -mt-2 divide-y">
              {runs.current.map((j) => (
                <JobRow key={j.id} job={j} teacherId={teacherId} />
              ))}
            </ul>
            {runs.older.length > 0 && (
              <div className="mt-2">
                <Button variant="link" size="sm" onClick={() => setShowOlder((v) => !v)}>
                  {showOlder ? "Masquer l'historique" : `Historique (${runs.older.length})`}
                </Button>
                {showOlder && (
                  <ul className="divide-line divide-y opacity-80">
                    {runs.older.map((j) => (
                      <JobRow key={j.id} job={j} teacherId={teacherId} />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
        {pipeline.docs.length > 0 && (
          <div className="border-line mt-4 border-t pt-4">
            <div className="text-fg-subtle mb-2 text-xs font-medium tracking-wide uppercase">
              Supports de cours
            </div>
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {pipeline.docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{d.title}</span>
                  {d.status === "READY" && (
                    <span className="text-fg-subtle text-xs">
                      {d.chunkCount} passage{d.chunkCount > 1 ? "s" : ""}
                    </span>
                  )}
                  <Badge size="sm" tone={KNOWLEDGE_STATUS[d.status]?.tone}>
                    {KNOWLEDGE_STATUS[d.status]?.label ?? d.status}
                  </Badge>
                  {d.error && <p className="text-fg-muted w-full text-xs">{d.error}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

export function PublicationCard({
  teacherId,
  pipeline,
  withdrawn,
}: {
  teacherId: string;
  pipeline: PipelineView;
  withdrawn: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const published = pipeline.teacherStatus === "PUBLISHED";

  const toggle = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/teachers/${teacherId}/publication`, {
        method: published ? "DELETE" : "POST",
      });
      toast.success(published ? "Avatar dépublié" : "Avatar publié", {
        description: published
          ? "Les élèves ne le voient plus."
          : "Les élèves qui y ont accès peuvent désormais lui poser des questions.",
      });
      setConfirm(false);
      await client.invalidateQueries({ queryKey: ["pipeline", teacherId] });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  const m = pipeline.manners;
  return (
    <Card>
      <CardHeader
        icon={<Globe />}
        title="Publication"
        description="L'avatar n'est visible des élèves qu'après votre relecture."
      />
      <div className="flex flex-col gap-4 px-5 pb-5">
        <ul className="flex flex-col gap-2 text-[13px]">
          {pipeline.checks.map((c) => (
            <li key={c.code} className="flex gap-2">
              {c.ok ? (
                <Check className="text-success mt-0.5 size-4 shrink-0" />
              ) : pipeline.teacherStatus === "GENERATING" && c.code !== "manners" ? (
                <CircleDashed className="text-fg-subtle mt-0.5 size-4 shrink-0" />
              ) : (
                <X className="text-danger mt-0.5 size-4 shrink-0" />
              )}
              <div className="min-w-0">
                <div className={c.ok ? "text-fg" : "text-fg-muted"}>{c.label}</div>
                {!c.ok && c.hint && <div className="text-fg-subtle text-xs">{c.hint}</div>}
              </div>
            </li>
          ))}
        </ul>

        {!withdrawn && (
          <div className="border-line flex flex-col gap-2 border-t pt-4 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-fg-muted">Profil de manières</span>
              <span className="text-fg-subtle text-xs">
                {m.active ? `v${m.active.version} validée` : "aucun validé"}
                {m.draft ? ` · brouillon v${m.draft.version}` : ""}
              </span>
            </div>
            {m.draft && (
              <p className="text-fg-subtle text-xs">
                {MANNER_SOURCE[m.draft.source] ?? m.draft.source} : à relire.
              </p>
            )}
            <Button asChild size="sm" variant="secondary" className="self-start">
              <Link href={`/admin/professeurs/${teacherId}/manieres`}>
                <SlidersHorizontal />{" "}
                {m.draft
                  ? "Relire et valider"
                  : m.versions
                    ? "Ouvrir l'éditeur"
                    : "Saisir à la main"}
              </Link>
            </Button>
          </div>
        )}

        {!withdrawn && (
          <div className="border-line flex flex-wrap gap-2 border-t pt-4">
            {published ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>
                  <EyeOff /> Dépublier
                </Button>
                <ConfirmDialog
                  open={confirm}
                  onOpenChange={setConfirm}
                  title="Dépublier cet avatar ?"
                  description="Les élèves ne pourront plus lui poser de questions jusqu'à la prochaine publication."
                  confirmLabel="Dépublier"
                  destructive
                  loading={busy}
                  onConfirm={toggle}
                />
              </>
            ) : (
              <Button size="sm" onClick={toggle} loading={busy} disabled={!pipeline.canPublish}>
                <Globe /> Publier
              </Button>
            )}
            {pipeline.worker.state !== "up" && pipeline.teacherStatus === "GENERATING" && (
              <p className="text-warning-fg flex items-center gap-1.5 text-xs">
                <ServerCog className="size-3.5" /> Démarrez le worker pour que la génération avance.
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
