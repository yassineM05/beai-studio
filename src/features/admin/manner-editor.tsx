"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, type FieldPath, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, ArrowLeft, Check, History, Lock, RotateCcw, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, MockBadge } from "@/components/ui/display";
import { Chip, Slider } from "@/components/ui/controls";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/overlay";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  ADDRESS_FORMS,
  EMPHASIS_STYLES,
  EXPLANATION_STRUCTURES,
  HABIT_FREQUENCIES,
  HANDS,
  INTONATIONS,
  MOVEMENTS,
  NEUTRAL_EXPRESSIONS,
  POSTURES,
  RESTING_HANDS,
  THINKING_GAZE,
  validMannerProfileSchema,
  type MannerProfile,
} from "@/lib/ai/manner-profile";
import { formatDateTime } from "@/lib/format";
import { MANNER_SOURCE, MANNER_STATUS } from "@/lib/labels";
import type { MannerEditorView, MannerVersionDto } from "@/server/manners/service";
import { toast } from "@/stores/toast";
import { api } from "./api";
import { TutorPreview } from "./tutor-preview";

type Form = MannerProfile;
type Name = FieldPath<Form>;

const L: Record<string, string> = {
  flat: "Monotone",
  moderate: "Modérée",
  expressive: "Expressive",
  volume: "Volume",
  pitch: "Hauteur",
  slowdown: "Ralentissement",
  pause: "Pause",
  repetition: "Répétition",
  neutral: "Neutre",
  slight_smile: "Léger sourire",
  serious: "Sérieuse",
  attentive: "Attentive",
  up: "Vers le haut",
  side: "Sur le côté",
  down: "Vers le bas",
  left: "Gauche",
  right: "Droite",
  both: "Les deux",
  by_sides: "Le long du corps",
  clasped_front: "Jointes devant",
  on_desk: "Sur le bureau",
  holding_marker: "Tient un feutre",
  in_pockets: "Dans les poches",
  upright: "Droite",
  relaxed: "Détendue",
  leaning_forward: "Penchée en avant",
  stationary: "Reste en place",
  paces: "Fait les cent pas",
  moves_to_board: "Va au tableau",
  example_first: "L'exemple d'abord",
  rule_first: "La règle d'abord",
  question_led: "Par questions",
  step_by_step: "Pas à pas",
  rare: "Rarement",
  sometimes: "Parfois",
  often: "Souvent",
  tu: "Tutoie",
  vous: "Vouvoie",
};

const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: L[v] ?? v }));

function errorAt(errors: FieldErrors<Form>, name: string): string | undefined {
  let node: unknown = errors;
  for (const key of name.split(".")) node = (node as Record<string, unknown> | undefined)?.[key];
  return (node as { message?: string } | undefined)?.message;
}

type Ctx = { form: ReturnType<typeof useForm<Form>>; disabled: boolean };
const FormCtx = React.createContext<Ctx | null>(null);
const useCtx = () => React.useContext(FormCtx) as Ctx;

function NumberField({
  name,
  label,
  hint,
  min,
  max,
  step = 1,
  unit,
}: {
  name: Name;
  label: string;
  hint?: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  const { form, disabled } = useCtx();
  return (
    <Field
      label={label}
      hint={hint ?? `${min} à ${max}${unit ? ` ${unit}` : ""}`}
      error={errorAt(form.formState.errors, name)}
    >
      {(p) => (
        <Input
          {...p}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          {...form.register(name, { valueAsNumber: true })}
        />
      )}
    </Field>
  );
}

function SliderField({
  name,
  label,
  min = 0,
  max = 10,
  step = 1,
  percent,
  hint,
}: {
  name: Name;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  percent?: boolean;
  hint?: string;
}) {
  const { form, disabled } = useCtx();
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => {
        const v = Number(field.value);
        return (
          <Field
            label={label}
            hint={hint}
            error={errorAt(form.formState.errors, name)}
            aside={
              <span className="text-fg-muted text-xs tabular-nums">
                {percent ? `${Math.round(v * 100)} %` : v}
              </span>
            }
          >
            {(p) => (
              <Slider
                id={p.id}
                aria-label={label}
                min={min}
                max={max}
                step={step}
                disabled={disabled}
                value={[v]}
                onValueChange={([x]) => field.onChange(x)}
              />
            )}
          </Field>
        );
      }}
    />
  );
}

function SelectField({
  name,
  label,
  values,
}: {
  name: Name;
  label: string;
  values: readonly string[];
}) {
  const { form, disabled } = useCtx();
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Field label={label} error={errorAt(form.formState.errors, name)}>
          {(p) =>
            disabled ? (
              <Input
                {...p}
                disabled
                value={L[String(field.value)] ?? String(field.value)}
                readOnly
              />
            ) : (
              <Select
                {...p}
                value={String(field.value)}
                onValueChange={field.onChange}
                options={opts(values)}
              />
            )
          }
        </Field>
      )}
    />
  );
}

function PhraseList({
  name,
  label,
  max,
  placeholder,
}: {
  name: Name;
  label: string;
  max: number;
  placeholder: string;
}) {
  const { form, disabled } = useCtx();
  const [draft, setDraft] = React.useState("");
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => {
        const list = (field.value as string[]) ?? [];
        const add = () => {
          const v = draft.trim();
          if (!v || list.includes(v) || list.length >= max) return;
          field.onChange([...list, v]);
          setDraft("");
        };
        return (
          <Field
            label={label}
            hint={`${list.length}/${max}`}
            error={errorAt(form.formState.errors, name)}
          >
            {(p) => (
              <div className="flex flex-col gap-2">
                {list.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {list.map((phrase) => (
                      <li
                        key={phrase}
                        className="bg-surface-2 border-line inline-flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2.5 text-[13px]"
                      >
                        {phrase}
                        {!disabled && (
                          <button
                            type="button"
                            aria-label={`Retirer « ${phrase} »`}
                            className="text-fg-subtle hover:text-fg rounded-full p-0.5"
                            onClick={() => field.onChange(list.filter((x) => x !== phrase))}
                          >
                            <X className="size-3" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {!disabled && list.length < max && (
                  <div className="flex gap-2">
                    <Input
                      {...p}
                      value={draft}
                      maxLength={80}
                      placeholder={placeholder}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          add();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={add}
                      disabled={!draft.trim()}
                    >
                      Ajouter
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Field>
        );
      }}
    />
  );
}

function MultiChips({
  name,
  label,
  values,
}: {
  name: Name;
  label: string;
  values: readonly string[];
}) {
  const { form, disabled } = useCtx();
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => {
        const list = (field.value as string[]) ?? [];
        return (
          <Field label={label} error={errorAt(form.formState.errors, name)}>
            {() => (
              <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
                {values.map((v) => (
                  <Chip
                    key={v}
                    selected={list.includes(v)}
                    onClick={
                      disabled
                        ? undefined
                        : () =>
                            field.onChange(
                              list.includes(v) ? list.filter((x) => x !== v) : [...list, v],
                            )
                    }
                  >
                    {L[v] ?? v}
                  </Chip>
                ))}
              </div>
            )}
          </Field>
        );
      }}
    />
  );
}

const grid = "grid gap-4 sm:grid-cols-2";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-fg-subtle text-xs font-medium tracking-wide uppercase">{title}</h3>
      {children}
    </section>
  );
}

function GestureMix() {
  const { form, disabled } = useCtx();
  const t = form.watch("body.gestureTypes");
  const sum = t.rhythmic + t.deictic + t.iconic + t.metaphoric;
  const normalize = () => {
    if (sum <= 0) return;
    for (const k of ["rhythmic", "deictic", "iconic", "metaphoric"] as const) {
      form.setValue(`body.gestureTypes.${k}`, Math.round((t[k] / sum) * 100) / 100, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  };
  return (
    <Section title="Familles de gestes">
      <div className={grid}>
        <SliderField
          name="body.gestureTypes.rhythmic"
          label="Rythmiques (battements)"
          max={1}
          step={0.05}
          percent
        />
        <SliderField
          name="body.gestureTypes.deictic"
          label="Déictiques (montrer)"
          max={1}
          step={0.05}
          percent
        />
        <SliderField
          name="body.gestureTypes.iconic"
          label="Iconiques (dessiner l'objet)"
          max={1}
          step={0.05}
          percent
        />
        <SliderField
          name="body.gestureTypes.metaphoric"
          label="Métaphoriques (idées)"
          max={1}
          step={0.05}
          percent
        />
      </div>
      <div className="flex items-center gap-3 text-xs">
        <span className={Math.abs(sum - 1) > 0.05 ? "text-danger-fg" : "text-fg-subtle"}>
          Total : {Math.round(sum * 100)} %
        </span>
        {!disabled && Math.abs(sum - 1) > 0.005 && (
          <Button type="button" size="xs" variant="secondary" onClick={normalize}>
            Ramener à 100 %
          </Button>
        )}
      </div>
    </Section>
  );
}

const TABS = [
  { value: "audio", label: "Voix" },
  { value: "face", label: "Visage" },
  { value: "body", label: "Corps" },
  { value: "verbal", label: "Discours" },
  { value: "emotion", label: "Tempérament" },
] as const;

function ConfidenceNote({
  version,
  section,
}: {
  version: MannerVersionDto | null;
  section: string;
}) {
  const c = version?.confidence?.[section];
  if (c === undefined || version?.source === "MANUAL") return null;
  const tone = c >= 0.7 ? "success" : c >= 0.4 ? "warning" : "danger";
  return (
    <p className="text-fg-muted flex items-center gap-2 text-xs">
      <Badge size="sm" tone={tone}>
        Confiance {Math.round(c * 100)} %
      </Badge>
      {c < 0.7
        ? "Valeurs peu étayées par les sources : vérifiez-les."
        : "Valeurs tirées des sources."}
    </p>
  );
}

function pickInitial(versions: MannerVersionDto[]): MannerVersionDto | null {
  return (
    versions.find((v) => v.status === "DRAFT") ??
    versions.find((v) => v.status === "ACTIVE") ??
    versions[0] ??
    null
  );
}

export function MannerEditor({ view }: { view: MannerEditorView }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = React.useState<string | null>(
    pickInitial(view.versions)?.id ?? null,
  );
  const selected = view.versions.find((v) => v.id === selectedId) ?? null;
  const [tab, setTab] = React.useState<string>("audio");
  const [busy, setBusy] = React.useState<"save" | "activate" | null>(null);

  const form = useForm<Form>({
    resolver: zodResolver(validMannerProfileSchema),
    defaultValues: selected?.data ?? view.defaults,
    mode: "onChange",
  });
  React.useEffect(() => {
    form.reset(selected?.data ?? view.defaults);
  }, [selected, view.defaults, form]);

  const t = view.teacher;
  const disabled = !view.editable;
  const dirty = form.formState.isDirty;
  const profile = form.watch();

  const save = async (data: Form): Promise<MannerVersionDto | null> => {
    try {
      const { version } = await api<{ version: MannerVersionDto }>(
        `/api/admin/teachers/${t.id}/manners`,
        {
          method: "PUT",
          json: { baseId: selected?.id ?? null, data },
        },
      );
      return version;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
      return null;
    }
  };

  const onSave = form.handleSubmit(async (data) => {
    setBusy("save");
    const version = await save(data);
    setBusy(null);
    if (!version) return;
    toast.success(`Brouillon v${version.version} enregistré`);
    setSelectedId(version.id);
    router.refresh();
  });

  const onActivate = form.handleSubmit(async (data) => {
    setBusy("activate");
    let target = selected;
    if (dirty || !target || target.status === "ACTIVE") {
      if (!dirty && target?.status === "ACTIVE") {
        setBusy(null);
        return;
      }
      target = await save(data);
    }
    if (!target) {
      setBusy(null);
      return;
    }
    try {
      const { version } = await api<{ version: MannerVersionDto }>(
        `/api/admin/teachers/${t.id}/manners/${target.id}/activate`,
        { method: "POST" },
      );
      toast.success(`Version ${version.version} validée`, {
        description: "L'avatar parle et bouge désormais selon ce profil.",
      });
      setSelectedId(version.id);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Validation impossible");
    } finally {
      setBusy(null);
    }
  });

  const tabErrors = (section: string) =>
    Boolean((form.formState.errors as Record<string, unknown>)[section]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/admin/professeurs/${t.id}`}
          className="text-fg-muted hover:text-fg mb-2 inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-4" /> {t.honorific ? `${t.honorific} ` : ""}
          {t.displayName}
        </Link>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Profil de manières</h1>
        <p className="text-fg-muted max-w-2xl text-sm">
          Comment l&apos;avatar parle, regarde et bouge. Les réponses de l&apos;IA sont plafonnées à
          ces plages : un professeur calme ne fera pas de grands gestes, même si le modèle en
          propose.
        </p>
      </div>

      {view.blocked && (
        <div className="border-warning/40 bg-warning-soft text-warning-fg flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px]">
          <Lock className="size-4 shrink-0" /> Lecture seule : {view.blocked}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader
              icon={<History />}
              title="Versions"
              description="Une seule version validée à la fois ; les précédentes sont archivées."
            />
            <div className="px-5 pb-5">
              {view.versions.length === 0 ? (
                <p className="text-fg-muted text-[13px]">
                  Aucun profil pour l&apos;instant. Le formulaire part de valeurs par défaut
                  réalistes : ajustez-les puis enregistrez (ou lancez la génération pour un
                  brouillon extrait automatiquement).
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {view.versions.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(v.id)}
                        aria-current={v.id === selectedId}
                        className="border-line hover:border-line-strong aria-[current=true]:border-cobalt aria-[current=true]:bg-cobalt-soft/40 flex w-full flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px]"
                      >
                        <span className="font-semibold tabular-nums">v{v.version}</span>
                        <Badge size="sm" tone={MANNER_STATUS[v.status]?.tone}>
                          {MANNER_STATUS[v.status]?.label ?? v.status}
                        </Badge>
                        <span className="text-fg-muted min-w-0 flex-1 truncate">
                          {MANNER_SOURCE[v.source] ?? v.source}
                        </span>
                        {v.provider?.startsWith("mock") && <MockBadge />}
                        <span className="text-fg-subtle text-xs">
                          {formatDateTime(v.updatedAt)}
                          {v.updatedBy ? ` · ${v.updatedBy}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {selected && selected.warnings.length > 0 && (
                <ul className="border-warning/30 bg-warning-soft/60 text-warning-fg mt-3 flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs">
                  {selected.warnings.map((w) => (
                    <li key={w} className="flex gap-1.5">
                      <AlertTriangle className="mt-px size-3 shrink-0" /> {w}
                    </li>
                  ))}
                </ul>
              )}
              {selected && !selected.valid && (
                <p className="text-danger-fg mt-3 text-xs">
                  Les données de cette version ne respectent plus le format actuel : le formulaire
                  affiche les valeurs par défaut.
                </p>
              )}
            </div>
          </Card>

          <FormCtx.Provider value={{ form, disabled }}>
            <Card>
              <form onSubmit={onSave} className="flex flex-col">
                <div className="px-5 pt-4">
                  <Tabs
                    value={tab}
                    onValueChange={setTab}
                    items={TABS.map((x) => ({
                      value: x.value,
                      label: tabErrors(x.value) ? `${x.label} •` : x.label,
                    }))}
                  >
                    <TabsContent value="audio" className="flex flex-col gap-6 py-5">
                      <ConfidenceNote version={selected} section="audio" />
                      <div className={grid}>
                        <NumberField
                          name="audio.speechRateWpm"
                          label="Débit"
                          min={80}
                          max={220}
                          unit="mots/min"
                        />
                        <SelectField
                          name="audio.intonation"
                          label="Intonation"
                          values={INTONATIONS}
                        />
                        <NumberField
                          name="audio.pitch.meanHz"
                          label="Hauteur moyenne"
                          min={60}
                          max={400}
                          unit="Hz"
                        />
                        <NumberField
                          name="audio.pitch.rangeSemitones"
                          label="Écart de hauteur"
                          min={0}
                          max={24}
                          step={0.5}
                          unit="demi-tons"
                        />
                        <NumberField
                          name="audio.pauses.perMinute"
                          label="Pauses par minute"
                          min={0}
                          max={40}
                        />
                        <NumberField
                          name="audio.pauses.meanDurationMs"
                          label="Durée des pauses"
                          min={100}
                          max={3000}
                          step={50}
                          unit="ms"
                        />
                        <SliderField name="audio.energy" label="Énergie de la voix" />
                        <NumberField
                          name="audio.fillerWords.perMinute"
                          label="Mots de remplissage / min"
                          min={0}
                          max={20}
                          step={0.5}
                        />
                      </div>
                      <PhraseList
                        name="audio.fillerWords.words"
                        label="Mots de remplissage"
                        max={10}
                        placeholder="donc, euh, alors…"
                      />
                      <MultiChips
                        name="audio.emphasisStyles"
                        label="Façons d'insister"
                        values={EMPHASIS_STYLES}
                      />
                    </TabsContent>

                    <TabsContent value="face" className="flex flex-col gap-6 py-5">
                      <ConfidenceNote version={selected} section="face" />
                      <div className={grid}>
                        <NumberField
                          name="face.blink.perMinute"
                          label="Clignements / min"
                          min={2}
                          max={40}
                        />
                        <NumberField
                          name="face.blink.meanDurationMs"
                          label="Durée d'un clignement"
                          min={80}
                          max={400}
                          step={10}
                          unit="ms"
                        />
                        <NumberField
                          name="face.eyebrowRaisesPerMinute"
                          label="Haussements de sourcils / min"
                          min={0}
                          max={30}
                          step={0.5}
                        />
                        <NumberField
                          name="face.smilesPerMinute"
                          label="Sourires / min"
                          min={0}
                          max={20}
                          step={0.5}
                        />
                        <NumberField
                          name="face.head.nodsPerMinute"
                          label="Hochements de tête / min"
                          min={0}
                          max={30}
                          step={0.5}
                        />
                        <NumberField
                          name="face.head.tiltsPerMinute"
                          label="Inclinaisons de tête / min"
                          min={0}
                          max={20}
                          step={0.5}
                        />
                        <SelectField
                          name="face.neutralExpression"
                          label="Expression au repos"
                          values={NEUTRAL_EXPRESSIONS}
                        />
                        <SelectField
                          name="face.gaze.thinking"
                          label="Regard quand il réfléchit"
                          values={THINKING_GAZE}
                        />
                        <SliderField
                          name="face.gaze.towardStudent"
                          label="Regarde l'élève"
                          max={1}
                          step={0.05}
                          percent
                        />
                        <SliderField
                          name="face.gaze.towardBoard"
                          label="Regarde le tableau"
                          max={1}
                          step={0.05}
                          percent
                        />
                      </div>
                    </TabsContent>

                    <TabsContent value="body" className="flex flex-col gap-6 py-5">
                      <ConfidenceNote version={selected} section="body" />
                      <Section title="Gestes">
                        <div className={grid}>
                          <NumberField
                            name="body.gesturesPerMinute"
                            label="Gestes par minute"
                            min={0}
                            max={40}
                            step={0.5}
                            hint="0 = ne bouge pas les mains en parlant"
                          />
                          <SelectField
                            name="body.dominantHand"
                            label="Main dominante"
                            values={HANDS}
                          />
                          <SliderField
                            name="body.amplitude.min"
                            label="Amplitude minimale"
                            max={1}
                            step={0.05}
                            percent
                          />
                          <SliderField
                            name="body.amplitude.max"
                            label="Amplitude maximale"
                            max={1}
                            step={0.05}
                            percent
                            hint="Plafond appliqué aux gestes proposés par l'IA."
                          />
                        </div>
                      </Section>
                      <GestureMix />
                      <Section title="Posture">
                        <div className={grid}>
                          <SelectField
                            name="body.restingHands"
                            label="Mains au repos"
                            values={RESTING_HANDS}
                          />
                          <SelectField name="body.posture" label="Posture" values={POSTURES} />
                          <SelectField
                            name="body.movement"
                            label="Déplacements"
                            values={MOVEMENTS}
                          />
                          <NumberField
                            name="body.selfTouchPerMinute"
                            label="Se touche le visage / min"
                            min={0}
                            max={10}
                            step={0.5}
                          />
                          <SliderField
                            name="body.sway"
                            label="Balancement au repos"
                            max={1}
                            step={0.05}
                            percent
                          />
                        </div>
                      </Section>
                    </TabsContent>

                    <TabsContent value="verbal" className="flex flex-col gap-6 py-5">
                      <ConfidenceNote version={selected} section="verbal" />
                      <div className={grid}>
                        <SelectField
                          name="verbal.address"
                          label="S'adresse aux élèves"
                          values={ADDRESS_FORMS}
                        />
                        <SelectField
                          name="verbal.explanationStructure"
                          label="Façon d'expliquer"
                          values={EXPLANATION_STRUCTURES}
                        />
                        <SelectField
                          name="verbal.comprehensionChecks"
                          label="Vérifie la compréhension"
                          values={HABIT_FREQUENCIES}
                        />
                        <SelectField
                          name="verbal.analogies"
                          label="Analogies"
                          values={HABIT_FREQUENCIES}
                        />
                        <SelectField
                          name="verbal.rhetoricalQuestions"
                          label="Questions rhétoriques"
                          values={HABIT_FREQUENCIES}
                        />
                        <SliderField name="verbal.humor" label="Humour" />
                      </div>
                      <PhraseList
                        name="verbal.catchphrases"
                        label="Expressions favorites"
                        max={12}
                        placeholder="« Vous me suivez ? »"
                      />
                      <PhraseList
                        name="verbal.encouragements"
                        label="Encouragements"
                        max={12}
                        placeholder="« Très bonne question. »"
                      />
                    </TabsContent>

                    <TabsContent value="emotion" className="flex flex-col gap-6 py-5">
                      <ConfidenceNote version={selected} section="emotion" />
                      <div className={grid}>
                        <SliderField name="emotion.energy" label="Énergie" />
                        <SliderField name="emotion.enthusiasm" label="Enthousiasme" />
                        <SliderField name="emotion.patience" label="Patience" />
                        <SliderField name="emotion.strictness" label="Exigence" />
                        <SliderField name="emotion.warmth" label="Chaleur" />
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>

                {!disabled && (
                  <div className="border-line bg-surface/90 sticky bottom-0 flex flex-wrap items-center gap-2 rounded-b-2xl border-t px-5 py-3 backdrop-blur">
                    <Button
                      type="submit"
                      variant="secondary"
                      loading={busy === "save"}
                      disabled={!dirty || busy !== null}
                    >
                      <Save /> Enregistrer le brouillon
                    </Button>
                    <Button
                      type="button"
                      onClick={onActivate}
                      loading={busy === "activate"}
                      disabled={busy !== null || (!dirty && selected?.status === "ACTIVE")}
                    >
                      <Check />{" "}
                      {selected?.status === "ARCHIVED" && !dirty
                        ? "Réactiver cette version"
                        : "Valider ce profil"}
                    </Button>
                    {dirty && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => form.reset()}
                        disabled={busy !== null}
                      >
                        <RotateCcw /> Annuler les modifications
                      </Button>
                    )}
                    <span className="text-fg-subtle ml-auto text-xs">
                      {dirty
                        ? selected?.status === "DRAFT"
                          ? `Modifie le brouillon v${selected.version}`
                          : "Crée une nouvelle version"
                        : selected
                          ? `v${selected.version} · ${MANNER_STATUS[selected.status]?.label ?? selected.status}`
                          : "Valeurs par défaut"}
                    </span>
                  </div>
                )}
              </form>
            </Card>
          </FormCtx.Provider>
        </div>

        <div className="xl:sticky xl:top-6 xl:self-start">
          <TutorPreview teacherId={t.id} profile={profile} />
        </div>
      </div>
    </div>
  );
}
