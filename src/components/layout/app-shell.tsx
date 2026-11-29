"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Sheet } from "@/components/ui/overlay";
import { LogoMark } from "@/components/brand/logo";
import { isDemoMode } from "@/services";
import { onNotification } from "@/services/mock/db";
import { useSessionHydrated, useSessionStore } from "@/stores/session";
import { useUiStore } from "@/stores/ui";
import { CommandPalette } from "./command-palette";
import { HelpWidget } from "./help-widget";
import { JobsWatcher } from "./jobs-tray";
import { Sidebar, SidebarContent } from "./sidebar";
import { Topbar } from "./topbar";
import { cn } from "@/lib/utils";

/** Redirects to sign-in when there is no session, without flashing protected UI. */
export function RequireSession({ children }: { children: React.ReactNode }) {
  const hydrated = useSessionHydrated();
  const session = useSessionStore((s) => s.session);
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    if (hydrated && !session) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, session, router, pathname]);

  if (!hydrated || !session)
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy>
        <LogoMark className="text-inverse size-9 animate-pulse" />
      </div>
    );
  return <>{children}</>;
}

function LiveBridge() {
  const qc = useQueryClient();
  React.useEffect(() => {
    if (!isDemoMode) return;
    return onNotification(() => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["avatars"] });
    });
  }, [qc]);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const mobileOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileOpen = useUiStore((s) => s.setMobileNavOpen);
  const pathname = usePathname();

  React.useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);
  // The studio editor is a full-height workspace; the floating help button would sit on its inspector.
  const fullBleed = /^\/studio\/(?!new$)[^/]+$/.test(pathname);

  return (
    <RequireSession>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main id="main" className={cn("flex-1", !fullBleed && "pb-20")}>
            {children}
          </main>
        </div>
      </div>
      <Sheet
        open={mobileOpen}
        onOpenChange={setMobileOpen}
        title="Navigation"
        side="left"
        hideHeader
        className="bg-canvas"
      >
        <SidebarContent onNavigate={() => setMobileOpen(false)} />
      </Sheet>
      <CommandPalette />
      {!fullBleed && <HelpWidget />}
      <JobsWatcher />
      <LiveBridge />
    </RequireSession>
  );
}
