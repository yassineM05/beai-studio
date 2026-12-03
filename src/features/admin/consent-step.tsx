"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSignature, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Field, Input, Label } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import {
  CONSENT_SCOPE_LABELS,
  CONSENT_SCOPES,
  CONSENT_TERMS,
  CONSENT_TERMS_VERSION,
  REQUIRED_CONSENT_SCOPES,
  type ConsentScope,
} from "@/lib/teacher-schema";
import type { UploadRule } from "@/lib/upload-rules";
import type { TeacherDetailView } from "@/server/teachers/view";
import { toast } from "@/stores/toast";
import { ApiError, api, openFile } from "./api";
import { UploadSlot } from "./upload-slot";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ConsentSummary({ view }: { view: TeacherDetailView }) {
  const consent = view.activeConsent;
  if (!consent) return null;
  return (
    <div className="border-success/30 bg-success-soft/60 rounded-xl border p-4">
      <div className="text-success-fg flex items-center gap-2 text-sm font-semibold">
        <CheckCircle2 className="size-4" /> Consentement actif
      </div>
      <p className="text-fg-muted mt-1.5 text-[13px]">
        Signé par <span className="text-fg font-medium">{consent.signerName}</span> le{" "}
        {formatDate(consent.signedAt)} · version {consent.termsVersion}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {consent.scopes.map((s) => (
          <span key={s} className="border-line bg-surface rounded-full border px-2 py-0.5 text-xs">
            {CONSENT_SCOPE_LABELS[s as ConsentScope]?.label ?? s}
          </span>
        ))}
      </div>
      {consent.documentFileId && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() =>
            openFile(consent.documentFileId as string).catch((e) => toast.error(e.message))
          }
        >
          <FileSignature /> Voir le document signé
        </Button>
      )}
    </div>
  );
}

export function ConsentStep({
  view,
  rule,
  onDone,
}: {
  view: TeacherDetailView;
  rule: UploadRule;
  onDone: () => void;
}) {
  const router = useRouter();
  const linkedDocs = new Set(view.consents.map((c) => c.documentFileId));
  const freshDocs = view.files.filter(
    (f) => f.kind === "CONSENT_DOCUMENT" && !linkedDocs.has(f.id),
  );
  const document = freshDocs.at(-1) ?? null;

  const [signerName, setSignerName] = React.useState(view.teacher.displayName);
  const [signedAt, setSignedAt] = React.useState(today());
  const [scopes, setScopes] = React.useState<ConsentScope[]>([...REQUIRED_CONSENT_SCOPES]);
  const [attested, setAttested] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (view.activeConsent) {
    return (
      <div className="flex flex-col gap-4">
        <ConsentSummary view={view} />
        <div className="flex justify-end">
          <Button onClick={onDone}>Étape suivante</Button>
        </div>
      </div>
    );
  }

  const submit = async () => {
    setError(null);
    if (!document) {
      setError("Téléversez d'abord le document signé.");
      return;
    }
    if (!attested) {
      setError("Cochez l'attestation pour continuer.");
      return;
    }
    setSubmitting(true);
    try {
      await api(`/api/admin/teachers/${view.teacher.id}/consent`, {
        method: "POST",
        json: {
          signerName,
          signedAt,
          scopes,
          documentFileId: document.id,
          termsVersion: CONSENT_TERMS_VERSION,
          attestation: true,
        },
      });
      toast.success("Consentement enregistré");
      router.refresh();
      onDone();
    } catch (e) {
      const details = e instanceof ApiError && Array.isArray(e.details) ? e.details : [];
      setError(
        [
          e instanceof Error ? e.message : "Enregistrement impossible",
          ...details.map((d) => d.message),
        ].join(" "),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {view.teacher.status === "CONSENT_WITHDRAWN" && (
        <div className="border-danger/25 bg-danger-soft text-danger-fg rounded-xl border p-4 text-[13px]">
          Le consentement précédent a été retiré
          {view.teacher.withdrawnAt ? ` le ${formatDate(view.teacher.withdrawnAt)}` : ""} et les
          données biométriques ont été supprimées. Un nouveau consentement signé est nécessaire pour
          recréer l&apos;avatar.
        </div>
      )}

      <div className="border-line bg-surface rounded-xl border p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">1. Faire signer le formulaire</h3>
            <p className="text-fg-muted mt-0.5 text-xs">Version {CONSENT_TERMS_VERSION}</p>
          </div>
          <Button asChild variant="secondary" size="sm">
            <Link
              href={`/admin/professeurs/${view.teacher.id}/consentement/modele`}
              target="_blank"
            >
              <Printer /> Imprimer le formulaire
            </Link>
          </Button>
        </div>
        <ul className="text-fg-muted mt-3 flex list-disc flex-col gap-1.5 pl-5 text-[13px] leading-relaxed">
          {CONSENT_TERMS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold tracking-tight">
          2. Téléverser le formulaire signé
        </h3>
        <UploadSlot teacherId={view.teacher.id} rule={rule} files={document ? [document] : []} />
      </div>

      <div className="border-line bg-surface flex flex-col gap-4 rounded-xl border p-4 shadow-xs">
        <h3 className="text-sm font-semibold tracking-tight">3. Enregistrer le consentement</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom du signataire">
            {(p) => (
              <Input {...p} value={signerName} onChange={(e) => setSignerName(e.target.value)} />
            )}
          </Field>
          <Field label="Date de signature">
            {(p) => (
              <Input
                {...p}
                type="date"
                max={today()}
                value={signedAt}
                onChange={(e) => setSignedAt(e.target.value)}
              />
            )}
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2 text-[13px] font-medium">Ce que le professeur autorise</legend>
          {CONSENT_SCOPES.map((scope) => {
            const required = REQUIRED_CONSENT_SCOPES.includes(scope);
            const id = `scope-${scope}`;
            return (
              <div key={scope} className="flex items-start gap-3">
                <Checkbox
                  id={id}
                  checked={scopes.includes(scope)}
                  disabled={required}
                  onCheckedChange={(v) =>
                    setScopes((s) => (v ? [...s, scope] : s.filter((x) => x !== scope)))
                  }
                  className="mt-0.5"
                />
                <Label htmlFor={id} className="font-normal">
                  <span className="font-medium">{CONSENT_SCOPE_LABELS[scope].label}</span>
                  {required && <span className="text-fg-subtle"> · indispensable</span>}
                  <span className="text-fg-muted block text-xs">
                    {CONSENT_SCOPE_LABELS[scope].detail}
                  </span>
                </Label>
              </div>
            );
          })}
        </fieldset>

        <div className="border-line bg-surface-2/60 flex items-start gap-3 rounded-lg border p-3">
          <Checkbox
            id="attestation"
            checked={attested}
            onCheckedChange={(v) => setAttested(v === true)}
            className="mt-0.5"
          />
          <Label htmlFor="attestation" className="font-normal">
            J&apos;atteste que le document téléversé est le formulaire signé de la main de{" "}
            {signerName || "ce professeur"}, et qu&apos;il couvre les autorisations cochées.
          </Label>
        </div>

        {error && (
          <p role="alert" className="text-danger-fg text-[13px]">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button onClick={submit} loading={submitting} disabled={!document}>
            Enregistrer le consentement
          </Button>
        </div>
      </div>
    </div>
  );
}
