"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, NotebookPen, Rocket, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RadioCard, RadioGroup } from "@/components/ui/controls";
import { Field, Textarea } from "@/components/ui/input";
import { deName } from "@/lib/format";
import { SOURCES_MAX_CHARS } from "@/lib/teacher-schema";
import type { UploadKind, UploadRule } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";
import type { TeacherDetailView } from "@/server/teachers/view";
import { toast } from "@/stores/toast";
import { ApiError, api } from "./api";
import { UploadSlot } from "./upload-slot";
import { VoiceLibrary } from "./voice-library";
import { WizardStepList } from "./wizard";

// Setting up a historical figure: a reference portrait (no photo of the
// person exists), a synthetic voice from the library, manners generated from
// the biographical sources or written by the admin, optional course material.

type StepId = "portrait" | "voix" | "manieres" | "supports" | "recapitulatif";
type MannerMode = "generer" | "rediger";

const STEPS: { id: StepId; label: string; optional?: boolean }[] = [
  { id: "portrait", label: "Portrait" },
  { id: "voix", label: "Voix" },
  { id: "manieres", label: "Manières" },
  { id: "supports", label: "Supports", optional: true },
  { id: "recapitulatif", label: "Récapitulatif" },
];

const isStep = (v: string | null): v is StepId => STEPS.some((s) => s.id === v);

export function HistoricalWizard({
  view,
  rules,
}: {
  view: TeacherDetailView;
  rules: Record<UploadKind, UploadRule>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("etape");
  const step: StepId = isStep(requested) ? requested : "portrait";
  const index = STEPS.findIndex((s) => s.id === step);
  const teacherId = view.teacher.id;
  const mode: MannerMode =
    params.get("manieres") === "rediger" || (params.get("manieres") === null && view.manners.hasManual)
      ? "rediger"
      : "generer";

  const filesOf = (kind: UploadKind) => view.files.filter((f) => f.kind === kind);
  const has = (kind: UploadKind) => filesOf(kind).length > 0;
  const hasSources = Boolean(view.teacher.bio || view.teacher.sources);

  const done: Record<StepId, boolean> = {
    portrait: has("REFERENCE_PORTRAIT"),
    voix: view.voice !== null,
    manieres: mode === "generer" ? hasSources : view.manners.activeVersion !== null,
    supports: has("COURSE_MATERIAL"),
    recapitulatif: view.jobs.length > 0,
  };

  const go = (id: StepId, extra?: Record<string, string>) => {
    const query = new URLSearchParams(params.toString());
    query.set("etape", id);
    for (const [k, v] of Object.entries(extra ?? {})) query.set(k, v);
    router.push(`${pathname}?${query.toString()}`, { scroll: false });
  };
  const next = () => index < STEPS.length - 1 && go(STEPS[index + 1].id);
  const prev = () => index > 0 && go(STEPS[index - 1].id);

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <WizardStepList steps={STEPS} current={step} done={done} onGo={(id) => go(id)} />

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

            {step === "portrait" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Un portrait peint, une gravure, une statue ou un buste, de face et bien éclairé : l&apos;avatar
                  en reprend les traits. Utilisez une image libre de droits (domaine public ou licence adaptée).
                </p>
                <UploadSlot
                  teacherId={teacherId}
                  rule={rules.REFERENCE_PORTRAIT}
                  files={filesOf("REFERENCE_PORTRAIT")}
                  lockedReason={null}
                />
              </>
            )}

            {step === "voix" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Aucun enregistrement {deName(view.teacher.displayName)} n&apos;existe : choisissez une voix de synthèse
                  qui lui convient. Chaque phrase prononcée reste marquée comme générée par IA.
                </p>
                <VoiceLibrary teacherId={teacherId} onChosen={() => router.refresh()} />
              </>
            )}

            {step === "manieres" && (
              <MannersStep view={view} mode={mode} onMode={(m) => go("manieres", { manieres: m })} />
            )}

            {step === "supports" && (
              <>
                <p className="text-fg-muted mb-5 text-sm">
                  Cours, fiches, extraits d&apos;œuvres : le personnage s&apos;appuiera dessus pour répondre et citer
                  ses sources.
                </p>
                <UploadSlot
                  teacherId={teacherId}
                  rule={rules.COURSE_MATERIAL}
                  files={filesOf("COURSE_MATERIAL")}
                  lockedReason={null}
                />
              </>
            )}

            {step === "recapitulatif" && <Summary view={view} mode={mode} rules={rules} onGo={(id) => go(id)} />}
          </motion.section>
        </AnimatePresence>

        {step !== "recapitulatif" && (
          <div className="mt-6 flex items-center justify-between">
            <Button variant="ghost" onClick={prev} disabled={index === 0}>
              <ArrowLeft /> Précédent
            </Button>
            <Button onClick={next}>
              {STEPS[index].optional && !done[step] ? "Passer cette étape" : "Étape suivante"} <ArrowRight />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function MannersStep({
  view,
  mode,
  onMode,
}: {
  view: TeacherDetailView;
  mode: MannerMode;
  onMode: (mode: MannerMode) => void;
}) {
  const router = useRouter();
  const [sources, setSources] = React.useState(view.teacher.sources ?? "");
  const [saving, setSaving] = React.useState(false);
  const dirty = sources !== (view.teacher.sources ?? "");

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/admin/teachers/${view.teacher.id}`, { method: "PATCH", json: { sources: sources || null } });
      toast.success("Sources enregistrées");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-fg-muted text-sm">
        Façon de parler, gestes, tempérament : l&apos;IA peut les rédiger à partir des sources biographiques, ou
        vous pouvez les écrire vous-même. Dans les deux cas, vous relisez et validez le profil avant la publication.
      </p>
      <RadioGroup value={mode} onValueChange={(v) => onMode(v as MannerMode)} aria-label="Origine des manières">
        <RadioCard
          value="generer"
          icon={<Sparkles className="size-4" />}
          title="Générées à partir des sources (recommandé)"
          description="Un brouillon est rédigé pendant la génération de l'avatar ; vous le corrigez ensuite."
        />
        <RadioCard
          value="rediger"
          icon={<NotebookPen className="size-4" />}
          title="Rédigées par vous"
          description="Vous remplissez le profil dans l'éditeur de manières ; la génération ne crée que l'avatar."
        />
      </RadioGroup>

      {mode === "generer" ? (
        <Field
          label="Sources biographiques"
          hint={
            <>
              Faits, œuvres, caractère, façon d&apos;enseigner, citations attestées entre « ». Jamais montré aux
              élèves.{" "}
              <span className="tabular-nums">
                {sources.length.toLocaleString("fr-FR")} / {SOURCES_MAX_CHARS.toLocaleString("fr-FR")}
              </span>
            </>
          }
          error={sources.length > SOURCES_MAX_CHARS ? "20 000 caractères maximum" : undefined}
          aside={
            <Button size="sm" variant="secondary" onClick={save} loading={saving} disabled={!dirty || sources.length > SOURCES_MAX_CHARS}>
              Enregistrer
            </Button>
          }
        >
          {(p) => (
            <Textarea
              {...p}
              rows={10}
              value={sources}
              onChange={(e) => setSources(e.target.value)}
              placeholder="Ex. : Mathématicien et philosophe né à Samos vers 570 av. J.-C., fondateur d'une école à Crotone…"
            />
          )}
        </Field>
      ) : (
        <div className="border-line bg-surface flex flex-col gap-3 rounded-xl border p-4 text-[13px] shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <span className="text-fg-muted">
            {view.manners.activeVersion !== null
              ? `Profil validé : version ${view.manners.activeVersion}.`
              : view.manners.versions > 0
                ? "Un brouillon existe : terminez-le et validez-le dans l'éditeur."
                : "Aucun profil pour l'instant : l'éditeur part de valeurs par défaut réalistes."}
          </span>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/admin/professeurs/${view.teacher.id}/manieres`}>Ouvrir l&apos;éditeur de manières</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function Summary({
  view,
  mode,
  rules,
  onGo,
}: {
  view: TeacherDetailView;
  mode: MannerMode;
  rules: Record<UploadKind, UploadRule>;
  onGo: (id: StepId) => void;
}) {
  const router = useRouter();
  const [launching, setLaunching] = React.useState(false);
  const [problems, setProblems] = React.useState<string[]>([]);
  const count = (kind: UploadKind) => view.files.filter((f) => f.kind === kind).length;
  const hasSources = Boolean(view.teacher.bio || view.teacher.sources);

  // ok: done; later: needed before publishing, not to generate; missing: blocks generation; none: optional.
  type RowState = "ok" | "later" | "missing" | "none";
  const rows: { label: string; state: RowState; detail: string; step: StepId }[] = [
    {
      label: rules.REFERENCE_PORTRAIT.label,
      state: count("REFERENCE_PORTRAIT") > 0 ? "ok" : "missing",
      detail: count("REFERENCE_PORTRAIT") ? "Reçu" : "Manquant",
      step: "portrait",
    },
    {
      label: "Voix",
      state: view.voice ? "ok" : "later",
      detail: view.voice ? "Choisie dans la bibliothèque" : "À choisir avant la publication",
      step: "voix",
    },
    mode === "generer"
      ? {
          label: "Manières",
          state: hasSources ? "ok" : "missing",
          detail: hasSources
            ? "Générées à partir de la présentation et des sources"
            : "Ajoutez des sources biographiques pour les générer",
          step: "manieres",
        }
      : {
          label: "Manières",
          state: view.manners.activeVersion !== null ? "ok" : "later",
          detail:
            view.manners.activeVersion !== null
              ? `Rédigées par vous (version ${view.manners.activeVersion} validée)`
              : "Rédigées par vous : à valider dans l'éditeur avant la publication",
          step: "manieres",
        },
    {
      label: "Supports de cours",
      state: count("COURSE_MATERIAL") > 0 ? "ok" : "none",
      detail: count("COURSE_MATERIAL") ? `${count("COURSE_MATERIAL")} document(s)` : "Aucun",
      step: "supports",
    },
  ];
  const ready = rows.every((r) => r.state !== "missing");
  const running = view.readiness.runningJobs > 0;

  const launch = async () => {
    setLaunching(true);
    setProblems([]);
    try {
      await api(`/api/admin/teachers/${view.teacher.id}/generation`, {
        method: "POST",
        json: { manners: mode === "generer" ? "generate" : "manual" },
      });
      toast.success("Génération lancée", { description: "Les traitements sont en file d'attente." });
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
        Vérifiez les éléments, puis lancez la création de l&apos;avatar{mode === "generer" ? " et des manières" : ""}.
      </p>
      <ul className="border-line bg-surface divide-line divide-y rounded-xl border shadow-xs">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 px-4 py-3">
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full",
                r.state === "ok" && "bg-success text-white",
                r.state === "later" && "bg-warning-soft text-warning-fg",
                r.state === "missing" && "bg-danger-soft text-danger-fg",
                r.state === "none" && "bg-surface-3 text-fg-muted",
              )}
            >
              {r.state === "ok" ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium">{r.label}</div>
              <div className="text-fg-muted text-xs">{r.detail}</div>
            </div>
            {r.state !== "ok" && (
              <Button variant="ghost" size="sm" onClick={() => onGo(r.step)}>
                Compléter
              </Button>
            )}
          </li>
        ))}
      </ul>

      {problems.length > 0 && (
        <div role="alert" className="border-danger/25 bg-danger-soft text-danger-fg rounded-xl border p-4 text-[13px]">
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
        <p className="text-fg-muted text-right text-xs">Complétez les éléments obligatoires pour lancer la génération.</p>
      )}
    </div>
  );
}
