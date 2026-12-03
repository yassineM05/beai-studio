"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/display";
import { Select } from "@/components/ui/overlay";
import { formatDateTime } from "@/lib/format";
import {
  AUDIT_ACTION,
  FILE_KIND,
  JOB_TYPE,
  ROLE,
  TEACHER_KIND,
  auditTone,
  guardLabels,
} from "@/lib/labels";
import { toast } from "@/stores/toast";
import { api } from "./api";

export type AuditItem = {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actorName: string | null;
  actorRole: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: string;
};

function describe(item: AuditItem): string {
  const m = (item.metadata ?? {}) as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof m.kind === "string") parts.push(FILE_KIND[m.kind] ?? TEACHER_KIND[m.kind] ?? m.kind);
  if (typeof m.code === "string") parts.push(`motif : ${m.code}`);
  if (typeof m.displayName === "string") parts.push(m.displayName);
  if (Array.isArray(m.problems)) parts.push(`${m.problems.length} blocage(s)`);
  if (typeof m.files === "number") parts.push(`${m.files} fichier(s) supprimé(s)`);
  if (typeof m.deleted === "number") parts.push(`${m.deleted} voix supprimée(s)`);
  if (typeof m.failed === "number" && m.failed > 0) parts.push(`${m.failed} échec(s), à relancer`);
  if (m.bySelf === true) parts.push("par le professeur");
  if (typeof m.type === "string") parts.push(JOB_TYPE[m.type] ?? m.type);
  if (typeof m.version === "number") parts.push(`version ${m.version}`);
  if (Array.isArray(m.categories) && m.categories.length)
    parts.push(`catégories : ${guardLabels(m.categories as string[])}`);
  if (Array.isArray(m.jobs) && item.action !== "generation.requested") {
    const failed = m.jobs.filter((j) => (j as { status?: string }).status === "FAILED").length;
    parts.push(failed ? `${failed} traitement(s) en échec` : `${m.jobs.length} traitement(s)`);
  }
  return parts.join(" · ");
}

export function AuditLog({
  initial,
  nextCursor,
}: {
  initial: AuditItem[];
  nextCursor: string | null;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = React.useState(initial);
  const [cursor, setCursor] = React.useState(nextCursor);
  const [loading, setLoading] = React.useState(false);
  const action = params.get("action") ?? "all";
  const target = params.get("cible");

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the server sends a new first page (filter change)
    setItems(initial);
    setCursor(nextCursor);
  }, [initial, nextCursor]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    try {
      const q = new URLSearchParams({ cursor });
      if (action !== "all") q.set("action", action);
      if (target) q.set("targetId", target);
      const page = await api<{ items: AuditItem[]; nextCursor: string | null }>(
        `/api/admin/audit?${q}`,
      );
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Chargement impossible");
    } finally {
      setLoading(false);
    }
  };

  const setFilter = (value: string) => {
    const q = new URLSearchParams(params);
    if (value === "all") q.delete("action");
    else q.set("action", value);
    router.push(`/admin/audit?${q}`);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-64">
          <Select
            aria-label="Filtrer par action"
            value={action}
            onValueChange={setFilter}
            options={[
              { value: "all", label: "Toutes les actions" },
              ...Object.entries(AUDIT_ACTION).map(([value, label]) => ({ value, label })),
            ]}
          />
        </div>
        {target && (
          <Button variant="ghost" size="sm" onClick={() => router.push("/admin/audit")}>
            Retirer le filtre professeur
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState title="Aucun événement" description="Rien ne correspond à ce filtre." />
      ) : (
        <div className="border-line bg-surface overflow-x-auto rounded-xl border shadow-xs">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-fg-subtle border-line border-b text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Auteur</th>
                <th className="px-4 py-2.5 font-medium">Détails</th>
                <th className="px-4 py-2.5 font-medium">Adresse IP</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="text-fg-muted px-4 py-2.5 whitespace-nowrap">
                    {formatDateTime(a.createdAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge size="sm" tone={auditTone(a.action)}>
                      {AUDIT_ACTION[a.action] ?? a.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="whitespace-nowrap">{a.actorName ?? "Système"}</div>
                    {a.actorRole && (
                      <div className="text-fg-subtle text-xs whitespace-nowrap">
                        {ROLE[a.actorRole] ?? a.actorRole}
                      </div>
                    )}
                  </td>
                  <td className="text-fg-muted px-4 py-2.5">{describe(a) || "—"}</td>
                  <td className="text-fg-subtle px-4 py-2.5 font-mono text-xs">
                    {a.ipAddress ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cursor && (
        <Button variant="secondary" className="self-center" onClick={loadMore} loading={loading}>
          Afficher plus
        </Button>
      )}
    </div>
  );
}
