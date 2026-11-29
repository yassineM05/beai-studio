"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  Info,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
  User,
  XCircle,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Kbd, UserAvatar } from "@/components/ui/display";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
} from "@/components/ui/overlay";
import { useTheme } from "@/components/providers";
import { qk, useNotifications } from "@/hooks/queries";
import { services, isDemoMode } from "@/services";
import { useSessionStore } from "@/stores/session";
import { useUiStore } from "@/stores/ui";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { titleForPath } from "./nav-config";
import { JobsIndicator } from "./jobs-tray";

const kindIcon = {
  success: <CheckCircle2 className="size-4 text-success" />,
  error: <XCircle className="size-4 text-danger" />,
  warning: <AlertTriangle className="size-4 text-warning" />,
  info: <Info className="size-4 text-cobalt" />,
};

function Notifications() {
  const { data = [] } = useNotifications();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const unread = data.filter((n) => !n.read).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Notifications">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative">
            <motion.span
              key={unread}
              animate={unread ? { rotate: [0, -14, 12, -8, 6, 0] } : {}}
              transition={{ duration: 0.6 }}
              className="inline-flex"
            >
              <Bell />
            </motion.span>
            <AnimatePresence>
              {unread > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  className="absolute top-1 right-1 flex size-3.5 items-center justify-center rounded-full bg-ember text-[9px] font-semibold text-on-ember ring-2 ring-canvas"
                >
                  {unread}
                </motion.span>
              )}
            </AnimatePresence>
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[min(380px,calc(100vw-1.5rem))]">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <Button
            variant="ghost"
            size="xs"
            disabled={!unread}
            onClick={async () => {
              qc.setQueryData(qk.notifications, data.map((n) => ({ ...n, read: true })));
              await services.activity.markAllRead();
            }}
          >
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <ul className="max-h-[420px] overflow-y-auto p-1.5">
          {data.length === 0 && <li className="px-4 py-10 text-center text-sm text-fg-muted">You&apos;re all caught up.</li>}
          {data.map((n, i) => (
            <motion.li key={n.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <button
                type="button"
                onClick={() => {
                  services.activity.markRead(n.id);
                  qc.setQueryData(qk.notifications, data.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                  setOpen(false);
                  if (n.href) router.push(n.href);
                }}
                className="flex w-full gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-surface-2"
              >
                <span className="mt-0.5">{kindIcon[n.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">{n.title}</span>
                    <span className="shrink-0 text-[11px] text-fg-subtle">{formatRelative(n.createdAt)}</span>
                  </span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-muted">{n.body}</span>
                </span>
                {!n.read && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-cobalt" aria-label="Unread" />}
              </button>
            </motion.li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const { theme, setTheme, resolved } = useTheme();
  const next = theme === "light" ? "dark" : theme === "dark" ? "system" : "light";
  const Icon = theme === "system" ? Monitor : resolved === "dark" ? Moon : Sun;
  return (
    <Tooltip content={`Theme: ${theme} — switch to ${next}`}>
      <Button variant="ghost" size="icon-sm" onClick={() => setTheme(next)} aria-label={`Switch to ${next} theme`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: 90, scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="inline-flex"
          >
            <Icon />
          </motion.span>
        </AnimatePresence>
      </Button>
    </Tooltip>
  );
}

function UserMenu() {
  const session = useSessionStore((s) => s.session);
  const setSession = useSessionStore((s) => s.setSession);
  const router = useRouter();
  const { setTheme } = useTheme();
  const name = session?.user.name ?? "Guest";
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" className="rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt" aria-label="Account menu">
          <UserAvatar name={name} size={30} />
        </button>
      </MenuTrigger>
      <MenuContent className="w-60">
        <div className="flex items-center gap-3 px-2 py-2">
          <UserAvatar name={name} size={34} />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium">{name}</p>
            <p className="truncate text-xs text-fg-subtle">{session?.user.email}</p>
          </div>
        </div>
        <MenuSeparator />
        <MenuItem icon={<User />} onSelect={() => router.push("/settings/profile")}>Profile</MenuItem>
        <MenuItem icon={<Settings />} onSelect={() => router.push("/settings")}>Settings</MenuItem>
        <MenuItem icon={<CreditCard />} onSelect={() => router.push("/settings/billing")}>Billing & plan</MenuItem>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        <MenuItem icon={<Sun />} onSelect={() => setTheme("light")}>Light</MenuItem>
        <MenuItem icon={<Moon />} onSelect={() => setTheme("dark")}>Dark</MenuItem>
        <MenuItem icon={<Monitor />} onSelect={() => setTheme("system")}>System</MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<LogOut />}
          onSelect={async () => {
            await services.auth.signOut();
            setSession(null);
            router.push("/sign-in");
          }}
        >
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function DemoPill({ className }: { className?: string }) {
  if (!isDemoMode) return null;
  return (
    <Tooltip content="Mock services are active. AI results, progress and data are simulated in the browser. Configure in Settings → Preferences.">
      <Link
        href="/settings/preferences"
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-warning/45 bg-warning-soft px-2.5 text-[11.5px] font-medium text-warning-fg transition-colors hover:border-warning",
          className,
        )}
      >
        <FlaskConical className="size-3.5" />
        Demo mode
      </Link>
    </Tooltip>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const title = titleForPath(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-3 px-4 md:px-6">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">
          <MenuIcon />
        </Button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={title}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="text-sm font-semibold tracking-tight"
          >
            {title}
          </motion.p>
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="ml-auto hidden h-8 w-64 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg-subtle shadow-xs transition-colors hover:border-line-strong hover:text-fg-muted md:flex"
        >
          <Search className="size-4" />
          Search or jump to…
          <span className="ml-auto flex gap-0.5">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        <Button variant="ghost" size="icon-sm" className="ml-auto md:hidden" onClick={() => setCommandOpen(true)} aria-label="Search">
          <Search />
        </Button>

        <div className="flex items-center gap-1">
          <DemoPill className="mr-1 hidden sm:inline-flex" />
          <JobsIndicator />
          <Notifications />
          <ThemeToggle />
          <div className="ml-1.5">
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
