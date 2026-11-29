"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, BookOpen, FlaskConical, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TypingDots } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/overlay";
import { Portrait } from "@/components/media/portrait";
import { services } from "@/services";
import { cn } from "@/lib/utils";
import type { AgentReply, Avatar, KnowledgeSource, RetrievalSettings } from "@/types/domain";

interface Message {
  id: string;
  role: "user" | "agent";
  text: string;
  reply?: AgentReply;
}

const SUGGESTIONS = ["What's your return policy?", "How long does shipping take?", "What are your opening hours?", "Can I talk to a person?"];

/**
 * Test playground for an agent configuration. Replies come from the active
 * service adapter — in demo mode they are canned, keyword-matched responses
 * and every one is labelled "Simulated".
 */
export function Playground({
  agentName,
  greeting,
  sources,
  retrieval,
  avatar,
  className,
  onSpeakingChange,
  height = "h-[420px]",
}: {
  agentName: string;
  greeting?: string;
  sources: KnowledgeSource[];
  retrieval: RetrievalSettings;
  avatar?: Avatar;
  className?: string;
  onSpeakingChange?: (v: boolean) => void;
  height?: string;
}) {
  const initial = React.useMemo<Message[]>(
    () => (greeting ? [{ id: "greet", role: "agent", text: greeting }] : []),
    [greeting],
  );
  const [messages, setMessages] = React.useState<Message[]>(initial);
  const [input, setInput] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const scroller = React.useRef<HTMLDivElement>(null);
  const ready = sources.filter((s) => s.status === "ready");

  const [lastInitial, setLastInitial] = React.useState(initial);
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setMessages(initial);
  }
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || pending) return;
    setInput("");
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", text: question }]);
    setPending(true);
    try {
      const reply = await services.agents.ask({ question, sources: ready, retrieval, agentName });
      setMessages((m) => [...m, { id: `a${Date.now()}`, role: "agent", text: reply.text, reply }]);
      onSpeakingChange?.(true);
      setTimeout(() => onSpeakingChange?.(false), Math.min(6000, 1200 + reply.text.length * 25));
    } catch {
      setMessages((m) => [...m, { id: `e${Date.now()}`, role: "agent", text: "Something went wrong reaching the agent service. Try again." }]);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border border-line bg-surface", className)}>
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        {avatar && <Portrait spec={avatar.portrait} style={avatar.style} framing="head" speaking={pending} className="size-7 rounded-full" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{agentName || "Your agent"}</p>
          <p className="text-[11px] text-fg-subtle">
            {ready.length} of {sources.length} sources ready · top-{retrieval.topK}
          </p>
        </div>
        <Tooltip content="Replies here are simulated by the demo adapter — no language model is called.">
          <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-[10.5px] font-medium text-warning-fg">
            <FlaskConical className="size-3" /> Simulated
          </span>
        </Tooltip>
        <Tooltip content="Clear conversation">
          <Button variant="ghost" size="icon-xs" aria-label="Clear conversation" onClick={() => setMessages(initial)} disabled={messages.length === initial.length}>
            <RotateCcw />
          </Button>
        </Tooltip>
      </div>

      <div ref={scroller} className={cn("flex flex-col gap-3 overflow-y-auto px-4 py-4", height)} aria-live="polite">
        {messages.length === 0 && !pending && (
          <div className="m-auto max-w-xs text-center">
            <p className="text-sm font-medium">Test before you publish</p>
            <p className="mt-1 text-xs text-fg-muted">Ask something your visitors would. Answers cite the source they came from.</p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className={cn("flex max-w-[88%] flex-col gap-1.5", m.role === "user" ? "self-end items-end" : "self-start")}
            >
              <div
                className={cn(
                  "rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed",
                  m.role === "user" ? "rounded-br-md bg-fg text-canvas" : "rounded-bl-md bg-surface-2 text-fg",
                )}
              >
                {m.text}
              </div>
              {m.reply && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-subtle">
                  {m.reply.citations.map((c) => (
                    <span key={c.sourceId + c.location} className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5">
                      <BookOpen className="size-3 shrink-0" />
                      <span className="truncate">{c.sourceName}</span>
                      <span className="shrink-0 opacity-70">· {c.location}</span>
                    </span>
                  ))}
                  <span>
                    {m.reply.confidence} confidence · {m.reply.latencyMs} ms
                  </span>
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {pending && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="self-start rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3">
            <TypingDots />
          </motion.div>
        )}
      </div>

      {messages.length <= initial.length && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-3">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line px-2.5 py-1 text-xs text-fg-muted transition-colors hover:border-line-strong hover:text-fg">
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="flex items-center gap-2 border-t border-line p-2.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a test question…"
          aria-label="Test question"
          className="h-9 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-sm outline-none placeholder:text-fg-subtle"
        />
        <Button type="submit" size="icon-sm" aria-label="Send" disabled={!input.trim() || pending}>
          <ArrowUp />
        </Button>
      </form>
    </div>
  );
}
