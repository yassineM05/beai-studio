"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Dialog } from "@/components/ui/overlay";
import { toast } from "@/stores/toast";
import { api } from "@/features/admin/api";

type Report = {
  files: number;
  avatarAssets: number;
  voiceProfiles: number;
  mannerProfiles: number;
  knowledgeDocs: number;
  conversations: number;
  cancelledJobs: number;
  providerVoiceFailures: number;
};

const DELETED = [
  "l'avatar 3D et la voix clonée",
  "les manières (expressions, gestes, tournures)",
  "les photos, l'échantillon de voix et la vidéo de cours",
  "les supports de cours et leur index",
  "les conversations des élèves avec cet avatar",
];

/** Withdrawal of consent: by an admin on the teacher's behalf, or by the teacher. */
export function WithdrawConsentDialog({
  teacherId,
  teacherName,
  self,
}: {
  teacherId: string;
  teacherName: string;
  self?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [confirmName, setConfirmName] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { report } = await api<{ report: Report }>(`/api/teachers/${teacherId}/consent/withdraw`, {
        method: "POST",
        json: { confirmName, reason: reason || undefined },
      });
      setOpen(false);
      toast.success("Consentement retiré", {
        description: `${report.files} fichier(s), ${report.avatarAssets} avatar(s), ${report.voiceProfiles} voix et ${report.mannerProfiles} profil(s) de manières supprimés.`,
      });
      if (report.providerVoiceFailures > 0) {
        toast.warning("Voix clonée encore chez le fournisseur", {
          description: "Sa suppression a échoué ; elle est consignée au journal d'audit et doit être relancée.",
        });
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retrait impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setConfirmName("");
          setReason("");
          setError(null);
        }
      }}
      trigger={
        <Button variant="secondary" className="text-danger-fg">
          <ShieldOff /> {self ? "Retirer mon consentement" : "Retirer le consentement"}
        </Button>
      }
      title={self ? "Retirer mon consentement" : `Retirer le consentement de ${teacherName}`}
      description="Cette action est immédiate et irréversible."
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
            Annuler
          </Button>
          <Button variant="danger" onClick={submit} loading={busy} disabled={!confirmName.trim()}>
            Retirer et supprimer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="border-danger/25 bg-danger-soft text-danger-fg rounded-lg border p-3 text-[13px]">
          <p className="font-medium">Seront supprimés définitivement :</p>
          <ul className="mt-1 list-disc pl-5">
            {DELETED.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p className="mt-2">
            Sont conservés : la preuve du consentement, la date de son retrait et le journal d&apos;audit.
          </p>
        </div>
        <Field label={`Tapez « ${teacherName} » pour confirmer`}>
          {(p) => (
            <Input {...p} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
          )}
        </Field>
        <Field label="Motif" optional>
          {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {error && (
          <p role="alert" className="text-danger-fg text-[13px]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
