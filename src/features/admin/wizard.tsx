"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Lock, Rocket, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/display";
import { JOB_STATUS, JOB_TYPE } from "@/lib/labels";
import { CONSENT_SCOPE_LABELS } from "@/lib/teacher-schema";
import type { UploadKind, UploadRule } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";
import type { TeacherDetailView } from "@/server/teachers/view";
import { toast } from "@/stores/toast";
import { ApiError, api } from "./api";
import { ConsentStep } from "./consent-step";
import { UploadSlot } from "./upload-slot";
import { VoiceRecorder } from "./voice-recorder";

type StepId = "consentement" | "photos" | "voix" | "video" | "supports" | "recapitulatif";

const STEPS: { id: StepId; label: string; optional?: boolean }[] = [
  { id: "consentement", label: "Consentement" },
  { id: "photos", label: "Photos" },
  { id: "voix", label: "Voix" },
  { id: "video", label: "Vidéo de cours", optional: true },
  { id: "supports", label: "Supports", optional: true },
  { id: "recapitulatif", label: "Récapitulatif" },
];

function isStep(v: string | null): v is StepId {
  return STEPS.some((s) => s.id === v);
}

export function TeacherWizard({
  view,
  rules,
  deleteRawVideo,
}: {
  view: TeacherDetailView;
  rules: Record<UploadKind, UploadRule>;
  deleteRawVideo: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("etape");
  const step: StepId = isStep(requested) ? requested : "consentement";
  const index = STEPS.findIndex((s) => s.id === step);
  const consentOk = view.activeConsent !== null;
  const teacherId = view.teacher.id;

  const filesOf = (kind: UploadKind) => view.files.filter((f) => f.kind === kind);
  const has = (kind: UploadKind) => filesOf(kind).length > 0;

  const done: Record<StepId, boolean> = {
    consentement: consentOk,
    photos: has("FACE_PHOTO") && has("BODY_PHOTO"),
    voix: has("VOICE_SAMPLE"),
    video: has("TEACHING_VIDEO"),
    supports: has("COURSE_MATERIAL"),
    recapitulatif: view.jobs.length > 0,
  };

  const go = (id: StepId) => router.push(`${pathname}?etape=${id}`, { scroll: false });
  const next = () => index < STEPS.length - 1 && go(STEPS[index + 1].id);
  const prev = () => index > 0 && go(STEPS[index - 1].id);

  /** Consent covers this kind? Returns the reason uploads are locked, if any. */
  const lockFor = (kind: UploadKind): string | null => {
    if (!consentOk) return "Enregistrez d'abord le consentement signé.";
    const scope = view.consentScopeForUpload[kind];
    if (scope && !view.activeConsent?.scopes.includes(scope)) {
      return `Le consentement signé n'autorise pas « ${CONSENT_SCOPE_LABELS[scope].label} ».`;
    }
    return null;
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <WizardStepList
        steps={STEPS}
        current={step}
        done={done}
        locked={(i) => i > 0 && i < STEPS.length - 1 && !consentOk}
        onGo={go}
      />

      <div className="min-w-0">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={step}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            aria-labelledby="step-title"
          >
            <h2 id="step-title" className="mb-1 text-lg font-semibold tracking-tight">
              {STEPS[index].label}
            </h2>

            {step === "consentement" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Aucune photo, voix ou vidéo n&apos;est acceptée tant que le consentement signé du
                  professeur n&apos;est pas enregistré.
                </p>
                <ConsentStep view={view} rule={rules.CONSENT_DOCUMENT} onDone={next} />
              </>
            )}

            {step === "photos" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Deux photos nettes, en lumière naturelle, sur fond neutre de préférence.
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  <UploadSlot
                    teacherId={teacherId}
                    rule={rules.FACE_PHOTO}
                    files={filesOf("FACE_PHOTO")}
                    lockedReason={lockFor("FACE_PHOTO")}
                  />
                  <UploadSlot
                    teacherId={teacherId}
                    rule={rules.BODY_PHOTO}
                    files={filesOf("BODY_PHOTO")}
                    lockedReason={lockFor("BODY_PHOTO")}
                  />
                </div>
              </>
            )}

            {step === "voix" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Au moins 30 secondes de voix seule, idéalement 1 à 3 minutes. Téléversez un
                  fichier ou enregistrez directement.
                </p>
                <UploadSlot
                  teacherId={teacherId}
                  rule={rules.VOICE_SAMPLE}
                  files={filesOf("VOICE_SAMPLE")}
                  lockedReason={lockFor("VOICE_SAMPLE")}
                  extra={
                    !has("VOICE_SAMPLE") ? (
                      <VoiceRecorder teacherId={teacherId} rule={rules.VOICE_SAMPLE} />
                    ) : null
                  }
                />
              </>
            )}

            {step === "video" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  3 à 10 minutes du professeur en situation de cours : elle sert à reproduire ses
                  gestes, ses expressions et ses tics de langage.
                  {deleteRawVideo && (
                    <span className="text-fg mt-2 flex items-center gap-1.5">
                      <Trash2 className="size-3.5" /> La vidéo brute est supprimée dès que les
                      manières en ont été extraites.
                    </span>
                  )}
                </p>
                <UploadSlot
                  teacherId={teacherId}
                  rule={rules.TEACHING_VIDEO}
                  files={filesOf("TEACHING_VIDEO")}
                  lockedReason={lockFor("TEACHING_VIDEO")}
                />
              </>
            )}

            {step === "supports" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Cours, fiches, diaporamas : l&apos;avatar s&apos;appuiera dessus pour répondre et
                  citer ses sources.
                </p>
                <UploadSlot
                  teacherId={teacherId}
                  rule={rules.COURSE_MATERIAL}
                  files={filesOf("COURSE_MATERIAL")}
                  lockedReason={lockFor("COURSE_MATERIAL")}
                />
              </>
            )}

            {step === "recapitulatif" && <Summary view={view} rules={rules} onGo={go} />}
          </motion.section>
        </AnimatePresence>

        {step !== "consentement" && step !== "recapitulatif" && (
          <div className="mt-6 flex items-center justify-between">
            <Button variant="ghost" onClick={prev}>
              <ArrowLeft /> Précédent
            </Button>
            <Button onClick={next}>
              {STEPS[index].optional && !done[step] ? "Passer cette étape" : "Étape suivante"}{" "}
              <ArrowRight />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The wizard's step list: a column on wide screens, a scrolling row on phones. */
export function WizardStepList<Id extends string>({
  steps,
  current,
  done,
  locked,
  onGo,
}: {
  steps: { id: Id; label: string; optional?: boolean }[];
  current: Id;
  done: Record<Id, boolean>;
  locked?: (index: number) => boolean;
  onGo: (id: Id) => void;
}) {
  return (
    <nav aria-label="Étapes" className="lg:sticky lg:top-8 lg:self-start">
      <ol className="flex scrollbar-none gap-1 overflow-x-auto lg:flex-col">
        {steps.map((s, i) => {
          const isLocked = locked?.(i) ?? false;
          const isCurrent = s.id === current;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onGo(s.id)}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition-colors",
                  isCurrent ? "bg-surface border-line border font-medium shadow-xs" : "hover:bg-surface-2",
                  !isCurrent && "text-fg-muted",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                    done[s.id]
                      ? "border-success bg-success text-white"
                      : isCurrent
                        ? "border-inverse bg-inverse text-inverse-fg"
                        : "border-line-strong",
                  )}
                >
                  {done[s.id] ? <Check className="size-3.5" /> : isLocked ? <Lock className="size-3" /> : i + 1}
                </span>
                <span className="whitespace-nowrap">
                  {s.label}
                  {s.optional && <span className="text-fg-subtle ml-1 text-xs font-normal">(facultatif)</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Summary({
  view,
  rules,
  onGo,
}: {
  view: TeacherDetailView;
  rules: Record<UploadKind, UploadRule>;
  onGo: (id: StepId) => void;
}) {
  const router = useRouter();
  const [launching, setLaunching] = React.useState(false);
  const [problems, setProblems] = React.useState<string[]>([]);
  const count = (kind: UploadKind) => view.files.filter((f) => f.kind === kind).length;

  const rows: { label: string; ok: boolean; optional?: boolean; detail: string; step: StepId }[] = [
    {
      label: "Consentement signé",
      ok: view.activeConsent !== null,
      detail: view.activeConsent ? `Signé par ${view.activeConsent.signerName}` : "Manquant",
      step: "consentement",
    },
    {
      label: rules.FACE_PHOTO.label,
      ok: count("FACE_PHOTO") > 0,
      detail: count("FACE_PHOTO") ? "Reçue" : "Manquante",
      step: "photos",
    },
    {
      label: rules.BODY_PHOTO.label,
      ok: count("BODY_PHOTO") > 0,
      detail: count("BODY_PHOTO") ? "Reçue" : "Manquante",
      step: "photos",
    },
    {
      label: rules.VOICE_SAMPLE.label,
      ok: count("VOICE_SAMPLE") > 0,
      detail: count("VOICE_SAMPLE") ? "Reçu" : "Manquant",
      step: "voix",
    },
    {
      label: "Vidéo de cours",
      ok: count("TEACHING_VIDEO") > 0,
      optional: true,
      detail: count("TEACHING_VIDEO")
        ? "Reçue"
        : "Non fournie : manières déduites de la voix seule",
      step: "video",
    },
    {
      label: "Supports de cours",
      ok: count("COURSE_MATERIAL") > 0,
      optional: true,
      detail: count("COURSE_MATERIAL") ? `${count("COURSE_MATERIAL")} document(s)` : "Aucun",
      step: "supports",
    },
  ];
  const ready = rows.every((r) => r.ok || r.optional);
  const running = view.readiness.runningJobs > 0;

  const launch = async () => {
    setLaunching(true);
    setProblems([]);
    try {
      await api(`/api/admin/teachers/${view.teacher.id}/generation`, { method: "POST" });
      toast.success("Génération lancée", {
        description: "Les traitements sont en file d'attente.",
      });
      router.push(`/admin/professeurs/${view.teacher.id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) {
        setProblems(e.details.map((d: { message: string }) => d.message));
      } else {
        setProblems([e instanceof Error ? e.message : "Lancement impossible"]);
      }
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-fg-muted text-sm">
        Vérifiez les éléments, puis lancez la création de l&apos;avatar, de la voix et des manières.
      </p>
      <ul className="border-line bg-surface divide-line divide-y rounded-xl border shadow-xs">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 px-4 py-3">
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full",
                r.ok
                  ? "bg-success text-white"
                  : r.optional
                    ? "bg-surface-3 text-fg-muted"
                    : "bg-danger-soft text-danger-fg",
              )}
            >
              {r.ok ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium">{r.label}</div>
              <div className="text-fg-muted text-xs">{r.detail}</div>
            </div>
            {!r.ok && (
              <Button variant="ghost" size="sm" onClick={() => onGo(r.step)}>
                Compléter
              </Button>
            )}
          </li>
        ))}
      </ul>

      {view.jobs.length > 0 && (
        <div className="border-line bg-surface rounded-xl border p-4 shadow-xs">
          <h3 className="mb-2 text-sm font-semibold">Derniers traitements</h3>
          <ul className="flex flex-col gap-1.5">
            {view.jobs.slice(0, 6).map((j) => (
              <li key={j.id} className="flex items-center justify-between text-[13px]">
                <span>{JOB_TYPE[j.type] ?? j.type}</span>
                <Badge size="sm" tone={JOB_STATUS[j.status]?.tone}>
                  {JOB_STATUS[j.status]?.label ?? j.status}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      {problems.length > 0 && (
        <div
          role="alert"
          className="border-danger/25 bg-danger-soft text-danger-fg rounded-xl border p-4 text-[13px]"
        >
          <div className="font-medium">Génération refusée</div>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost">
          <Link href={`/admin/professeurs/${view.teacher.id}`}>Voir la fiche</Link>
        </Button>
        <Button size="lg" onClick={launch} loading={launching} disabled={running || !ready}>
          <Rocket /> {running ? "Génération en cours" : "Lancer la génération"}
        </Button>
      </div>
      {!ready && !running && (
        <p className="text-fg-muted text-right text-xs">
          Complétez les éléments obligatoires pour lancer la génération.
        </p>
      )}
    </div>
  );
}
