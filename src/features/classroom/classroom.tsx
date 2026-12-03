"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  Camera,
  DoorOpen,
  History,
  Landmark,
  Loader2,
  Mic,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, MockBadge } from "@/components/ui/display";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog, Select, Sheet, Tooltip } from "@/components/ui/overlay";
import { TypingDots } from "@/components/ui/spinner";
import { SegmentedControl } from "@/components/ui/tabs";
import { useMicRecorder } from "@/hooks/use-media";
import { SPEECH_LIMITS, type VoiceInfo } from "@/lib/ai/speech";
import { tokenize } from "@/lib/ai/text-timing";
import { lifeSpan } from "@/lib/years";
import type { TutorSegment } from "@/lib/ai/tutor-response";
import { formatClock, formatRelative } from "@/lib/format";
import { guardLabels } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { ClassroomView, ConversationSummary } from "@/server/tutor/classroom";
import * as classroomApi from "./api";
import { ClassroomEngine, localVoices, type Speaking, type VoiceMode } from "./engine";
import type { CameraShot, StageStatus } from "./stage";

const Stage = dynamic(() => import("./stage"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-stone-600">Préparation de la salle…</div>,
});

type Turn = {
  key: string;
  /** null for the greeting. */
  question: string | null;
  segments: { id: string; segment: TutorSegment }[];
  status: "waiting" | "streaming" | "done" | "error";
  messageId: string | null;
  check: string | null;
  guarded: string[] | null;
  error: string | null;
};

const VOICE_STORAGE = "beai.classroom.voice";

const VOICE_LABEL: Record<VoiceInfo["kind"], string> = {
  cloned: "Voix clonée du professeur (avec son accord)",
  library: "Voix de synthèse choisie pour cet avatar",
  fallback: "Voix de synthèse générique : la voix de ce professeur n'est pas disponible",
};

function newKey() {
  return Math.random().toString(36).slice(2, 10);
}

/** Text split into spoken words (same tokenizer as the timings) and the bits between. */
function splitWords(text: string): { text: string; word: number | null }[] {
  const parts: { text: string; word: number | null }[] = [];
  let from = 0;
  let index = 0;
  for (const token of tokenize(text)) {
    if (token.kind !== "word") continue;
    const at = text.indexOf(token.text, from);
    if (at < 0) continue;
    if (at > from) parts.push({ text: text.slice(from, at), word: null });
    parts.push({ text: token.text, word: index++ });
    from = at + token.text.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), word: null });
  return parts;
}

function SpokenText({ text, word }: { text: string; word: number | null | undefined }) {
  const parts = React.useMemo(() => splitWords(text), [text]);
  return (
    <>
      {parts.map((p, i) => (
        <span
          key={i}
          className={cn(
            p.word !== null && word !== undefined && word !== null && p.word <= word && "text-fg",
            p.word !== null && p.word === word && "bg-ember-soft rounded-sm",
          )}
        >
          {p.text}
        </span>
      ))}
    </>
  );
}

function TeacherAnswer({
  turn,
  speaking,
  historical,
  onReplay,
  onAsk,
}: {
  turn: Turn;
  speaking: Speaking;
  historical: boolean;
  onReplay: (turn: Turn) => void;
  onAsk: (question: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {turn.guarded && (
        <Badge size="sm" tone="warning">
          <ShieldAlert /> Recadré : {guardLabels(turn.guarded)}
        </Badge>
      )}
      <div className="border-line bg-surface-2/60 text-fg-muted rounded-xl rounded-tl-sm border px-3.5 py-2.5 text-[14px] leading-relaxed">
        {turn.status === "waiting" && <TypingDots />}
        {turn.segments.map(({ id, segment }) => {
          const active = speaking?.id === id;
          return (
            <p key={id} className={cn("mb-1.5 last:mb-0 transition-colors", active ? "text-fg-muted" : "text-fg")}>
              {active ? <SpokenText text={segment.text} word={speaking?.word} /> : segment.text}
              {historical && segment.modern_note && (
                <span className="border-cobalt/40 bg-cobalt-soft text-cobalt-fg mt-1.5 block rounded-md border px-2 py-1 text-[12.5px]">
                  Note moderne : {segment.modern_note}
                </span>
              )}
            </p>
          );
        })}
        {turn.status === "error" && <p className="text-danger-fg text-[13px]">{turn.error}</p>}
      </div>
      {turn.check && turn.status === "done" && (
        <button
          type="button"
          onClick={() => onAsk(turn.check as string)}
          className="border-line hover:border-line-strong text-fg-muted hover:text-fg self-start rounded-lg border border-dashed px-2.5 py-1 text-left text-[12.5px] transition-colors"
          title="Répondre à cette question"
        >
          {turn.check}
        </button>
      )}
      {turn.status === "done" && turn.segments.length > 0 && (
        <Button variant="ghost" size="xs" className="self-start" onClick={() => onReplay(turn)}>
          <RotateCcw /> Réécouter
        </Button>
      )}
    </div>
  );
}

function HistorySheet({
  open,
  onOpenChange,
  teacherId,
  current,
  onOpen,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teacherId: string;
  current: string | null;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const [items, setItems] = React.useState<ConversationSummary[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<ConversationSummary | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    classroomApi
      .listConversations(teacherId)
      .then((list) => !cancelled && (setItems(list), setError(null)))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Historique indisponible."));
    return () => {
      cancelled = true;
    };
  }, [open, teacherId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Historique" description="Vos conversations avec cet avatar. Vous seul les voyez.">
      <div className="flex flex-col gap-2 p-4">
        {error && <p className="text-danger-fg text-sm">{error}</p>}
        {!items && !error && <p className="text-fg-muted text-sm">Chargement…</p>}
        {items?.length === 0 && <p className="text-fg-muted text-sm">Aucune conversation pour l&apos;instant.</p>}
        {items?.map((c) => (
          <div
            key={c.id}
            className={cn(
              "border-line flex items-center gap-2 rounded-lg border p-2.5",
              c.id === current && "border-cobalt/50 bg-cobalt-soft/40",
            )}
          >
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(c.id)}>
              <div className="truncate text-sm font-medium">{c.title ?? "Conversation"}</div>
              <div className="text-fg-muted text-xs">
                {formatRelative(c.updatedAt)} · {Math.ceil(c.messages / 2)} question{c.messages > 2 ? "s" : ""}
              </div>
            </button>
            <Tooltip content="Supprimer">
              <Button variant="ghost" size="icon-xs" aria-label="Supprimer la conversation" onClick={() => setConfirm(c)}>
                <Trash2 />
              </Button>
            </Tooltip>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Supprimer cette conversation ?"
        description="Les questions et les réponses seront effacées définitivement."
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!confirm) return;
          setDeleting(true);
          try {
            await classroomApi.deleteConversation(confirm.id);
            setItems((list) => list?.filter((c) => c.id !== confirm.id) ?? null);
            onDeleted(confirm.id);
            setConfirm(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Suppression impossible.");
          } finally {
            setDeleting(false);
          }
        }}
      />
    </Sheet>
  );
}

export function Classroom({ view }: { view: ClassroomView }) {
  const { teacher } = view;
  const historical = teacher.kind === "HISTORICAL";
  const engineRef = React.useRef<ClassroomEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ClassroomEngine({
      manner: view.manner,
      teacherId: teacher.id,
      language: teacher.language,
      voiceMode: "audio",
    });
  }
  const engine = engineRef.current;

  const [entered, setEntered] = React.useState(false);
  const [entering, setEntering] = React.useState(false);
  const [stage, setStage] = React.useState<StageStatus>({ state: "loading" });
  const [shot, setShot] = React.useState<CameraShot>("wide");
  const [voiceMode, setVoiceMode] = React.useState<VoiceMode>("audio");
  const [browserVoice, setBrowserVoice] = React.useState<string | null>(null);
  const [voice, setVoice] = React.useState<VoiceInfo | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [question, setQuestion] = React.useState("");
  const [transcribing, setTranscribing] = React.useState(false);
  const [transcriptNote, setTranscriptNote] = React.useState<string | null>(null);
  const [speaking, setSpeaking] = React.useState<Speaking>(null);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const mic = useMicRecorder({ bars: 24 });

  React.useEffect(() => engine.onSpeaking(setSpeaking), [engine]);
  React.useEffect(() => () => engine.dispose(), [engine]);

  // Browser voices load asynchronously.
  React.useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const update = () => setBrowserVoice(localVoices(teacher.language)[0]?.name ?? null);
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, [teacher.language]);

  const changeVoiceMode = React.useCallback(
    (mode: VoiceMode) => {
      setVoiceMode(mode);
      engine.setVoiceMode(mode);
      try {
        localStorage.setItem(VOICE_STORAGE, mode);
      } catch {
        // storage unavailable: the choice lasts for this visit
      }
    },
    [engine],
  );

  // Keep the newest answer in view.
  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  // The avatar listens while the student types or speaks.
  React.useEffect(() => {
    if (!entered || engine.director.mode === "thinking") return;
    engine.setMode(mic.status === "recording" || question.trim() ? "listening" : "idle");
  }, [engine, entered, mic.status, question]);

  const patchTurn = React.useCallback((key: string, patch: (t: Turn) => Turn) => {
    setTurns((list) => list.map((t) => (t.key === key ? patch(t) : t)));
  }, []);

  async function enter() {
    setEntering(true);
    await engine.unlock();
    let mode: VoiceMode = view.simulated.voice && browserVoice ? "browser" : "audio";
    try {
      const saved = localStorage.getItem(VOICE_STORAGE) as VoiceMode | null;
      if (saved === "audio" || saved === "muted" || (saved === "browser" && browserVoice)) mode = saved;
    } catch {
      // keep the default
    }
    changeVoiceMode(mode);
    setEntered(true);
    const key = newKey();
    setTurns([{ key, question: null, segments: [], status: "waiting", messageId: null, check: null, guarded: null, error: null }]);
    try {
      const hello = await classroomApi.getGreeting(teacher.id);
      setVoice(hello.voice);
      if (hello.speechError) setNotice(hello.speechError);
      const id = `${key}:0`;
      patchTurn(key, (t) => ({ ...t, segments: [{ id, segment: hello.segment }], status: "done" }));
      void engine.say(id, hello.segment, mode === "audio" ? hello.speech : null);
    } catch (e) {
      patchTurn(key, (t) => ({ ...t, status: "error", error: e instanceof Error ? e.message : "L'avatar n'a pas pu se présenter." }));
    } finally {
      setEntering(false);
    }
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q) return;
    abortRef.current?.abort();
    engine.interrupt();
    const controller = new AbortController();
    abortRef.current = controller;
    const key = newKey();
    setQuestion("");
    setTranscriptNote(null);
    setTurns((list) => [...list, { key, question: q, segments: [], status: "waiting", messageId: null, check: null, guarded: null, error: null }]);
    engine.setMode("thinking");
    try {
      const events = await classroomApi.ask(teacher.id, { question: q, conversationId, speech: voiceMode === "audio" }, controller.signal);
      for await (const e of events) {
        if (controller.signal.aborted) break;
        if (e.type === "start") {
          if (e.voice) setVoice(e.voice);
        } else if (e.type === "guard") {
          patchTurn(key, (t) => ({ ...t, guarded: e.categories }));
        } else if (e.type === "segment") {
          engine.setMode("idle");
          const id = `${key}:${e.index}`;
          patchTurn(key, (t) => ({ ...t, status: "streaming", segments: [...t.segments, { id, segment: e.segment }] }));
          if (e.speechError) setNotice(e.speechError);
          void engine.say(id, e.segment, e.speech);
        } else if (e.type === "done") {
          if (e.conversationId) setConversationId(e.conversationId);
          patchTurn(key, (t) => ({ ...t, status: "done", messageId: e.messageId, check: e.check_understanding }));
        } else if (e.type === "error") {
          patchTurn(key, (t) => ({ ...t, status: "error", error: e.message }));
        }
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      patchTurn(key, (t) => ({ ...t, status: "error", error: e instanceof Error ? e.message : "L'avatar n'a pas pu répondre." }));
    } finally {
      if (engine.director.mode === "thinking") engine.setMode("idle");
    }
  }

  async function replayTurn(turn: Turn) {
    abortRef.current?.abort();
    engine.interrupt();
    engine.clearBoard();
    // Text voices replay locally; the avatar's own voice is synthesized again by the server.
    if (voiceMode !== "audio" || !turn.messageId) {
      for (const { id, segment } of turn.segments) void engine.say(id, segment, null);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      for await (const e of await classroomApi.replay(turn.messageId, controller.signal)) {
        if (controller.signal.aborted) break;
        if (e.type === "start" && e.voice) setVoice(e.voice);
        if (e.type === "segment") {
          if (e.speechError) setNotice(e.speechError);
          void engine.say(`${turn.key}:${e.index}`, e.segment, e.speech);
        }
        if (e.type === "error") setNotice(e.message);
      }
    } catch (e) {
      if (!controller.signal.aborted) setNotice(e instanceof Error ? e.message : "Réécoute impossible.");
    }
  }

  async function openConversation(id: string) {
    setHistoryOpen(false);
    abortRef.current?.abort();
    engine.interrupt();
    try {
      const conversation = await classroomApi.getConversation(id);
      const list: Turn[] = [];
      for (const m of conversation.messages) {
        if (m.role === "student") {
          list.push({ key: newKey(), question: m.text, segments: [], status: "error", messageId: null, check: null, guarded: null, error: "Pas de réponse enregistrée." });
        } else {
          const last = list.at(-1);
          const turn = last && last.status === "error" && !last.segments.length ? last : null;
          const key = turn?.key ?? newKey();
          const answer: Turn = {
            key,
            question: turn?.question ?? null,
            segments: m.segments.map((segment, i) => ({ id: `${key}:${i}`, segment })),
            status: "done",
            messageId: m.id,
            check: m.check_understanding,
            guarded: m.guarded ? [] : null,
            error: null,
          };
          if (turn) list[list.length - 1] = answer;
          else list.push(answer);
        }
      }
      setTurns(list);
      setConversationId(conversation.id);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Conversation introuvable.");
    }
  }

  function newConversation() {
    abortRef.current?.abort();
    engine.interrupt();
    engine.clearBoard();
    setTurns([]);
    setConversationId(null);
  }

  // Spoken question: record, transcribe, let the student check the text.
  React.useEffect(() => {
    if (mic.status === "recording" && mic.seconds >= SPEECH_LIMITS.maxQuestionMs / 1000) mic.stop();
  }, [mic]);
  React.useEffect(() => {
    if (mic.status !== "done" || !mic.blob) return;
    const blob = mic.blob;
    mic.reset();
    if (!blob.size) return;
    setTranscribing(true);
    classroomApi
      .transcribe(teacher.id, blob)
      .then((r) => {
        setQuestion((q) => (q.trim() ? `${q.trim()} ${r.text}` : r.text));
        setTranscriptNote(
          r.simulated
            ? "Transcription simulée (reconnaissance vocale de démonstration) : corrigez le texte avant d'envoyer."
            : r.confidence !== null && r.confidence < 0.7
              ? "Transcription incertaine : vérifiez le texte avant d'envoyer."
              : "Vérifiez le texte avant d'envoyer. L'enregistrement a été effacé.",
        );
      })
      .catch((e: unknown) => setTranscriptNote(e instanceof Error ? e.message : "Transcription impossible."))
      .finally(() => setTranscribing(false));
  }, [mic, teacher.id]);

  const onStatus = React.useCallback((s: StageStatus) => setStage(s), []);
  const current = turns.flatMap((t) => t.segments).find((s) => s.id === speaking?.id);
  const waiting = turns.some((t) => t.status === "waiting" || t.status === "streaming");

  const voiceOptions = [
    { value: "audio", label: view.simulated.voice ? "Voix de l'avatar (simulée)" : "Voix de l'avatar", icon: <Volume2 className="size-4" /> },
    ...(browserVoice ? [{ value: "browser", label: "Voix du navigateur (démo)", icon: <Volume2 className="size-4" /> }] : []),
    { value: "muted", label: "Sans le son", icon: <VolumeX className="size-4" /> },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 py-5 md:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href="/eleve" aria-label="Retour à mes professeurs">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold tracking-tight">{teacher.name}</h1>
          <p className="text-fg-muted truncate text-[13px]">
            {historical && teacher.era ? `${teacher.era} · ` : ""}
            {teacher.subjects.join(", ")}
            {teacher.levels.length ? ` · ${teacher.levels.join(", ")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {view.simulated.tutor && <MockBadge label="Réponses simulées" />}
          <Button variant="secondary" size="sm" onClick={() => setHistoryOpen(true)}>
            <History /> Historique
          </Button>
          <Button variant="secondary" size="sm" onClick={newConversation} disabled={!entered}>
            <MessageSquarePlus /> Nouvelle conversation
          </Button>
        </div>
      </header>

      {historical && (
        <div className="border-ember/30 bg-ember-soft text-ember-fg flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px]">
          <Landmark className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>Personnage reconstitué par IA.</strong> {teacher.displayName}
            {lifeSpan(teacher.birthYear, teacher.deathYear) ? ` (${lifeSpan(teacher.birthYear, teacher.deathYear)})` : ""} n&apos;a
            jamais dit ces phrases : les réponses sont générées d&apos;après ce que l&apos;on sait de son œuvre et peuvent contenir des
            erreurs. Les « notes modernes » signalent ce que la science a appris depuis.
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(340px,1fr)]">
        {/* Stage */}
        <div className="relative aspect-[16/11] overflow-hidden rounded-2xl bg-[#d9d2c5] shadow-sm lg:aspect-auto lg:h-[calc(100dvh-210px)] lg:min-h-[480px]">
          <Stage engine={engine} avatarFileId={view.avatarFileId} boardTitle={teacher.subjects[0] ?? ""} shot={shot} onStatus={onStatus} />

          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
            <div className="flex flex-col items-start gap-1.5">
              <Badge tone="inverse" onMedia>
                <Bot /> Avatar IA
              </Badge>
              {historical && (
                <Badge tone="ember" onMedia>
                  <Landmark /> Personnage reconstitué par IA
                </Badge>
              )}
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5">
              <SegmentedControl
                size="sm"
                aria-label="Cadrage"
                value={shot}
                onChange={setShot}
                className="bg-surface/90"
                options={[
                  { value: "wide", label: "Large", icon: <Camera className="size-3.5" /> },
                  { value: "close", label: "Visage" },
                ]}
              />
            </div>
          </div>

          {stage.state === "loading" && entered && (
            <div className="bg-surface/90 text-fg-muted absolute top-14 left-3 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs">
              <Loader2 className="size-3.5 animate-spin" /> Chargement de l&apos;avatar…
            </div>
          )}
          {stage.state === "error" && (
            <div className="bg-surface/95 text-fg-muted absolute top-14 left-3 max-w-xs rounded-lg px-2.5 py-1.5 text-xs">{stage.message}</div>
          )}

          {/* Subtitles: the sentence being said, word by word. */}
          {current && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-col items-center gap-2">
              {historical && current.segment.modern_note && (
                <p className="max-w-xl rounded-lg border border-white/15 bg-[#17306a]/85 px-3 py-1.5 text-center text-[12.5px] leading-snug text-white shadow-md backdrop-blur-sm">
                  <strong>Note moderne :</strong> {current.segment.modern_note}
                </p>
              )}
              <p className="max-w-2xl rounded-xl bg-black/70 px-4 py-2 text-center text-[15px] leading-snug text-white/60 shadow-lg backdrop-blur-sm [&_.text-fg]:text-white">
                <SpokenText text={current.segment.text} word={speaking?.word} />
              </p>
            </div>
          )}

          {!entered && (
            <div className="absolute inset-0 grid place-items-center bg-stone-900/35 p-4 backdrop-blur-[2px]">
              <div className="bg-surface max-w-md rounded-2xl p-6 text-center shadow-xl">
                <div className="bg-inverse text-inverse-fg mx-auto mb-3 grid size-11 place-items-center rounded-full">
                  <Bot className="size-5" />
                </div>
                <h2 className="text-base font-semibold">Vous allez parler à un avatar IA</h2>
                <p className="text-fg-muted mt-1.5 text-[13.5px] leading-relaxed">
                  {historical
                    ? `Ce personnage de ${teacher.displayName} est reconstitué par une intelligence artificielle.`
                    : `Cet avatar de ${teacher.name} a été créé avec son accord. Ses réponses sont générées par une intelligence artificielle à partir de son cours.`}{" "}
                  Il peut se tromper : vérifiez avec votre professeur en cas de doute.
                </p>
                <Button className="mt-4" size="lg" onClick={enter} loading={entering}>
                  <DoorOpen /> Entrer en classe
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Conversation */}
        <Card className="flex min-h-[420px] flex-col lg:h-[calc(100dvh-210px)] lg:min-h-[480px]">
          <div className="border-line flex items-center justify-between gap-2 border-b px-4 py-2.5">
            <div className="text-sm font-medium">Conversation</div>
            <div className="flex items-center gap-1.5">
              <Select
                size="sm"
                aria-label="Voix"
                value={voiceMode}
                onValueChange={(v) => changeVoiceMode(v as VoiceMode)}
                options={voiceOptions}
                className="w-[210px]"
              />
            </div>
          </div>
          {(voice || (voiceMode === "browser" && browserVoice) || notice) && (
            <div className="text-fg-muted border-line border-b px-4 py-2 text-[12px] leading-snug">
              {voiceMode === "browser" ? (
                <>
                  Voix lisible produite par ce navigateur ({browserVoice}), sur cet ordinateur : ce n&apos;est pas la voix de
                  l&apos;avatar.
                </>
              ) : voiceMode === "audio" && voice ? (
                <>
                  {VOICE_LABEL[voice.kind]}. Chaque phrase est marquée comme générée par IA.
                  {voice.simulated && " Voix de démonstration : un son qui suit le texte, en attendant un vrai modèle."}
                </>
              ) : null}
              {notice && <span className="text-warning-fg block">{notice}</span>}
            </div>
          )}

          <div
            ref={listRef}
            role="log"
            aria-label="Conversation"
            aria-live="polite"
            className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
          >
            {!entered && <p className="text-fg-muted text-sm">Entrez en classe pour commencer.</p>}
            {turns.map((turn) => (
              <div key={turn.key} className="flex flex-col gap-2">
                {turn.question && (
                  <div className="bg-inverse text-inverse-fg max-w-[85%] self-end rounded-xl rounded-tr-sm px-3.5 py-2 text-[14px]">
                    {turn.question}
                  </div>
                )}
                <TeacherAnswer turn={turn} speaking={speaking} historical={historical} onReplay={replayTurn} onAsk={send} />
              </div>
            ))}
          </div>

          <form
            className="border-line flex flex-col gap-2 border-t p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(question);
            }}
          >
            {transcriptNote && <p className="text-fg-muted text-[12px]">{transcriptNote}</p>}
            <div className="flex items-end gap-2">
              <Textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(question);
                  }
                }}
                placeholder={mic.status === "recording" ? "Je vous écoute…" : "Posez votre question…"}
                rows={2}
                maxLength={1000}
                disabled={!entered || mic.status === "recording" || transcribing}
                className="min-h-[44px] flex-1 resize-none"
                aria-label="Votre question"
              />
              {mic.status === "recording" ? (
                <Button type="button" variant="danger" size="icon" onClick={mic.stop} aria-label="Arrêter l'enregistrement">
                  <Square />
                </Button>
              ) : (
                <Tooltip content="Poser la question à voix haute (60 s au plus)">
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    onClick={mic.start}
                    disabled={!entered || transcribing || mic.status === "requesting"}
                    aria-label="Poser la question au micro"
                  >
                    {transcribing ? <Loader2 className="animate-spin" /> : <Mic />}
                  </Button>
                </Tooltip>
              )}
              <Button type="submit" size="icon" disabled={!entered || !question.trim()} aria-label="Envoyer">
                <Send />
              </Button>
            </div>
            {mic.status === "recording" && (
              <p className="text-danger-fg text-[12px] tabular-nums">
                Enregistrement {formatClock(mic.seconds)} / 1:00 — l&apos;audio est effacé dès qu&apos;il est transcrit.
              </p>
            )}
            {mic.status === "denied" && <p className="text-danger-fg text-[12px]">Micro refusé : autorisez-le dans le navigateur, ou écrivez votre question.</p>}
            {mic.status === "unsupported" && <p className="text-danger-fg text-[12px]">Ce navigateur ne permet pas d&apos;enregistrer.</p>}
            {waiting && <p className="text-fg-subtle text-[11.5px]">Une nouvelle question interrompt la réponse en cours.</p>}
          </form>
        </Card>
      </div>

      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        teacherId={teacher.id}
        current={conversationId}
        onOpen={openConversation}
        onDeleted={(id) => id === conversationId && newConversation()}
      />
    </div>
  );
}
