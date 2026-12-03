"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BookText, Mic, Pencil, ShieldCheck, ShieldOff, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/display";
import { Checkbox } from "@/components/ui/controls";
import { Field, Input, Label } from "@/components/ui/input";
import { Dialog } from "@/components/ui/overlay";
import { WithdrawConsentDialog } from "@/features/teachers/withdraw-dialog";
import { formatDate, formatDateTime } from "@/lib/format";
import { AUDIT_ACTION, FILE_KIND, TEACHER_KIND, TEACHER_STATUS, auditTone } from "@/lib/labels";
import { formatJoinCode } from "@/lib/join-code";
import { lifeSpan } from "@/lib/years";
import type { TeacherDetailView } from "@/server/teachers/view";
import { toast } from "@/stores/toast";
import { api } from "./api";
import { ConsentSummary } from "./consent-step";
import { HistoricalIdentityForm } from "./historical-form";
import { TeacherIdentityForm } from "./teacher-form";
import { PipelineCard, PublicationCard, usePipeline } from "./pipeline-card";
import { FileRow } from "./upload-slot";
import { VoiceLibrary } from "./voice-library";

type ClassOption = { id: string; name: string; level: string; joinCode: string };

export const TONE_DOT: Record<string, string> = {
  neutral: "bg-fg-subtle",
  cobalt: "bg-cobalt",
  ember: "bg-ember",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  inverse: "bg-inverse",
};

export function TeacherDetail({
  view,
  schoolClasses,
}: {
  view: TeacherDetailView;
  schoolClasses: ClassOption[];
}) {
  const t = view.teacher;
  const pipeline = usePipeline(t.id, view.pipeline);
  const status = TEACHER_STATUS[t.status];
  const withdrawn = t.status === "CONSENT_WITHDRAWN";
  // Historical figures have no consent, no personal account and no classes:
  // they get a portrait, a library voice and biographical sources instead.
  const historical = t.kind === "HISTORICAL";
  const kinds = Array.from(new Set(view.files.map((f) => f.kind)));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={status?.tone} dot pulse={t.status === "GENERATING"}>
              {status?.label ?? t.status}
            </Badge>
            <Badge tone="neutral">{TEACHER_KIND[t.kind]}</Badge>
            {view.school && <Badge tone="neutral">{view.school.name}</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">
            {t.honorific ? `${t.honorific} ` : ""}
            {t.displayName}
          </h1>
          <p className="text-fg-muted mt-1 text-sm">
            {[
              historical ? [t.era, lifeSpan(t.birthYear, t.deathYear)].filter(Boolean).join(", ") : "",
              t.subjects.join(", "),
              t.levels.join(", "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!withdrawn && <EditIdentity view={view} />}
          {!withdrawn && (
            <Button asChild>
              <Link
                href={`/admin/professeurs/${t.id}/assistant?etape=${
                  historical
                    ? view.jobs.length
                      ? "recapitulatif"
                      : "portrait"
                    : view.activeConsent
                      ? "recapitulatif"
                      : "consentement"
                }`}
              >
                {view.jobs.length ? "Assistant de configuration" : "Continuer la configuration"}{" "}
                <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {withdrawn && (
        <div className="border-danger/25 bg-danger-soft text-danger-fg flex flex-col gap-3 rounded-xl border p-4 text-[13px] sm:flex-row sm:items-center sm:justify-between">
          <span>
            Consentement retiré{t.withdrawnAt ? ` le ${formatDate(t.withdrawnAt)}` : ""}.
            L&apos;avatar, la voix, les manières et toutes les données biométriques ont été
            supprimés.
          </span>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/admin/professeurs/${t.id}/assistant?etape=consentement`}>
              Nouveau consentement
            </Link>
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {!historical && (
            <Card>
              <CardHeader
                icon={<ShieldCheck />}
                title="Consentement"
                description="Preuve signée et autorisations accordées."
                action={
                  view.activeConsent ? (
                    <WithdrawConsentDialog teacherId={t.id} teacherName={t.displayName} />
                  ) : null
                }
              />
              <div className="px-5 pb-5">
                {view.activeConsent ? (
                  <ConsentSummary view={view} />
                ) : (
                  <p className="text-fg-muted text-[13px]">
                    Aucun consentement actif. Aucune donnée biométrique ne peut être téléversée, et
                    la génération est refusée.
                  </p>
                )}
                {view.consents.some((c) => c.status === "WITHDRAWN") && (
                  <div className="mt-4">
                    <div className="text-fg-subtle mb-1.5 text-xs font-medium tracking-wide uppercase">
                      Historique
                    </div>
                    <ul className="flex flex-col gap-1 text-[13px]">
                      {view.consents
                        .filter((c) => c.status === "WITHDRAWN")
                        .map((c) => (
                          <li key={c.id} className="text-fg-muted flex items-center gap-2">
                            <ShieldOff className="size-3.5" />
                            Signé le {formatDate(c.signedAt)}, retiré le{" "}
                            {c.withdrawnAt ? formatDate(c.withdrawnAt) : "—"}
                            {c.withdrawalReason ? ` (« ${c.withdrawalReason} »)` : ""}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            </Card>
          )}

          {historical && <SourcesCard view={view} />}

          <Card>
            <CardHeader
              title="Fichiers"
              description="Chiffrés au repos ; chaque consultation est journalisée."
            />
            <div className="flex flex-col gap-5 px-5 pb-5">
              {kinds.length === 0 && <p className="text-fg-muted text-[13px]">Aucun fichier.</p>}
              {kinds.map((kind) => (
                <div key={kind}>
                  <div className="text-fg-subtle mb-2 text-xs font-medium tracking-wide uppercase">
                    {FILE_KIND[kind] ?? kind}
                  </div>
                  <div className="flex flex-col gap-3">
                    {view.files
                      .filter((f) => f.kind === kind)
                      .map((f) => (
                        <FileRow key={f.id} file={f} />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <PipelineCard
            teacherId={t.id}
            pipeline={pipeline}
            historical={historical}
            blockers={
              withdrawn
                ? null
                : [
                    ...(view.readiness.consentOk ? [] : ["Consentement signé manquant."]),
                    ...view.readiness.missingFiles.map(
                      (k) => `Fichier manquant : ${FILE_KIND[k] ?? k}.`,
                    ),
                  ]
            }
          />
        </div>

        <div className="flex flex-col gap-6">
          <PublicationCard teacherId={t.id} pipeline={pipeline} withdrawn={withdrawn} />
          {historical && <VoiceCard view={view} />}
          {!withdrawn && !historical && <ClassesCard view={view} schoolClasses={schoolClasses} />}
          {!withdrawn && !historical && <AccountCard view={view} />}
          <Card>
            <CardHeader title="Journal" description="Dernières actions sur ce professeur." />
            <ol className="flex flex-col gap-3 px-5 pb-5">
              {view.audit.length === 0 && (
                <li className="text-fg-muted text-[13px]">Rien pour l&apos;instant.</li>
              )}
              {view.audit.slice(0, 15).map((a) => (
                <li key={a.id} className="flex gap-2.5 text-[13px]">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[auditTone(a.action)]}`}
                  />
                  <div className="min-w-0">
                    <div className="font-medium">{AUDIT_ACTION[a.action] ?? a.action}</div>
                    <div className="text-fg-subtle text-xs">
                      {a.actorName ?? "Système"} · {formatDateTime(a.createdAt)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="px-5 pb-4">
              <Button asChild variant="link" size="sm">
                <Link href={`/admin/audit?cible=${t.id}`}>Tout le journal</Link>
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function EditIdentity({ view }: { view: TeacherDetailView }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title="Modifier la fiche"
      trigger={
        <Button variant="secondary">
          <Pencil /> Modifier
        </Button>
      }
    >
      {view.teacher.kind === "HISTORICAL" ? (
        <HistoricalIdentityForm teacher={view.teacher} />
      ) : (
        <TeacherIdentityForm teacher={view.teacher} />
      )}
    </Dialog>
  );
}

/** Historical figures: what the students read and what the AI drafts the manners from. */
function SourcesCard({ view }: { view: TeacherDetailView }) {
  const t = view.teacher;
  return (
    <Card>
      <CardHeader
        icon={<BookText />}
        title="Repères biographiques"
        description="La présentation est montrée aux élèves ; les sources ne servent qu'à l'IA."
      />
      <div className="flex flex-col gap-4 px-5 pb-5 text-[13px]">
        <div>
          <div className="text-fg-subtle mb-1 text-xs font-medium tracking-wide uppercase">Présentation</div>
          <p className={t.bio ? "" : "text-fg-muted"}>{t.bio ?? "Aucune présentation."}</p>
        </div>
        <div>
          <div className="text-fg-subtle mb-1 text-xs font-medium tracking-wide uppercase">
            Sources {t.sources ? `(${t.sources.length.toLocaleString("fr-FR")} caractères)` : ""}
          </div>
          <p className={`line-clamp-6 whitespace-pre-line ${t.sources ? "" : "text-fg-muted"}`}>
            {t.sources ?? "Aucune source : les manières ne pourront pas être générées, seulement rédigées à la main."}
          </p>
        </div>
      </div>
    </Card>
  );
}

/** Historical figures: the library voice the avatar speaks with. */
function VoiceCard({ view }: { view: TeacherDetailView }) {
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = React.useState(false);
  return (
    <Card>
      <CardHeader
        icon={<Mic />}
        title="Voix"
        description={view.voice ? "Voix de synthèse choisie dans la bibliothèque." : "Aucune voix choisie : nécessaire pour publier."}
        action={
          <Dialog
            open={open}
            onOpenChange={(o) => {
              setOpen(o);
              if (!o) router.refresh();
            }}
            size="lg"
            title="Bibliothèque de voix"
            description="Écoutez, puis choisissez la voix du personnage."
            trigger={
              <Button variant="secondary" size="sm">
                {view.voice ? "Changer" : "Choisir"}
              </Button>
            }
          >
            <VoiceLibrary
              teacherId={view.teacher.id}
              // The publication checklist reads the pipeline query: the voice is one of its checks.
              onChosen={() => client.invalidateQueries({ queryKey: ["pipeline", view.teacher.id] })}
            />
          </Dialog>
        }
      />
      {view.voice && (
        <div className="text-fg-muted px-5 pb-5 text-[13px]">
          Identifiant <span className="text-fg font-mono text-xs">{view.voice.voiceId}</span> chez « {view.voice.provider} »,
          choisie le {formatDate(view.voice.chosenAt)}.
        </div>
      )}
    </Card>
  );
}

function ClassesCard({
  view,
  schoolClasses,
}: {
  view: TeacherDetailView;
  schoolClasses: ClassOption[];
}) {
  const router = useRouter();
  const initial = React.useMemo(() => view.classes.map((c) => c.id), [view.classes]);
  const [selected, setSelected] = React.useState<string[]>(initial);
  const [saving, setSaving] = React.useState(false);
  const dirty = selected.length !== initial.length || selected.some((id) => !initial.includes(id));

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/admin/teachers/${view.teacher.id}/classes`, {
        method: "PUT",
        json: { classroomIds: selected },
      });
      toast.success("Classes enregistrées");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Classes"
        description="Les élèves de ces classes verront cet avatar dans « Mes professeurs »."
      />
      <div className="flex flex-col gap-2.5 px-5 pb-5">
        {schoolClasses.length === 0 && (
          <EmptyState
            className="py-6"
            title="Aucune classe"
            description={
              <Link href="/admin/etablissements" className="underline">
                Créer une classe
              </Link>
            }
          />
        )}
        {schoolClasses.map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <Checkbox
              id={`class-${c.id}`}
              checked={selected.includes(c.id)}
              onCheckedChange={(v) =>
                setSelected((s) => (v ? [...s, c.id] : s.filter((x) => x !== c.id)))
              }
            />
            <Label htmlFor={`class-${c.id}`} className="flex-1 font-normal">
              {c.name} <span className="text-fg-subtle">· {c.level}</span>
            </Label>
            <code className="text-fg-subtle text-[11px]">{formatJoinCode(c.joinCode)}</code>
          </div>
        ))}
        {schoolClasses.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            className="mt-1 self-start"
            disabled={!dirty}
            loading={saving}
            onClick={save}
          >
            Enregistrer
          </Button>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ view }: { view: TeacherDetailView }) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  if (view.account) {
    return (
      <Card>
        <CardHeader title="Compte du professeur" />
        <p className="text-fg-muted px-5 pb-5 text-[13px]">
          Connecté avec <span className="text-fg font-medium">{view.account.email}</span>. Le
          professeur peut consulter son avatar et retirer lui-même son consentement.
        </p>
      </Card>
    );
  }

  const invite = async () => {
    setBusy(true);
    try {
      await api("/api/admin/users", {
        method: "POST",
        json: {
          name: view.teacher.displayName,
          email,
          role: "TEACHER",
          schoolId: view.teacher.schoolId,
          teacherId: view.teacher.id,
        },
      });
      toast.success("Compte créé", {
        description: "Le professeur a reçu un e-mail pour choisir son mot de passe.",
      });
      setEmail("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Création impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        icon={<UserPlus />}
        title="Compte du professeur"
        description="Facultatif : lui permet de voir son avatar et de retirer son consentement lui-même."
      />
      <div className="flex flex-col gap-3 px-5 pb-5">
        <Field label="E-mail du professeur">
          {(p) => (
            <Input
              {...p}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value.trim())}
            />
          )}
        </Field>
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={invite}
          loading={busy}
          disabled={!email}
        >
          Créer le compte
        </Button>
      </div>
    </Card>
  );
}
