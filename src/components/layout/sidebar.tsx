"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { HelpCircle, PanelLeftClose, PanelLeftOpen, Plus, Zap } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/display";
import { Tooltip } from "@/components/ui/overlay";
import { useUsage } from "@/hooks/queries";
import { useUiStore } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { formatNumber, daysUntil } from "@/lib/format";
import { PRIMARY_NAV, SECONDARY_NAV, type NavItem } from "./nav-config";
import { CreateMenu } from "./create-menu";

function NavLink({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors duration-150",
        active ? "text-fg" : "text-fg-muted hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-lg border border-line bg-surface shadow-xs"
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      )}
      {!active && <span className="absolute inset-0 rounded-lg bg-surface-2 opacity-0 transition-opacity group-hover:opacity-100" />}
      <item.icon className={cn("relative z-10 size-[18px] shrink-0 transition-colors", active ? "text-fg" : "text-fg-subtle group-hover:text-fg-muted")} />
      {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
    </Link>
  );
  return collapsed ? (
    <Tooltip content={item.label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}

function CreditsCard({ collapsed }: { collapsed: boolean }) {
  const { data } = useUsage();
  if (!data) return <div className="skeleton h-[92px] rounded-xl" />;
  const left = data.creditsTotal - data.creditsUsed;
  const pct = data.creditsUsed / data.creditsTotal;
  const days = daysUntil(data.renewsAt);
  if (collapsed)
    return (
      <Tooltip content={`${formatNumber(left)} credits left`} side="right">
        <Link href="/settings/billing" className="mx-auto flex size-9 items-center justify-center rounded-lg text-fg-subtle hover:bg-surface-2 hover:text-fg">
          <Zap className="size-[18px]" />
        </Link>
      </Tooltip>
    );
  return (
    <div className="rounded-xl border border-line bg-surface p-3 edge-highlight">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-medium text-fg">
          <Zap className="size-3.5 text-warning" /> Credits
        </span>
        <span className="tabular text-fg-muted">
          {formatNumber(left)} <span className="text-fg-subtle">/ {formatNumber(data.creditsTotal)}</span>
        </span>
      </div>
      <Progress value={pct} size="sm" tone={pct > 0.85 ? "danger" : pct > 0.6 ? "warning" : "cobalt"} className="mt-2.5" label="Credits used" />
      <div className="mt-2.5 flex items-center justify-between text-[11.5px]">
        <span className="text-fg-subtle">Renews in {days} days</span>
        <Link href="/settings/billing" className="font-medium text-cobalt-fg hover:underline">
          Upgrade
        </Link>
      </div>
    </div>
  );
}

export function SidebarContent({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const toggle = useUiStore((s) => s.toggleSidebar);
  const setHelpOpen = useUiStore((s) => s.setHelpOpen);
  return (
    <div className="flex h-full flex-col gap-5 px-3 py-4">
      <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between px-1")}>
        <Link href="/dashboard" onClick={onNavigate} className="rounded-md" aria-label="BEAI Studio home">
          {collapsed ? <LogoMark className="text-inverse" /> : <Logo />}
        </Link>
        {!collapsed && (
          <Tooltip content="Collapse sidebar" shortcut="[">
            <Button variant="ghost" size="icon-xs" onClick={toggle} aria-label="Collapse sidebar" className="hidden lg:inline-flex">
              <PanelLeftClose />
            </Button>
          </Tooltip>
        )}
      </div>

      <CreateMenu collapsed={collapsed}>
        {collapsed ? (
          <Button size="icon" aria-label="Create new" className="mx-auto">
            <Plus />
          </Button>
        ) : (
          <Button className="w-full justify-start gap-2.5">
            <Plus /> Create new
            <span className="ml-auto font-mono text-[10px] opacity-60">C</span>
          </Button>
        )}
      </CreateMenu>

      <nav aria-label="Primary" className="flex flex-col gap-0.5">
        {PRIMARY_NAV.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          {SECONDARY_NAV.map((item) => (
            <NavLink key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className={cn(
              "flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg",
              collapsed && "justify-center px-0",
            )}
            aria-label="Help and tutorials"
          >
            <HelpCircle className="size-[18px] text-fg-subtle" />
            {!collapsed && "Help & tutorials"}
          </button>
        </div>
        <CreditsCard collapsed={collapsed} />
        {collapsed && (
          <Tooltip content="Expand sidebar" side="right" shortcut="[">
            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label="Expand sidebar" className="mx-auto">
              <PanelLeftOpen />
            </Button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 68 : 248 }}
      transition={{ type: "spring", stiffness: 420, damping: 40 }}
      className="sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r border-line bg-canvas lg:block"
    >
      <SidebarContent collapsed={collapsed} />
    </motion.aside>
  );
}
