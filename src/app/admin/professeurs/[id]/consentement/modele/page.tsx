import type { Metadata } from "next";
import { PrintButton } from "@/features/admin/print-button";
import {
  CONSENT_SCOPE_LABELS,
  CONSENT_SCOPES,
  CONSENT_TERMS,
  CONSENT_TERMS_VERSION,
  REQUIRED_CONSENT_SCOPES,
} from "@/lib/teacher-schema";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { teacherDetailOr404 } from "@/server/teachers/page-data";

export const metadata: Metadata = { title: "Formulaire de consentement" };

/** Printable consent form, pre-filled with the teacher's name and school. */
export default async function ConsentTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser(ADMIN_ROLES);
  const view = await teacherDetailOr404(user, (await params).id);

  return (
    <div className="mx-auto max-w-[720px] px-6 py-10 print:max-w-none print:px-0 print:py-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <article className="bg-surface text-fg border-line rounded-xl border p-10 shadow-xs print:border-0 print:p-0 print:shadow-none">
        <p className="text-fg-muted text-xs">
          {view.school?.name ?? "Établissement"} · Version {CONSENT_TERMS_VERSION}
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Consentement à la création d&apos;un avatar numérique</h1>
        <p className="mt-6 text-sm">
          Je soussigné(e), <strong>{view.teacher.displayName}</strong>, professeur(e) à{" "}
          {view.school?.name ?? "………………………"} :
        </p>
        <ol className="mt-4 flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed">
          {CONSENT_TERMS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <p className="mt-6 text-sm font-medium">J&apos;autorise (cocher) :</p>
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {CONSENT_SCOPES.map((s) => (
            <li key={s} className="flex items-start gap-3">
              <span className="border-fg mt-0.5 inline-block size-4 shrink-0 border" aria-hidden />
              <span>
                <strong>{CONSENT_SCOPE_LABELS[s].label}</strong>
                {REQUIRED_CONSENT_SCOPES.includes(s) ? " (indispensable)" : " (facultatif)"} —{" "}
                {CONSENT_SCOPE_LABELS[s].detail}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-12 grid grid-cols-2 gap-10 text-sm">
          <div>
            <div>Fait à ……………………………</div>
            <div className="mt-4">Le ……… / ……… / …………</div>
          </div>
          <div>
            <div>Signature, précédée de « Lu et approuvé »</div>
            <div className="border-fg mt-16 border-b" />
          </div>
        </div>
      </article>
    </div>
  );
}
