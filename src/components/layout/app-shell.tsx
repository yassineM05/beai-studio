"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Building2,
  ChevronsUpDown,
  Cpu,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Mail,
  Menu as MenuIcon,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Sun,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { useTheme } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/display";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
  Sheet,
  Tooltip,
} from "@/components/ui/overlay";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { NotificationBell } from "./notification-bell";

export type ShellRole = "STUDENT" | "TEACHER" | "SCHOOL_ADMIN" | "PLATFORM_ADMIN";

export type ShellUser = { name: string; email: string; role: ShellRole; schoolName: string | null };

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };

const ROLE_LABEL: Record<ShellRole, string> = {
  STUDENT: "Élève",
  TEACHER: "Professeur",
  SCHOOL_ADMIN: "Administration",
  PLATFORM_ADMIN: "Plateforme",
};

function navFor(role: ShellRole): NavItem[] {
  switch (role) {
    case "STUDENT":
      return [{ href: "/eleve", label: "Mes professeurs", icon: GraduationCap }];
    case "TEACHER":
      return [{ href: "/prof", label: "Mon avatar", icon: UserRound }];
    default:
      return [
        { href: "/admin", label: "Tableau de bord", icon: LayoutGrid, exact: true },
        { href: "/admin/professeurs", label: "Professeurs", icon: UsersRound },
        { href: "/admin/etablissements", label: "Établissements", icon: Building2 },
        { href: "/admin/audit", label: "Journal d'audit", icon: ScrollText },
        { href: "/admin/moteurs-ia", label: "Moteurs IA", icon: Cpu },
      ];
  }
}

function NavLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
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
          className="border-line bg-surface absolute inset-0 rounded-lg border shadow-xs"
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      )}
      {!active && (
        <span className="bg-surface-2 absolute inset-0 rounded-lg opacity-0 transition-opacity group-hover:opacity-100" />
      )}
      <item.icon
        className={cn(
          "relative z-10 size-[18px] shrink-0 transition-colors",
          active ? "text-fg" : "text-fg-subtle group-hover:text-fg-muted",
        )}
      />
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

function UserMenu({ user, collapsed }: { user: ShellUser; collapsed: boolean }) {
  const router = useRouter();
  const { resolved, setTheme } = useTheme();
  const [leaving, setLeaving] = React.useState(false);

  const signOut = async () => {
    setLeaving(true);
    await authClient.signOut();
    router.replace("/connexion");
    router.refresh();
  };

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "hover:bg-surface-2 flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors",
            collapsed && "justify-center",
          )}
          aria-label="Menu du compte"
        >
          <UserAvatar name={user.name} size={30} />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{user.name}</span>
                <span className="text-fg-subtle block truncate text-[11.5px]">
                  {ROLE_LABEL[user.role]}
                  {user.schoolName ? ` · ${user.schoolName}` : ""}
                </span>
              </span>
              <ChevronsUpDown className="text-fg-subtle size-4 shrink-0" />
            </>
          )}
        </button>
      </MenuTrigger>
      <MenuContent align="start" side="top" className="w-60">
        <MenuLabel className="normal-case">{user.email}</MenuLabel>
        <MenuSeparator />
        <MenuItem
          icon={resolved === "dark" ? <Sun /> : <Moon />}
          onSelect={() => setTheme(resolved === "dark" ? "light" : "dark")}
        >
          {resolved === "dark" ? "Thème clair" : "Thème sombre"}
        </MenuItem>
        {process.env.NODE_ENV !== "production" && (
          <MenuItem icon={<Mail />} onSelect={() => router.push("/dev/emails")}>
            Boîte mail de dev
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem icon={<LogOut />} disabled={leaving} onSelect={signOut}>
          Se déconnecter
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function SidebarContent({
  user,
  collapsed = false,
  onNavigate,
}: {
  user: ShellUser;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const toggle = useUiStore((s) => s.toggleSidebar);
  const nav = navFor(user.role);
  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between px-1")}>
        <Link href={nav[0].href} onClick={onNavigate} className="rounded-md" aria-label="Accueil">
          {collapsed ? <LogoMark className="text-inverse" /> : <Logo />}
        </Link>
        {!collapsed && (
          <div className="flex items-center gap-0.5">
            <NotificationBell />
            <Tooltip content="Réduire le menu">
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={toggle}
                aria-label="Réduire le menu"
                className="hidden lg:inline-flex"
              >
                <PanelLeftClose />
              </Button>
            </Tooltip>
          </div>
        )}
      </div>
      {collapsed && <NotificationBell className="mx-auto -mt-3" />}

      <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
        {nav.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        {collapsed && (
          <Tooltip content="Agrandir le menu" side="right">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggle}
              aria-label="Agrandir le menu"
              className="mx-auto"
            >
              <PanelLeftOpen />
            </Button>
          </Tooltip>
        )}
        <UserMenu user={user} collapsed={collapsed} />
      </div>
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const mobileOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileOpen = useUiStore((s) => s.setMobileNavOpen);
  const pathname = usePathname();

  React.useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);

  return (
    <div className="flex min-h-dvh">
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 68 : 248 }}
        transition={{ type: "spring", stiffness: 420, damping: 40 }}
        className="border-line bg-canvas sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r lg:block print:hidden"
      >
        <SidebarContent user={user} collapsed={collapsed} />
      </motion.aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-line bg-canvas/85 sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-4 backdrop-blur lg:hidden print:hidden">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu"
          >
            <MenuIcon />
          </Button>
          <Logo />
          <NotificationBell className="ml-auto" side="bottom" />
        </header>
        <main id="main" className="flex-1 pb-16">
          {children}
        </main>
      </div>

      <Sheet
        open={mobileOpen}
        onOpenChange={setMobileOpen}
        title="Navigation"
        side="left"
        hideHeader
        className="bg-canvas"
      >
        <SidebarContent user={user} onNavigate={() => setMobileOpen(false)} />
      </Sheet>
    </div>
  );
}
