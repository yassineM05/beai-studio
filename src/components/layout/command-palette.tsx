"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Bot, Clapperboard, CornerDownLeft, FileVideo, Moon, ScanFace, Search, Sun, Upload } from "lucide-react";
import { useTheme } from "@/components/providers";
import { useProjects } from "@/hooks/queries";
import { useUiStore } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { PRIMARY_NAV, SECONDARY_NAV } from "./nav-config";

interface Command {
  id: string;
  label: string;
  group: string;
  icon: React.ReactNode;
  hint?: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const router = useRouter();
  const { setTheme, resolved } = useTheme();
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const { data: projects = [] } = useProjects();
  const listRef = React.useRef<HTMLDivElement>(null);

  // Global shortcuts: Ctrl/⌘+K, "c" to create, "[" for sidebar, "g x" to jump.
  React.useEffect(() => {
    let lastG = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.closest("input, textarea, [contenteditable=true], [role=dialog]");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useUiStore.getState().commandOpen);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "[") toggleSidebar();
      if (e.key === "c") router.push("/create");
      if (e.key === "g") {
        lastG = Date.now();
        return;
      }
      if (Date.now() - lastG < 900) {
        const map: Record<string, string> = { h: "/dashboard", v: "/videos", s: "/studio", a: "/avatars", g: "/agents", n: "/analytics" };
        if (map[e.key]) router.push(map[e.key]);
        lastG = 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, setOpen, toggleSidebar]);

  const go = React.useCallback(
    (href: string) => () => {
      setOpen(false);
      router.push(href);
    },
    [router, setOpen],
  );

  const commands: Command[] = React.useMemo(
    () => [
      { id: "c-agent", group: "Create", label: "Create an AI agent", icon: <Bot />, run: go("/create?path=agent") },
      { id: "c-clone", group: "Create", label: "Clone myself (digital twin)", icon: <ScanFace />, run: go("/create?path=clone") },
      { id: "c-video", group: "Create", label: "New AI video", icon: <Clapperboard />, run: go("/studio/new") },
      { id: "c-upload", group: "Create", label: "Upload an avatar", icon: <Upload />, run: go("/avatars?upload=1") },
      ...[...PRIMARY_NAV, ...SECONDARY_NAV].map((n) => ({
        id: `n-${n.href}`,
        group: "Go to",
        label: n.label,
        icon: <n.icon />,
        hint: n.shortcut,
        run: go(n.href),
      })),
      ...projects.slice(0, 30).map((p) => ({
        id: `p-${p.id}`,
        group: "Projects",
        label: p.title,
        icon: <FileVideo />,
        hint: p.status,
        run: go(p.kind === "agent" ? "/agents" : `/videos/${p.id}`),
      })),
      {
        id: "t-theme",
        group: "Preferences",
        label: resolved === "dark" ? "Switch to light theme" : "Switch to dark theme",
        icon: resolved === "dark" ? <Sun /> : <Moon />,
        run: () => {
          setTheme(resolved === "dark" ? "light" : "dark");
          setOpen(false);
        },
      },
    ],
    [go, projects, resolved, setTheme, setOpen],
  );

  const filtered = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? commands.filter((c) => c.label.toLowerCase().includes(s) || c.group.toLowerCase().includes(s)) : commands.filter((c) => c.group !== "Projects" || commands.indexOf(c) < 14);
    return list.slice(0, 40);
  }, [commands, q]);

  // Reset selection when the query changes or the palette reopens (derived-state reset).
  const [last, setLast] = React.useState({ q, open });
  if (last.q !== q || last.open !== open) {
    setLast({ q, open });
    setActive(0);
    if (!open && q) setQ("");
  }
  React.useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const groups = filtered.reduce<Record<string, { c: Command; i: number }[]>>((acc, c, i) => {
    (acc[c.group] ??= []).push({ c, i });
    return acc;
  }, {});

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-overlay data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
        <DialogPrimitive.Content
          className="fixed top-[14vh] left-1/2 z-[60] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl outline-none data-[state=closed]:animate-dialog-out data-[state=open]:animate-dialog-in"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(filtered.length - 1, a + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            }
            if (e.key === "Enter") {
              e.preventDefault();
              filtered[active]?.run();
            }
          }}
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Search pages, projects and actions</DialogPrimitive.Description>
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search className="size-4 text-fg-subtle" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search pages, projects and actions…"
              className="h-13 flex-1 bg-transparent py-4 text-[15px] outline-none placeholder:text-fg-subtle"
              role="combobox"
              aria-expanded
              aria-controls="cmd-list"
              aria-activedescendant={filtered[active] ? `cmd-${filtered[active].id}` : undefined}
            />
          </div>
          <div ref={listRef} id="cmd-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {filtered.length === 0 && <p className="px-3 py-10 text-center text-sm text-fg-muted">No results for “{q}”.</p>}
            {Object.entries(groups).map(([group, items]) => (
              <div key={group} className="mb-1">
                <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{group}</p>
                {items.map(({ c, i }) => (
                  <button
                    key={c.id}
                    id={`cmd-${c.id}`}
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    onMouseMove={() => setActive(i)}
                    onClick={c.run}
                    className={cn(
                      "relative flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] [&_svg]:size-4",
                      i === active ? "text-fg" : "text-fg-muted",
                    )}
                  >
                    {i === active && (
                      <motion.span layoutId="cmd-active" className="absolute inset-0 rounded-lg bg-surface-2" transition={{ type: "spring", stiffness: 600, damping: 45 }} />
                    )}
                    <span className="relative text-fg-subtle">{c.icon}</span>
                    <span className="relative flex-1 truncate">{c.label}</span>
                    {c.hint && <span className="relative font-mono text-[10.5px] text-fg-subtle capitalize">{c.hint}</span>}
                    <AnimatePresence>
                      {i === active && (
                        <motion.span initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="relative">
                          <ArrowRight className="text-fg-subtle" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-[11.5px] text-fg-subtle">
            <span className="flex items-center gap-1.5">
              <CornerDownLeft className="size-3" /> to select
            </span>
            <span>↑↓ to navigate</span>
            <span>Esc to close</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
