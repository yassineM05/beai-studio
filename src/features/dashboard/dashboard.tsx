"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  FolderOpen,
  MessagesSquare,
  Plus,
  RefreshCw,
  ScanFace,
  Share2,
  Sparkles,
  Timer,
  UsersRound,
  X,
  XCircle,
  Zap,
  PenLine,
  Rocket,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedNumber, Badge, Card, CardHeader, EmptyState, Progress, ProgressRing, Skeleton } from "@/components/ui/display";
import { Tabs } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { Sparkline } from "@/components/charts/sparkline";
import { CreateMenu } from "@/components/layout/create-menu";
import { useActivity, useAgents, useAnalytics, useAvatarMap, useProjects, useUsage } from "@/hooks/queries";
import { useSessionStore } from "@/stores/session";
import { formatCompact, formatNumber, formatRelative } from "@/lib/format";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityItem, ProjectStatus } from "@/types/domain";
import { ProjectCard, ProjectCardSkeleton } from "@/features/projects/project-card";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const QUICK = [
  { href: "/create?path=agent", title: "Create AI Agent", body: "Synthetic persona with a knowledge base", icon: Bot, tone: "cobalt" },
  { href: "/create?path=clone", title: "Clone Myself", body: "Your digital twin — consent first", icon: ScanFace, tone: "ember" },
  { href: "/studio/new", title: "Create AI Video", body: "Scripted, multi-scene presenter video", icon: Clapperboard, tone: "neutral" },
  { href: "/avatars", title: "Manage Avatars", body: "Library, uploads and your twins", icon: UsersRound, tone: "neutral" },
] as const;

function QuickActions() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {QUICK.map((q, i) => (
        <motion.div key={q.href} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.05, duration: 0.45, ease: ease.out }}>
          <Link
            href={q.href}
            className={cn(
              "group relative flex h-full items-center gap-3.5 overflow-hidden rounded-xl border border-line bg-surface p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md edge-highlight",
              q.tone === "cobalt" ? "hover:border-cobalt/45" : q.tone === "ember" ? "hover:border-ember/45" : "hover:border-line-strong",
            )}
          >
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6",
                q.tone === "cobalt" ? "bg-cobalt-soft text-cobalt-fg" : q.tone === "ember" ? "bg-ember-soft text-ember-fg" : "bg-surface-2 text-fg-muted",
              )}
            >
              <q.icon className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{q.title}</span>
              <span className="block truncate text-xs text-fg-muted">{q.body}</span>
            </span>
            <ArrowRight className="size-4 -translate-x-1 text-fg-subtle opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

function StatTile({ label, children, foot, icon, delay = 0 }: { label: string; children: React.ReactNode; foot?: React.ReactNode; icon: React.ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.45, ease: ease.out }}>
      <Card className="flex h-full flex-col p-4">
        <div className="flex items-center justify-between text-[13px] text-fg-muted">
          {label}
          <span className="text-fg-subtle [&_svg]:size-4">{icon}</span>
        </div>
        <div className="mt-3 flex flex-1 items-end justify-between gap-3">{children}</div>
        {foot && <div className="mt-3 border-t border-line pt-2.5 text-xs text-fg-muted">{foot}</div>}
      </Card>
    </motion.div>
  );
}

function Stats() {
  const { data: usage } = useUsage();
  const { data: a } = useAnalytics("30d");
  const { data: agents } = useAgents();
  if (!usage || !a)
    return (
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[138px] rounded-xl" />
        ))}
      </div>
    );
  const left = usage.creditsTotal - usage.creditsUsed;
  const live = agents?.filter((x) => x.status === "live").length ?? 0;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile label="Credits remaining" icon={<Zap />} foot={<Link href="/settings/billing" className="hover:text-fg">Plan: Pro · renews {formatRelative(usage.renewsAt)}</Link>}>
        <p className="text-[28px] leading-none font-semibold tracking-tight">
          <AnimatedNumber value={left} />
          <span className="ml-1 text-sm font-normal text-fg-subtle">/ {formatNumber(usage.creditsTotal)}</span>
        </p>
        <ProgressRing value={left / usage.creditsTotal} size={40} stroke={4}>
          <span className="text-[10px] font-medium text-fg-muted tabular">{Math.round((left / usage.creditsTotal) * 100)}%</span>
        </ProgressRing>
      </StatTile>
      <StatTile label="Videos this month" icon={<Clapperboard />} delay={0.05} foot={<span className="text-success-fg">▲ {Math.round(a.kpis.videosGenerated.delta * 100)}% vs last month</span>}>
        <p className="text-[28px] leading-none font-semibold tracking-tight">
          <AnimatedNumber value={a.kpis.videosGenerated.value} />
        </p>
        <Sparkline data={a.kpis.videosGenerated.series} label="Videos generated" className="h-9 w-28" color="var(--series-3)" format={(n) => `${n} videos`} />
      </StatTile>
      <StatTile label="Agent conversations" icon={<MessagesSquare />} delay={0.1} foot={<span>{live} live agents · <span className="text-success-fg">▲ {Math.round(a.kpis.agentConversations.delta * 100)}%</span></span>}>
        <p className="text-[28px] leading-none font-semibold tracking-tight">
          <AnimatedNumber value={a.kpis.agentConversations.value} format={(n) => formatCompact(Math.round(n))} />
        </p>
        <Sparkline data={a.kpis.agentConversations.series} label="Conversations" className="h-9 w-28" format={(n) => `${formatNumber(n)} chats`} />
      </StatTile>
      <StatTile label="Video minutes used" icon={<Timer />} delay={0.15} foot={<span>{(usage.minutesTotal - usage.minutesUsed).toFixed(1)} min left this cycle</span>}>
        <p className="text-[28px] leading-none font-semibold tracking-tight">
          <AnimatedNumber value={usage.minutesUsed} format={(n) => n.toFixed(1)} />
          <span className="ml-1 text-sm font-normal text-fg-subtle">/ {usage.minutesTotal} min</span>
        </p>
        <div className="w-24">
          <Progress value={usage.minutesUsed / usage.minutesTotal} size="sm" label="Minutes used" />
        </div>
      </StatTile>
    </div>
  );
}

const STATUS_TABS: (ProjectStatus | "all")[] = ["all", "draft", "processing", "completed", "published", "failed"];

function ProjectsSection() {
  const [status, setStatus] = React.useState<ProjectStatus | "all">("all");
  const { data: all, isLoading } = useProjects();
  const list = (all ?? []).filter((p) => status === "all" || p.status === status).slice(0, 6);
  const count = (s: ProjectStatus | "all") => (all ?? []).filter((p) => s === "all" || p.status === s).length;

  return (
    <section aria-labelledby="projects-h">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="projects-h" className="text-base font-semibold tracking-tight">Projects</h2>
          <p className="text-[13px] text-fg-muted">Your videos, twins and agents.</p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/videos">
            View all <ArrowUpRight />
          </Link>
        </Button>
      </div>
      <Tabs
        value={status}
        onValueChange={(v) => setStatus(v as ProjectStatus | "all")}
        items={STATUS_TABS.map((s) => ({ value: s, label: s === "all" ? "All" : s[0].toUpperCase() + s.slice(1), count: all ? count(s) : undefined }))}
        size="sm"
      />
      <div className="mt-5">
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <ProjectCardSkeleton key={i} />
            ))}
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={<FolderOpen />}
            title={status === "all" ? "No projects yet" : `No ${status} projects`}
            description={status === "all" ? "Create your first persona or video — it'll show up here." : "Projects will appear here as their status changes."}
            action={
              <Button asChild size="sm">
                <Link href="/create">
                  <Plus /> Create new
                </Link>
              </Button>
            }
          />
        ) : (
          <motion.div layout className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {list.map((p, i) => (
                <ProjectCard key={p.id} project={p} index={i} />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </div>
    </section>
  );
}

const verbIcon: Record<ActivityItem["verb"], { icon: React.ReactNode; tone: string }> = {
  created: { icon: <PenLine className="size-3.5" />, tone: "bg-surface-2 text-fg-muted" },
  updated: { icon: <RefreshCw className="size-3.5" />, tone: "bg-surface-2 text-fg-muted" },
  generated: { icon: <Sparkles className="size-3.5" />, tone: "bg-cobalt-soft text-cobalt-fg" },
  published: { icon: <CheckCircle2 className="size-3.5" />, tone: "bg-success-soft text-success-fg" },
  shared: { icon: <Share2 className="size-3.5" />, tone: "bg-surface-2 text-fg-muted" },
  failed: { icon: <XCircle className="size-3.5" />, tone: "bg-danger-soft text-danger-fg" },
  deployed: { icon: <Rocket className="size-3.5" />, tone: "bg-ember-soft text-ember-fg" },
};

function RecentActivity() {
  const { data, isLoading } = useActivity();
  const [expanded, setExpanded] = React.useState(false);
  const items = (data ?? []).slice(0, expanded ? 12 : 6);
  return (
    <Card>
      <CardHeader title="Recent activity" description="Creations, shares and deployments." />
      <div className="px-5 pb-4">
        {isLoading ? (
          <div className="flex flex-col gap-4 py-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-7 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-2.5 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <ol className="relative">
            <span className="absolute top-3 bottom-3 left-[13px] w-px bg-line" aria-hidden />
            <AnimatePresence initial={false}>
              {items.map((a, i) => (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="relative flex gap-3 py-2"
                >
                  <span className={cn("relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-surface", verbIcon[a.verb].tone)}>
                    {verbIcon[a.verb].icon}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="text-[13px] leading-snug">
                      <span className="text-fg-muted capitalize">{a.verb}</span>{" "}
                      {a.href ? (
                        <Link href={a.href} className="font-medium hover:underline">
                          {a.subject}
                        </Link>
                      ) : (
                        <span className="font-medium">{a.subject}</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-fg-subtle">{formatRelative(a.createdAt)}</p>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}
        {(data?.length ?? 0) > 6 && (
          <Button variant="ghost" size="xs" className="mt-1 w-full" onClick={() => setExpanded((e) => !e)}>
            {expanded ? "Show less" : "Show more"}
            <ChevronDown className={cn("transition-transform", expanded && "rotate-180")} />
          </Button>
        )}
      </div>
    </Card>
  );
}

function AgentsSnapshot() {
  const { data } = useAgents();
  const avatars = useAvatarMap();
  return (
    <Card>
      <CardHeader
        title="Agents"
        description="Live conversational personas."
        action={
          <Button asChild variant="ghost" size="xs">
            <Link href="/agents">Manage</Link>
          </Button>
        }
      />
      <ul className="flex flex-col px-3 pb-3">
        {(data ?? []).slice(0, 4).map((a) => {
          const av = avatars.get(a.avatarId);
          return (
            <li key={a.id}>
              <Link href={`/agents/${a.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2">
                <span className="relative">
                  {av ? <Portrait spec={av.portrait} framing="head" className="size-8 rounded-full" /> : <Skeleton className="size-8 rounded-full" />}
                  <span
                    className={cn(
                      "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-surface",
                      a.status === "live" ? "bg-success" : a.status === "paused" ? "bg-warning" : "bg-fg-subtle",
                    )}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{a.name}</span>
                  <span className="text-xs text-fg-subtle">{a.conversations ? `${formatCompact(a.conversations)} conversations` : "Not deployed yet"}</span>
                </span>
                <Badge tone={a.status === "live" ? "success" : a.status === "paused" ? "warning" : "neutral"} size="sm">
                  {a.status}
                </Badge>
              </Link>
            </li>
          );
        })}
        {!data && Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="mx-2 my-2 h-8" />)}
      </ul>
    </Card>
  );
}

function WelcomeBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.4, ease: ease.out }}
      className="overflow-hidden"
    >
      <div className="relative mb-6 overflow-hidden rounded-2xl border border-line bg-inverse p-6 text-inverse-fg md:p-7">
        <div className="relative z-10 max-w-lg">
          <p className="text-xs font-medium tracking-wider uppercase opacity-60">Welcome to BEAI Studio</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight md:text-2xl">Let&apos;s create your first digital human.</h2>
          <p className="mt-1.5 text-sm opacity-70">Pick a path — you can change your mind at any step without losing your work.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="accent">
              <Link href="/create?path=agent">
                <Bot /> Build an AI agent
              </Link>
            </Button>
            <Button asChild variant="ember">
              <Link href="/create?path=clone">
                <ScanFace /> Clone myself
              </Link>
            </Button>
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" className="absolute top-3 right-3 z-10 text-inverse-fg/70 hover:bg-white/10 hover:text-inverse-fg" onClick={onDismiss} aria-label="Dismiss welcome">
          <X />
        </Button>
      </div>
    </motion.div>
  );
}

export function Dashboard() {
  const user = useSessionStore((s) => s.session?.user);
  const params = useSearchParams();
  const router = useRouter();
  const [welcome, setWelcome] = React.useState(params.get("welcome") === "1");
  const first = user?.name.split(" ")[0] ?? "there";

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
      <AnimatePresence>{welcome && <WelcomeBanner onDismiss={() => { setWelcome(false); router.replace("/dashboard"); }} />}</AnimatePresence>

      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <motion.h1 initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-2xl font-semibold tracking-[-0.02em] md:text-[28px]">
            {greeting()}, {first}
          </motion.h1>
          <p className="mt-1 text-sm text-fg-muted">Here&apos;s what&apos;s happening in your studio today.</p>
        </div>
        <CreateMenu>
          <Button size="md">
            <Plus /> Create new
            <ChevronDown className="opacity-60" />
          </Button>
        </CreateMenu>
      </div>

      <div className="flex flex-col gap-8">
        <QuickActions />
        <Stats />
        <div className="grid gap-8 xl:grid-cols-[1fr_340px]">
          <ProjectsSection />
          <div className="flex flex-col gap-5">
            <RecentActivity />
            <AgentsSnapshot />
          </div>
        </div>
      </div>
    </div>
  );
}
