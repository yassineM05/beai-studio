"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, BookOpen, Bot, ChevronRight, Clapperboard, HelpCircle, Keyboard, MessageCircle, ScanFace, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/display";
import { Textarea } from "@/components/ui/input";
import { useUiStore } from "@/stores/ui";
import { toast } from "@/stores/toast";
import { sleep } from "@/lib/utils";
import { ease } from "@/lib/motion";

const GUIDES = [
  { icon: Bot, title: "Build your first AI agent", time: "5 min", href: "/create?path=agent" },
  { icon: ScanFace, title: "Clone yourself — safely", time: "8 min", href: "/create?path=clone" },
  { icon: Clapperboard, title: "Make a multi-scene video", time: "6 min", href: "/studio/new" },
];

const SHORTCUTS = [
  ["Ctrl / ⌘ K", "Search and commands"],
  ["C", "Create new persona"],
  ["[", "Collapse sidebar"],
  ["G then H", "Go to Home"],
  ["G then V", "Go to Videos"],
  ["G then A", "Go to Avatars"],
  ["G then G", "Go to Agents"],
  ["G then N", "Go to Analytics"],
];

type View = "home" | "shortcuts" | "contact";

export function HelpWidget() {
  const open = useUiStore((s) => s.helpOpen);
  const setOpen = useUiStore((s) => s.setHelpOpen);
  const router = useRouter();
  const [view, setView] = React.useState<View>("home");
  const [msg, setMsg] = React.useState("");
  const [sending, setSending] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      const t = setTimeout(() => setView("home"), 250);
      return () => clearTimeout(t);
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  return (
    <div className="fixed right-4 bottom-4 z-40 flex flex-col items-end gap-3 md:right-6 md:bottom-6">
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Help and tutorials"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.24, ease: ease.out }}
            style={{ transformOrigin: "bottom right" }}
            className="w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                {view !== "home" && (
                  <Button variant="ghost" size="icon-xs" onClick={() => setView("home")} aria-label="Back">
                    <ArrowLeft />
                  </Button>
                )}
                <p className="text-sm font-semibold">{view === "home" ? "How can we help?" : view === "shortcuts" ? "Keyboard shortcuts" : "Contact support"}</p>
              </div>
              <Button variant="ghost" size="icon-xs" onClick={() => setOpen(false)} aria-label="Close help">
                <X />
              </Button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                initial={{ opacity: 0, x: view === "home" ? -12 : 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="p-2"
              >
                {view === "home" && (
                  <>
                    <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-fg-subtle uppercase">Guided tutorials</p>
                    {GUIDES.map((g) => (
                      <button
                        key={g.title}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(g.href);
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                      >
                        <span className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-fg-muted">
                          <g.icon className="size-4" />
                        </span>
                        <span className="flex-1">
                          <span className="block text-[13px] font-medium">{g.title}</span>
                          <span className="text-xs text-fg-subtle">{g.time} · interactive</span>
                        </span>
                        <ChevronRight className="size-4 text-fg-subtle" />
                      </button>
                    ))}
                    <div className="my-1.5 h-px bg-line" />
                    {[
                      { icon: Keyboard, label: "Keyboard shortcuts", onClick: () => setView("shortcuts") },
                      { icon: BookOpen, label: "FAQ and help center", onClick: () => router.push("/#faq") },
                      { icon: MessageCircle, label: "Contact support", onClick: () => setView("contact") },
                    ].map((x) => (
                      <button key={x.label} type="button" onClick={x.onClick} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[13px] text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg">
                        <x.icon className="size-4" />
                        {x.label}
                      </button>
                    ))}
                  </>
                )}
                {view === "shortcuts" && (
                  <ul className="flex flex-col p-2">
                    {SHORTCUTS.map(([k, d]) => (
                      <li key={k} className="flex items-center justify-between py-1.5 text-[13px]">
                        <span className="text-fg-muted">{d}</span>
                        <span className="flex gap-1">
                          {k.split(" ").filter((p) => p !== "then").map((p, i) => (
                            <Kbd key={i}>{p}</Kbd>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {view === "contact" && (
                  <form
                    className="flex flex-col gap-3 p-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!msg.trim()) return;
                      setSending(true);
                      await sleep(800);
                      setSending(false);
                      setMsg("");
                      setOpen(false);
                      toast.success("Message sent", { description: "Demo mode — the help desk integration will route this to support." });
                    }}
                  >
                    <p className="text-[13px] text-fg-muted">Tell us what you&apos;re trying to do and we&apos;ll get back to you by email.</p>
                    <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Describe your question…" aria-label="Message to support" autoFocus />
                    <Button type="submit" loading={sending} disabled={!msg.trim()}>
                      <Send /> Send message
                    </Button>
                  </form>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        type="button"
        onClick={() => setOpen(!open)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        aria-label={open ? "Close help" : "Open help"}
        aria-expanded={open}
        className="flex size-11 items-center justify-center rounded-full border border-line bg-inverse text-inverse-fg shadow-lg"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={open ? "x" : "q"} initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={{ duration: 0.16 }}>
            {open ? <X className="size-5" /> : <HelpCircle className="size-5" />}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
