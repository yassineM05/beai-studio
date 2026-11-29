"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Code2, Eye, MessagesSquare, MoreHorizontal, Pause, Play, Plus, Smile, Timer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/display";
import { Chip, Switch } from "@/components/ui/controls";
import { SearchInput } from "@/components/ui/input";
import { ConfirmDialog, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui/overlay";
import { Portrait } from "@/components/media/portrait";
import { useAgentMutations, useAgents, useAvatarMap } from "@/hooks/queries";
import { toast } from "@/stores/toast";
import { copyToClipboard, cn } from "@/lib/utils";
import { formatCompact, formatNumber, formatRelative } from "@/lib/format";
import type { Agent, AgentStatus } from "@/types/domain";

export const agentStatusTone: Record<AgentStatus, "success" | "warning" | "neutral" | "cobalt"> = {
  live: "success",
  paused: "warning",
  draft: "neutral",
  provisioning: "cobalt",
};

export function embedSnippet(a: Pick<Agent, "id" | "deployment">) {
  return `<script src="https://cdn.beai.studio/widget/v1.js"\n  data-agent="${a.id}"\n  data-position="${a.deployment.widgetPosition}"\n  data-theme="${a.deployment.widgetTheme}" async></script>`;
}

export function useAgentActions(a: Agent) {
  const router = useRouter();
  const { update, remove } = useAgentMutations();
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const canToggle = a.status === "live" || a.status === "paused";

  const toggle = async () => {
    const next = a.status === "live" ? "paused" : "live";
    await update.mutateAsync({ id: a.id, patch: { status: next } });
    toast.success(next === "live" ? `${a.name} is live` : `${a.name} paused`, { description: next === "live" ? "The widget answers visitors again." : "Visitors see an “offline” message." });
  };

  const items = (
    <>
      <MenuItem icon={<Eye />} onSelect={() => router.push(`/agents/${a.id}`)}>
        Open
      </MenuItem>
      {canToggle && (
        <MenuItem icon={a.status === "live" ? <Pause /> : <Play />} onSelect={toggle}>
          {a.status === "live" ? "Pause" : "Go live"}
        </MenuItem>
      )}
      <MenuItem
        icon={<Code2 />}
        onSelect={async () => {
          const ok = await copyToClipboard(embedSnippet(a));
          if (ok) toast.success("Embed code copied");
          else toast.error("Couldn't access the clipboard");
        }}
      >
        Copy embed code
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<Trash2 />} destructive onSelect={() => setDeleteOpen(true)}>
        Delete
      </MenuItem>
    </>
  );

  const dialogs = (
    <ConfirmDialog
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      title={`Delete “${a.name}”?`}
      description="The agent goes offline everywhere it's embedded, and its conversation history is removed. This can't be undone."
      confirmLabel="Delete agent"
      destructive
      loading={remove.isPending}
      onConfirm={async () => {
        await remove.mutateAsync(a.id);
        setDeleteOpen(false);
        toast.success("Agent deleted");
        router.push("/agents");
      }}
    />
  );

  return { items, dialogs, toggle, toggling: update.isPending, canToggle };
}

export function AgentList() {
  const { data, isLoading } = useAgents();
  const [status, setStatus] = React.useState<AgentStatus | "all">("all");
  const [q, setQ] = React.useState("");
  const all = data ?? [];
  const list = all.filter((a) => (status === "all" || a.status === status) && (!q || `${a.name} ${a.personality.role}`.toLowerCase().includes(q.toLowerCase())));
  const live = all.filter((a) => a.status === "live");
  const convos = all.reduce((n, a) => n + a.conversations, 0);
  const rated = all.filter((a) => a.satisfaction > 0);
  const sat = rated.length ? rated.reduce((n, a) => n + a.satisfaction, 0) / rated.length : 0;
  const timed = all.filter((a) => a.avgLatencyMs > 0);
  const lat = timed.length ? timed.reduce((n, a) => n + a.avgLatencyMs, 0) / timed.length : 0;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Agents</h1>
          <p className="mt-1 text-sm text-fg-muted">Conversational personas grounded in your knowledge.</p>
        </div>
        <Button asChild variant="accent">
          <Link href="/create?path=agent">
            <Plus /> New agent
          </Link>
        </Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Live agents", value: data ? `${live.length} / ${all.length}` : null, icon: <Bot /> },
          { label: "Conversations", value: data ? formatCompact(convos) : null, icon: <MessagesSquare /> },
          { label: "Avg. satisfaction", value: data ? (sat ? `${Math.round(sat * 100)}%` : "—") : null, icon: <Smile /> },
          { label: "Avg. first response", value: data ? (lat ? `${formatNumber(Math.round(lat))} ms` : "—") : null, icon: <Timer /> },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <p className="flex items-center justify-between text-[13px] text-fg-muted">
              {s.label} <span className="text-fg-subtle [&_svg]:size-4">{s.icon}</span>
            </p>
            {s.value === null ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-2 text-2xl font-semibold tracking-tight tabular">{s.value}</p>}
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search agents" className="w-full sm:w-64" />
        {(["all", "live", "paused", "draft"] as const).map((s) => (
          <Chip key={s} selected={status === s} onClick={() => setStatus(s)}>
            {s === "all" ? "All" : s[0].toUpperCase() + s.slice(1)}
            {data && <span className="ml-1 text-fg-subtle tabular">{s === "all" ? all.length : all.filter((a) => a.status === s).length}</span>}
          </Chip>
        ))}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[72px] rounded-xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Bot />}
          title={all.length ? "No agents match" : "No agents yet"}
          description={all.length ? "Try another filter." : "Create a persona that answers questions from your documents — live, on your site."}
          action={
            <Button asChild size="sm" variant="accent">
              <Link href="/create?path=agent">
                <Plus /> New agent
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_120px_repeat(3,minmax(0,1fr))_44px] items-center gap-4 border-b border-line px-4 py-2.5 text-xs font-medium text-fg-subtle md:grid">
            <span>Agent</span>
            <span>Status</span>
            <span className="text-right">Conversations</span>
            <span className="text-right">Satisfaction</span>
            <span className="text-right">Updated</span>
            <span className="sr-only">Actions</span>
          </div>
          <ul className="divide-y divide-line">
            <AnimatePresence initial={false}>
              {list.map((a, i) => (
                <AgentRow key={a.id} agent={a} index={i} />
              ))}
            </AnimatePresence>
          </ul>
        </div>
      )}
    </div>
  );
}

function AgentRow({ agent: a, index }: { agent: Agent; index: number }) {
  const avatars = useAvatarMap();
  const av = avatars.get(a.avatarId);
  const { items, dialogs, toggle, toggling, canToggle } = useAgentActions(a);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ delay: index * 0.03 }}
      className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2/60 md:grid-cols-[minmax(0,2.2fr)_120px_repeat(3,minmax(0,1fr))_44px]"
    >
      <Link href={`/agents/${a.id}`} className="flex min-w-0 items-center gap-3 after:absolute after:inset-0">
        <span className="relative shrink-0">
          {av ? <Portrait spec={av.portrait} style={av.style} framing="head" className="size-10 rounded-full" /> : <Skeleton className="size-10 rounded-full" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-medium">{a.name}</span>
          <span className="block truncate text-xs text-fg-subtle">{a.personality.role || "No role set"}</span>
        </span>
      </Link>
      <div className="relative z-10 hidden items-center gap-2 md:flex">
        {canToggle ? (
          <Tooltip content={a.status === "live" ? "Pause agent" : "Go live"}>
            <span className="inline-flex">
              <Switch size="sm" checked={a.status === "live"} disabled={toggling} onCheckedChange={() => void toggle()} aria-label={`${a.name} live`} />
            </span>
          </Tooltip>
        ) : null}
        <Badge tone={agentStatusTone[a.status]} size="sm" dot pulse={a.status === "live"}>
          {a.status}
        </Badge>
      </div>
      <span className="hidden text-right text-[13px] tabular md:block">{a.conversations ? formatNumber(a.conversations) : "—"}</span>
      <span className="hidden text-right text-[13px] tabular md:block">{a.satisfaction ? `${Math.round(a.satisfaction * 100)}%` : "—"}</span>
      <span className="hidden text-right text-[13px] text-fg-muted md:block">{formatRelative(a.updatedAt)}</span>
      <div className="relative z-10 flex items-center justify-end gap-2">
        <Badge tone={agentStatusTone[a.status]} size="sm" className={cn("md:hidden")}>
          {a.status}
        </Badge>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${a.name}`}>
              <MoreHorizontal />
            </Button>
          </MenuTrigger>
          <MenuContent>{items}</MenuContent>
        </Menu>
      </div>
      {dialogs}
    </motion.li>
  );
}
