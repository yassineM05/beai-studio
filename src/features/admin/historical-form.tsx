"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/overlay";
import { LANGUAGES, LEVELS, SOURCES_MAX_CHARS, SUBJECTS, checkHistoricalFields } from "@/lib/teacher-schema";
import type { TeacherDto } from "@/server/teachers/dto";
import { toast } from "@/stores/toast";
import { ApiError, api } from "./api";
import { ChipGroup } from "./teacher-form";

// Identity of a historical figure: who, when, and the biographical sources the
// AI drafts the manners from. Years are typed as positive numbers with an
// era selector, and stored signed (-570 is 570 BC).

const PLATFORM = "platform";

const yearField = z
  .string()
  .trim()
  .regex(/^\d{0,4}$/, "Année invalide");

const formSchema = z.object({
  scope: z.string().nullable(),
  displayName: z.string().trim().min(2, "Nom trop court").max(80, "80 caractères maximum"),
  era: z.string().trim().min(3, "Précisez l'époque").max(120, "120 caractères maximum"),
  birth: yearField,
  birthBc: z.boolean(),
  death: yearField,
  deathBc: z.boolean(),
  subjects: z.array(z.enum(SUBJECTS)).min(1, "Choisissez au moins une matière").max(5),
  levels: z.array(z.enum(LEVELS)).min(1, "Choisissez au moins un niveau"),
  languages: z.array(z.string()).min(1, "Choisissez au moins une langue"),
  bio: z.string().max(1000, "1 000 caractères maximum"),
  sources: z.string().max(SOURCES_MAX_CHARS, "20 000 caractères maximum"),
});
type FormValues = z.infer<typeof formSchema>;

const signed = (value: string, bc: boolean): number | null => {
  if (!value) return null;
  const n = Number(value);
  return bc ? -n : n;
};

function YearInput({
  label,
  value,
  bc,
  error,
  onValue,
  onBc,
}: {
  label: string;
  value: string;
  bc: boolean;
  error?: string;
  onValue: (v: string) => void;
  onBc: (bc: boolean) => void;
}) {
  return (
    <Field label={label} optional error={error}>
      {(p) => (
        <div className="flex gap-2">
          <Input
            {...p}
            inputMode="numeric"
            placeholder="Année"
            value={value}
            onChange={(e) => onValue(e.target.value)}
            className="w-28"
          />
          <Select
            aria-label={`${label} : avant ou après J.-C.`}
            value={bc ? "bc" : "ad"}
            onValueChange={(v) => onBc(v === "bc")}
            options={[
              { value: "ad", label: "apr. J.-C." },
              { value: "bc", label: "av. J.-C." },
            ]}
          />
        </div>
      )}
    </Field>
  );
}

export function HistoricalIdentityForm({
  teacher,
  schools,
  platform,
}: {
  teacher?: TeacherDto;
  /** Platform admins choose: the whole platform or one school. */
  schools?: { id: string; name: string }[];
  platform?: boolean;
}) {
  const router = useRouter();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      scope: teacher ? (teacher.schoolId ?? PLATFORM) : platform ? PLATFORM : null,
      displayName: teacher?.displayName ?? "",
      era: teacher?.era ?? "",
      birth: teacher?.birthYear != null ? String(Math.abs(teacher.birthYear)) : "",
      birthBc: (teacher?.birthYear ?? 0) < 0,
      death: teacher?.deathYear != null ? String(Math.abs(teacher.deathYear)) : "",
      deathBc: (teacher?.deathYear ?? 0) < 0,
      subjects: (teacher?.subjects ?? []) as FormValues["subjects"],
      levels: (teacher?.levels ?? []) as FormValues["levels"],
      languages: teacher?.languages ?? ["fr"],
      bio: teacher?.bio ?? "",
      sources: teacher?.sources ?? "",
    },
  });
  const errors = form.formState.errors;
  const values = form.watch();

  const onSubmit = form.handleSubmit(async (v) => {
    const birthYear = signed(v.birth, v.birthBc);
    const deathYear = signed(v.death, v.deathBc);
    let invalid = false;
    checkHistoricalFields("HISTORICAL", { era: v.era, birthYear, deathYear }, (path, message) => {
      invalid = true;
      form.setError(path === "deathYear" ? "death" : path === "birthYear" ? "birth" : "era", { message });
    });
    if (invalid) return;
    const payload = {
      displayName: v.displayName,
      era: v.era,
      birthYear,
      deathYear,
      subjects: v.subjects,
      levels: v.levels,
      languages: v.languages,
      bio: v.bio || null,
      sources: v.sources || null,
    };
    try {
      if (teacher) {
        await api(`/api/admin/teachers/${teacher.id}`, { method: "PATCH", json: payload });
        toast.success("Fiche enregistrée");
        router.refresh();
      } else {
        const { teacher: created } = await api<{ teacher: TeacherDto }>("/api/admin/teachers", {
          method: "POST",
          json: {
            ...payload,
            kind: "HISTORICAL",
            honorific: null,
            schoolId: v.scope && v.scope !== PLATFORM ? v.scope : null,
          },
        });
        router.push(`/admin/professeurs/${created.id}/assistant?etape=portrait`);
      }
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) {
        for (const d of e.details as { path?: string; message: string }[]) {
          const key = d.path === "birthYear" ? "birth" : d.path === "deathYear" ? "death" : d.path;
          if (key && key in form.getValues()) form.setError(key as keyof FormValues, { message: d.message });
        }
      }
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {platform && !teacher && schools && (
        <Field
          label="Visible par"
          hint="Une figure de toute la plateforme est proposée à tous les élèves ; sinon, aux seuls élèves de l'établissement."
        >
          {(p) => (
            <Controller
              control={form.control}
              name="scope"
              render={({ field }) => (
                <Select
                  {...p}
                  value={field.value ?? PLATFORM}
                  onValueChange={field.onChange}
                  options={[
                    { value: PLATFORM, label: "Toute la plateforme" },
                    ...schools.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              )}
            />
          )}
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom" error={errors.displayName?.message} hint="Ex. : Pythagore, Marie Curie, Ibn Khaldoun">
          {(p) => <Input {...p} autoComplete="off" {...form.register("displayName")} />}
        </Field>
        <Field
          label="Époque et lieu"
          error={errors.era?.message}
          hint="Montré aux élèves. Ex. : Grèce antique, VIe siècle av. J.-C."
        >
          {(p) => <Input {...p} autoComplete="off" {...form.register("era")} />}
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <YearInput
          label="Naissance"
          value={values.birth}
          bc={values.birthBc}
          error={errors.birth?.message}
          onValue={(v) => form.setValue("birth", v, { shouldDirty: true })}
          onBc={(bc) => form.setValue("birthBc", bc, { shouldDirty: true })}
        />
        <YearInput
          label="Mort"
          value={values.death}
          bc={values.deathBc}
          error={errors.death?.message}
          onValue={(v) => form.setValue("death", v, { shouldDirty: true })}
          onBc={(bc) => form.setValue("deathBc", bc, { shouldDirty: true })}
        />
      </div>

      <Field label="Matières" error={errors.subjects?.message}>
        {() => (
          <Controller
            control={form.control}
            name="subjects"
            render={({ field }) => (
              <ChipGroup
                label="Matières"
                options={SUBJECTS.map((s) => ({ value: s, label: s }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>

      <Field label="Niveaux" error={errors.levels?.message}>
        {() => (
          <Controller
            control={form.control}
            name="levels"
            render={({ field }) => (
              <ChipGroup
                label="Niveaux"
                options={LEVELS.map((l) => ({ value: l, label: l }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>

      <Field label="Langues" error={errors.languages?.message}>
        {() => (
          <Controller
            control={form.control}
            name="languages"
            render={({ field }) => (
              <ChipGroup
                label="Langues"
                options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>

      <Field
        label="Présentation"
        optional
        error={errors.bio?.message}
        hint="Quelques lignes que les élèves verront sur la carte du personnage."
      >
        {(p) => <Textarea {...p} rows={3} {...form.register("bio")} />}
      </Field>

      <Field
        label="Sources biographiques"
        optional
        error={errors.sources?.message}
        hint={
          <>
            Faits, œuvres, caractère, façon d&apos;enseigner, citations attestées entre « » : l&apos;IA
            en tire les manières et le style de l&apos;époque. Jamais montré aux élèves.{" "}
            <span className="tabular-nums">
              {values.sources.length.toLocaleString("fr-FR")} / {SOURCES_MAX_CHARS.toLocaleString("fr-FR")}
            </span>
          </>
        }
      >
        {(p) => <Textarea {...p} rows={8} {...form.register("sources")} />}
      </Field>

      <div className="flex justify-end">
        <Button type="submit" loading={form.formState.isSubmitting}>
          {teacher ? "Enregistrer" : "Créer et continuer"}
        </Button>
      </div>
    </form>
  );
}
