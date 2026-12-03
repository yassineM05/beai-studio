import type { Metadata } from "next";
import { CheckCircle2, ShieldOff, UserRound } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Badge, EmptyState } from "@/components/ui/display";
import { WithdrawConsentDialog } from "@/features/teachers/withdraw-dialog";
import { formatDate } from "@/lib/format";
import { FILE_KIND, TEACHER_STATUS } from "@/lib/labels";
import { CONSENT_SCOPE_LABELS, type ConsentScope } from "@/lib/teacher-schema";
import { requirePageUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Mon avatar" };

export default async function TeacherHome() {
  const user = await requirePageUser(["TEACHER"]);
  const teacher = await db.teacher.findUnique({
    where: { userId: user.id },
    include: {
      consents: { orderBy: { recordedAt: "desc" } },
      files: { select: { kind: true } },
    },
  });

  if (!teacher) {
    return (
      <PageContainer className="max-w-[760px]">
        <PageHeader title="Mon avatar" />
        <EmptyState
          icon={<UserRound />}
          title="Aucun avatar rattaché à votre compte"
          description="L'administration de votre établissement n'a pas encore créé votre avatar."
        />
      </PageContainer>
    );
  }

  const active = teacher.consents.find((c) => c.status === "ACTIVE");
  const counts = new Map<string, number>();
  for (const f of teacher.files) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
  const status = TEACHER_STATUS[teacher.status];

  return (
    <PageContainer className="max-w-[760px]">
      <PageHeader
        eyebrow={
          <Badge tone={status?.tone} dot>
            {status?.label ?? teacher.status}
          </Badge>
        }
        title="Mon avatar"
        description="Ce que votre établissement a créé à partir de votre image, et votre consentement."
      />

      <section className="border-line bg-surface rounded-xl border p-5 shadow-xs">
        <h2 className="text-sm font-semibold">Mon consentement</h2>
        {active ? (
          <>
            <p className="text-success-fg mt-2 flex items-center gap-2 text-[13.5px]">
              <CheckCircle2 className="size-4" /> Signé le {formatDate(active.signedAt.toISOString())}
            </p>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {active.scopes.map((s) => (
                <li key={s} className="border-line rounded-full border px-2 py-0.5 text-xs">
                  {CONSENT_SCOPE_LABELS[s as ConsentScope]?.label ?? s}
                </li>
              ))}
            </ul>
            <p className="text-fg-muted mt-4 text-[13px]">
              Vous pouvez retirer votre consentement à tout moment. Votre avatar, votre voix clonée, vos
              manières et toutes vos données biométriques seront immédiatement supprimés.
            </p>
            <div className="mt-4">
              <WithdrawConsentDialog teacherId={teacher.id} teacherName={teacher.displayName} self />
            </div>
          </>
        ) : (
          <p className="text-fg-muted mt-2 flex items-center gap-2 text-[13.5px]">
            <ShieldOff className="size-4" />
            {teacher.status === "CONSENT_WITHDRAWN"
              ? `Retiré le ${teacher.withdrawnAt ? formatDate(teacher.withdrawnAt.toISOString()) : "—"} : vos données ont été supprimées.`
              : "Aucun consentement enregistré."}
          </p>
        )}
      </section>

      <section className="border-line bg-surface mt-6 rounded-xl border p-5 shadow-xs">
        <h2 className="text-sm font-semibold">Données conservées</h2>
        {counts.size === 0 ? (
          <p className="text-fg-muted mt-2 text-[13px]">Aucun fichier.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1 text-[13px]">
            {[...counts.entries()].map(([kind, n]) => (
              <li key={kind} className="flex justify-between">
                <span>{FILE_KIND[kind] ?? kind}</span>
                <span className="text-fg-muted tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-fg-subtle mt-3 text-xs">Tous les fichiers sont chiffrés et visibles des seuls administrateurs.</p>
      </section>
    </PageContainer>
  );
}
