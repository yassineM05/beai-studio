import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { formatDateTime } from "@/lib/format";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Boîte mail de dev" };
export const dynamic = "force-dynamic";

// Development only: emails that would have been sent (codes, invitations).
export default async function DevEmailsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const emails = await db.devEmail.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  return (
    <PageContainer className="max-w-[820px]">
      <PageHeader
        title="Boîte mail de développement"
        description="Les e-mails ne sont pas envoyés en développement : ils arrivent ici. Page désactivée en production."
      />
      {emails.length === 0 ? (
        <p className="text-fg-muted text-sm">Aucun e-mail pour l&apos;instant.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {emails.map((m) => (
            <li key={m.id} className="border-line bg-surface rounded-xl border p-4 shadow-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{m.subject}</span>
                <span className="text-fg-subtle text-xs">
                  {formatDateTime(m.createdAt.toISOString())}
                </span>
              </div>
              <div className="text-fg-muted mt-0.5 text-xs">À : {m.to}</div>
              <pre className="text-fg mt-3 font-sans text-sm whitespace-pre-wrap">{m.text}</pre>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
