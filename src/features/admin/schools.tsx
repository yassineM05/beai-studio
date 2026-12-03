"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, Copy, Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/display";
import { Field, Input } from "@/components/ui/input";
import { Dialog, Select } from "@/components/ui/overlay";
import { formatJoinCode } from "@/lib/join-code";
import { LEVELS } from "@/lib/teacher-schema";
import { copyToClipboard } from "@/lib/utils";
import { toast } from "@/stores/toast";
import { api } from "./api";

export type SchoolView = {
  id: string;
  name: string;
  city: string | null;
  teacherCount: number;
  userCount: number;
  classes: {
    id: string;
    name: string;
    level: string;
    joinCode: string;
    students: number;
    teachers: number;
  }[];
};

function useSubmit() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: () => Promise<unknown>, success: string, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      after?.();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function NewSchoolDialog() {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [city, setCity] = React.useState("");
  const { busy, run } = useSubmit();
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Nouvel établissement"
      trigger={
        <Button>
          <Plus /> Nouvel établissement
        </Button>
      }
      footer={
        <Button
          loading={busy}
          disabled={name.trim().length < 2}
          onClick={() =>
            run(
              () =>
                api("/api/admin/schools", { method: "POST", json: { name, city: city || null } }),
              "Établissement créé",
              () => {
                setOpen(false);
                setName("");
                setCity("");
              },
            )
          }
        >
          Créer
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nom">
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Ville" optional>
          {(p) => <Input {...p} value={city} onChange={(e) => setCity(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}

function NewClassForm({ schoolId }: { schoolId: string }) {
  const [name, setName] = React.useState("");
  const [level, setLevel] = React.useState<string>("Seconde");
  const { busy, run } = useSubmit();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            api(`/api/admin/schools/${schoolId}/classes`, {
              method: "POST",
              json: { name, level },
            }),
          "Classe créée",
          () => setName(""),
        );
      }}
    >
      <Field label="Nouvelle classe" className="min-w-40 flex-1">
        {(p) => (
          <Input
            {...p}
            placeholder="Ex. : 2nde B"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <div className="w-40">
        <Select
          aria-label="Niveau de la nouvelle classe"
          value={level}
          onValueChange={setLevel}
          options={LEVELS.map((l) => ({ value: l, label: l }))}
        />
      </div>
      <Button type="submit" variant="secondary" loading={busy} disabled={!name.trim()}>
        Ajouter
      </Button>
    </form>
  );
}

function InviteDialog({
  schools,
  platform,
  defaultSchoolId,
}: {
  schools: { id: string; name: string }[];
  platform: boolean;
  defaultSchoolId?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState("SCHOOL_ADMIN");
  const [schoolId, setSchoolId] = React.useState(defaultSchoolId ?? schools[0]?.id ?? "");
  const { busy, run } = useSubmit();
  const roles = [
    { value: "SCHOOL_ADMIN", label: "Administrateur d'établissement" },
    ...(platform ? [{ value: "PLATFORM_ADMIN", label: "Administrateur de la plateforme" }] : []),
  ];
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Inviter un administrateur"
      description="La personne reçoit un e-mail pour choisir son mot de passe. Les comptes professeurs se créent depuis la fiche du professeur."
      trigger={
        <Button variant="secondary">
          <UserPlus /> Inviter un administrateur
        </Button>
      }
      footer={
        <Button
          loading={busy}
          disabled={!name.trim() || !email.trim()}
          onClick={() =>
            run(
              () =>
                api("/api/admin/users", {
                  method: "POST",
                  json: {
                    name,
                    email,
                    role,
                    schoolId: role === "PLATFORM_ADMIN" ? null : schoolId,
                  },
                }),
              "Invitation envoyée",
              () => {
                setOpen(false);
                setName("");
                setEmail("");
              },
            )
          }
        >
          Inviter
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nom">
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="E-mail">
          {(p) => (
            <Input
              {...p}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value.trim())}
            />
          )}
        </Field>
        {roles.length > 1 && (
          <Field label="Rôle">
            {(p) => <Select {...p} value={role} onValueChange={setRole} options={roles} />}
          </Field>
        )}
        {platform && role !== "PLATFORM_ADMIN" && (
          <Field label="Établissement">
            {(p) => (
              <Select
                {...p}
                value={schoolId}
                onValueChange={setSchoolId}
                options={schools.map((s) => ({ value: s.id, label: s.name }))}
              />
            )}
          </Field>
        )}
      </div>
    </Dialog>
  );
}

export function SchoolsManager({
  schools,
  platform,
}: {
  schools: SchoolView[];
  platform: boolean;
}) {
  if (schools.length === 0) {
    return (
      <EmptyState
        icon={<Building2 />}
        title="Aucun établissement"
        description={
          platform
            ? "Créez le premier établissement."
            : "Votre compte n'est rattaché à aucun établissement."
        }
        action={platform ? <NewSchoolDialog /> : undefined}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {platform && <NewSchoolDialog />}
        <InviteDialog schools={schools} platform={platform} defaultSchoolId={schools[0]?.id} />
      </div>
      {schools.map((s) => (
        <Card key={s.id}>
          <CardHeader
            icon={<Building2 />}
            title={s.name}
            description={[s.city, `${s.teacherCount} professeur(s)`, `${s.userCount} compte(s)`]
              .filter(Boolean)
              .join(" · ")}
          />
          <div className="px-5 pb-5">
            {s.classes.length > 0 && (
              <div className="border-line mb-4 overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[480px] text-left text-[13px]">
                  <thead className="text-fg-subtle bg-surface-2/60 text-xs">
                    <tr>
                      <th className="px-3 py-2 font-medium">Classe</th>
                      <th className="px-3 py-2 font-medium">Niveau</th>
                      <th className="px-3 py-2 font-medium">Élèves</th>
                      <th className="px-3 py-2 font-medium">Code d&apos;inscription</th>
                    </tr>
                  </thead>
                  <tbody className="divide-line divide-y">
                    {s.classes.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 font-medium">{c.name}</td>
                        <td className="text-fg-muted px-3 py-2">{c.level}</td>
                        <td className="text-fg-muted px-3 py-2 tabular-nums">{c.students}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            className="hover:bg-surface-2 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[12.5px]"
                            onClick={async () => {
                              await copyToClipboard(formatJoinCode(c.joinCode));
                              toast.success("Code copié");
                            }}
                            aria-label={`Copier le code ${formatJoinCode(c.joinCode)}`}
                          >
                            {formatJoinCode(c.joinCode)}{" "}
                            <Copy className="text-fg-subtle size-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <NewClassForm schoolId={s.id} />
          </div>
        </Card>
      ))}
    </div>
  );
}
