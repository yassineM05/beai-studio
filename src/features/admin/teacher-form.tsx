"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/controls";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/overlay";
import {
  HONORIFICS,
  LANGUAGES,
  LEVELS,
  SUBJECTS,
  teacherIdentitySchema,
} from "@/lib/teacher-schema";
import type { TeacherDto } from "@/server/teachers/dto";
import { toast } from "@/stores/toast";
import { api } from "./api";

const formSchema = teacherIdentitySchema.extend({
  honorific: z.enum(HONORIFICS).nullable(),
  bio: z.string().max(1000, "1 000 caractères maximum"),
  schoolId: z.string().nullable(),
});
type FormValues = z.input<typeof formSchema>;

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T[];
  onChange: (v: T[]) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Chip
          key={o.value}
          selected={value.includes(o.value)}
          onClick={() => onChange(toggle(value, o.value))}
        >
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

/** Identity of a real teacher: create (then continue to the setup wizard) or edit. */
export function TeacherIdentityForm({
  teacher,
  schools,
  needsSchool,
}: {
  teacher?: TeacherDto;
  /** Platform admins pick the school. */
  schools?: { id: string; name: string }[];
  needsSchool?: boolean;
}) {
  const router = useRouter();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      displayName: teacher?.displayName ?? "",
      honorific: (teacher?.honorific as FormValues["honorific"]) ?? null,
      bio: teacher?.bio ?? "",
      subjects: (teacher?.subjects ?? []) as FormValues["subjects"],
      levels: (teacher?.levels ?? []) as FormValues["levels"],
      languages: teacher?.languages ?? ["fr"],
      schoolId: teacher?.schoolId ?? (schools?.length === 1 ? schools[0].id : null),
    },
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit(async (values) => {
    if (needsSchool && !teacher && !values.schoolId) {
      form.setError("schoolId", { message: "Choisissez l'établissement" });
      return;
    }
    const payload = {
      displayName: values.displayName,
      honorific: values.honorific,
      bio: values.bio || null,
      subjects: values.subjects,
      levels: values.levels,
      languages: values.languages,
    };
    try {
      if (teacher) {
        await api(`/api/admin/teachers/${teacher.id}`, { method: "PATCH", json: payload });
        toast.success("Fiche enregistrée");
        router.refresh();
      } else {
        const { teacher: created } = await api<{ teacher: TeacherDto }>("/api/admin/teachers", {
          method: "POST",
          json: { ...payload, kind: "REAL", schoolId: values.schoolId },
        });
        router.push(`/admin/professeurs/${created.id}/assistant?etape=consentement`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {needsSchool && !teacher && schools && (
        <Field label="Établissement" error={errors.schoolId?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="schoolId"
              render={({ field }) => (
                <Select
                  {...p}
                  value={field.value ?? undefined}
                  onValueChange={field.onChange}
                  placeholder="Choisir l'établissement"
                  options={schools.map((s) => ({ value: s.id, label: s.name }))}
                />
              )}
            />
          )}
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        <Field label="Civilité" optional>
          {(p) => (
            <Controller
              control={form.control}
              name="honorific"
              render={({ field }) => (
                <Select
                  {...p}
                  value={field.value ?? "none"}
                  onValueChange={(v) => field.onChange(v === "none" ? null : v)}
                  options={[
                    { value: "none", label: "—" },
                    ...HONORIFICS.map((h) => ({ value: h, label: h })),
                  ]}
                />
              )}
            />
          )}
        </Field>
        <Field
          label="Nom affiché aux élèves"
          error={errors.displayName?.message}
          hint="Ex. : Claire Martin"
        >
          {(p) => <Input {...p} autoComplete="off" {...form.register("displayName")} />}
        </Field>
      </div>

      <Field label="Matières enseignées" error={errors.subjects?.message}>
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

      <Field label="Langues d'enseignement" error={errors.languages?.message}>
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
        hint="Quelques lignes que les élèves verront sur la fiche du professeur."
      >
        {(p) => <Textarea {...p} rows={3} {...form.register("bio")} />}
      </Field>

      <div className="flex justify-end">
        <Button type="submit" loading={form.formState.isSubmitting}>
          {teacher ? "Enregistrer" : "Créer et continuer"}
        </Button>
      </div>
    </form>
  );
}
