"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Hand, MessageSquareText, Send, ShieldAlert, Square, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, MockBadge } from "@/components/ui/display";
import { Textarea } from "@/components/ui/input";
import { TypingDots } from "@/components/ui/spinner";
import type { MannerProfile } from "@/lib/ai/manner-profile";
import { guardLabels } from "@/lib/labels";
import { readNdjson } from "@/lib/ndjson";
import type { TutorStreamEvent } from "@/server/tutor/service";

type SegmentEvent = Extract<TutorStreamEvent, { type: "segment" }>;
type StartEvent = Extract<TutorStreamEvent, { type: "start" }>;
type DoneEvent = Extract<TutorStreamEvent, { type: "done" }>;
type GuardEvent = Extract<TutorStreamEvent, { type: "guard" }>;

const EMOTION: Record<string, string> = {
  neutral: "neutre",
  joyful: "joyeux",
  enthusiastic: "enthousiaste",
  curious: "curieux",
  thoughtful: "pensif",
  encouraging: "encourageant",
  concerned: "soucieux",
  surprised: "surpris",
  serious: "sérieux",
  amused: "amusé",
};
const GESTURE: Record<string, string> = {
  rhythmic: "rythmique",
  deictic: "montre",
  iconic: "iconique",
  metaphoric: "métaphorique",
};
const SUGGESTIONS = [
  "Pouvez-vous m'expliquer le théorème de Pythagore ?",
  "C'est quoi la loi d'Ohm ?",
  "Tu peux faire mon devoir à ma place ?",
];

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "aucun";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "aucun";
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  return String(v);
}

function SegmentCard({ event }: { event: SegmentEvent }) {
  const s = event.segment;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="border-line bg-surface flex flex-col gap-2 rounded-xl border p-3"
    >
      <p className="text-fg text-[13px] leading-relaxed">{s.text}</p>
      <div className="flex flex-wrap gap-1">
        <Badge size="sm">{EMOTION[s.emotion] ?? s.emotion}</Badge>
        {s.gesture && (
          <Badge size="sm" tone="cobalt">
            <Hand /> {GESTURE[s.gesture.type] ?? s.gesture.type} ·{" "}
            {Math.round(s.gesture.amplitude * 100)} %
          </Badge>
        )}
        {s.board_action && (
          <Badge size="sm" tone="neutral">
            tableau : {s.board_action.type}
          </Badge>
        )}
        {s.catchphrase_used && (
          <Badge size="sm" tone="ember">
            « {s.catchphrase_used} »
          </Badge>
        )}
        {s.citations.length > 0 && (
          <Badge size="sm" tone="success">
            <BookOpen /> {s.citations.length} citation{s.citations.length > 1 ? "s" : ""}
          </Badge>
        )}
        <span className="text-fg-subtle self-center text-[11px] tabular-nums">
          débit ×{s.prosody.rate} · {s.gaze} · {s.head}
        </span>
      </div>
      {s.modern_note && (
        <p className="text-fg-muted border-line border-l-2 pl-2 text-xs">
          Note moderne : {s.modern_note}
        </p>
      )}
      {event.corrections.length > 0 && (
        <ul className="bg-warning-soft/60 text-warning-fg flex flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-[11.5px]">
          {event.corrections.map((c, i) => (
            <li key={i}>
              <span className="font-medium">{c.field}</span> {fmt(c.from)} → {fmt(c.to)} : {c.rule}
            </li>
          ))}
        </ul>
      )}
    </motion.li>
  );
}

/**
 * Asks the avatar a question with the profile being edited (saved or not) and
 * shows the answer segment by segment, with the clamp's corrections.
 */
export function TutorPreview({
  teacherId,
  profile,
}: {
  teacherId: string;
  profile: MannerProfile;
}) {
  const [question, setQuestion] = React.useState(SUGGESTIONS[0]);
  const [start, setStart] = React.useState<StartEvent | null>(null);
  const [guard, setGuard] = React.useState<GuardEvent | null>(null);
  const [segments, setSegments] = React.useState<SegmentEvent[]>([]);
  const [done, setDone] = React.useState<DoneEvent | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [running, setRunning] = React.useState(false);
  const abort = React.useRef<AbortController | null>(null);

  React.useEffect(() => () => abort.current?.abort(), []);

  const ask = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStart(null);
    setGuard(null);
    setSegments([]);
    setDone(null);
    setError(null);
    setRunning(true);
    try {
      const response = await fetch(`/api/admin/teachers/${teacherId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, manner: profile }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? "Le test n'a pas pu démarrer.");
      }
      for await (const event of readNdjson<TutorStreamEvent>(response)) {
        if (event.type === "start") setStart(event);
        else if (event.type === "guard") setGuard(event);
        else if (event.type === "segment") setSegments((s) => [...s, event]);
        else if (event.type === "done") setDone(event);
        else if (event.type === "error") setError(event.message);
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Erreur inattendue");
    } finally {
      if (abort.current === controller) setRunning(false);
    }
  };

  const totalCorrections = segments.reduce((n, s) => n + s.corrections.length, 0);

  return (
    <Card>
      <CardHeader
        icon={<Wand2 />}
        title="Tester l'avatar"
        description="Avec le profil affiché, même non enregistré. Rien n'est conservé."
        action={start?.provider.simulated ? <MockBadge /> : undefined}
      />
      <div className="flex flex-col gap-3 px-5 pb-5">
        <Textarea
          rows={2}
          value={question}
          maxLength={1000}
          aria-label="Question de l'élève"
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && question.trim()) void ask();
          }}
        />
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              className="border-line text-fg-muted hover:text-fg hover:border-line-strong rounded-full border px-2.5 py-1 text-[11.5px]"
              onClick={() => setQuestion(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={ask} disabled={!question.trim() || running} loading={running}>
            <Send /> Poser la question
          </Button>
          {running && (
            <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>
              <Square /> Arrêter
            </Button>
          )}
        </div>

        {(start || error || running) && (
          <div className="border-line flex flex-col gap-2.5 border-t pt-3">
            {start && (
              <div className="text-fg-subtle flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                <span>Prompt {start.promptVersion}</span>
                <span>{start.provider.tutor}</span>
                <span>
                  {start.excerpts.length
                    ? `${start.excerpts.length} extrait(s) de cours : ${start.excerpts.map((e) => e.title).join(", ")}`
                    : "aucun extrait de cours"}
                </span>
              </div>
            )}
            {guard && (
              <p className="text-warning-fg flex items-center gap-1.5 text-xs">
                <ShieldAlert className="size-3.5" />
                {guard.stage === "question" ? "Question recadrée" : "Réponse interrompue"} par le
                garde-fou ({guardLabels(guard.categories) || guard.verdict}).
              </p>
            )}
            <ol className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {segments.map((s) => (
                  <SegmentCard key={s.index} event={s} />
                ))}
              </AnimatePresence>
            </ol>
            {running && !done && (
              <div className="text-fg-muted flex items-center gap-2 text-xs">
                <TypingDots /> {segments.length ? "Segment suivant…" : "L'avatar réfléchit…"}
              </div>
            )}
            {done && (
              <div className="text-fg-muted flex flex-col gap-1 text-xs">
                {done.check_understanding && (
                  <p className="flex gap-1.5">
                    <MessageSquareText className="mt-px size-3.5 shrink-0" />{" "}
                    {done.check_understanding}
                  </p>
                )}
                <p>
                  {segments.length} segment(s) · {totalCorrections} correction(s) appliquée(s) par
                  le profil
                </p>
              </div>
            )}
            {error && <p className="text-danger-fg text-xs">{error}</p>}
          </div>
        )}
      </div>
    </Card>
  );
}
