"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Mic, Pause, Play, RotateCcw, Sparkles, Square, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, SimulatedBadge, Skeleton } from "@/components/ui/display";
import { Checkbox, Chip, Slider } from "@/components/ui/controls";
import { Dropzone } from "@/components/ui/dropzone";
import { Field, Input, Label, SearchInput } from "@/components/ui/input";
import { Dialog, Select, Tooltip } from "@/components/ui/overlay";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Waveform } from "@/components/media/waveform";
import { useLanguages, useVoices } from "@/hooks/queries";
import { useMicRecorder } from "@/hooks/use-media";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatBytes, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Gender, Voice, VoiceRegion } from "@/types/domain";
import { useWizard } from "./store";
import { StepHeader, WithPreview } from "./step-source";

const REGIONS: VoiceRegion[] = ["Africa", "Americas", "Asia", "Europe", "Middle East", "Oceania"];

/** One shared "now previewing" voice so starting a preview stops the previous one. */
function usePreview() {
  const [playing, setPlaying] = React.useState<{ id: string; t: number } | null>(null);
  const timer = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = React.useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    setPlaying(null);
  }, []);
  const toggle = React.useCallback(
    (v: Voice) => {
      if (playing?.id === v.id) return stop();
      if (timer.current) clearInterval(timer.current);
      const started = Date.now();
      const len = Math.max(3, Math.min(v.sampleSeconds, 8)) * 1000;
      setPlaying({ id: v.id, t: 0 });
      timer.current = setInterval(() => {
        const t = (Date.now() - started) / len;
        if (t >= 1) stop();
        else setPlaying({ id: v.id, t });
      }, 60);
    },
    [playing, stop],
  );
  React.useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  return { playing, toggle };
}

export function StepVoice() {
  const draft = useWizard((s) => s.draft);
  const patchDraft = useWizard((s) => s.patchDraft);
  const { data: voices, isLoading } = useVoices();
  const { data: languages } = useLanguages();
  const [q, setQ] = React.useState("");
  const [gender, setGender] = React.useState<Gender | "all">("all");
  const [region, setRegion] = React.useState<VoiceRegion | "all">("all");
  const [cloneOpen, setCloneOpen] = React.useState(false);
  const [cloneKey, setCloneKey] = React.useState(0);
  const openClone = () => {
    setCloneKey((k) => k + 1);
    setCloneOpen(true);
  };
  const preview = usePreview();
  const isClone = draft.path === "clone";

  const cloned = (voices ?? []).filter((v) => v.tier === "cloned");
  const library = (voices ?? []).filter((v) => {
    if (v.tier === "cloned") return false;
    if (gender !== "all" && v.gender !== gender) return false;
    if (region !== "all" && v.region !== region) return false;
    if (q && !`${v.name} ${v.accent} ${v.language} ${v.traits.join(" ")}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const vs = draft.voiceSettings;

  return (
    <WithPreview>
      <StepHeader
        title={isClone ? "Your voice" : "Give your agent a voice"}
        description={isClone ? "Clone your own voice for the most authentic twin, or choose a library voice." : "Choose from the voice library. Every voice speaks your selected language."}
        aside={
          <div className="w-full sm:w-56">
            <Label htmlFor="speak-lang" className="mb-1.5 block text-xs text-fg-muted">
              Speaking language
            </Label>
            <Select
              id="speak-lang"
              value={draft.language}
              onValueChange={(v) => patchDraft({ language: v })}
              options={(languages ?? [{ code: "en", name: "English", native: "English" }]).map((l) => ({ value: l.code, label: l.name, description: l.native !== l.name ? l.native : undefined }))}
            />
          </div>
        }
      />

      {isClone && (
        <section aria-labelledby="clone-h" className="mb-8">
          <h2 id="clone-h" className="mb-3 text-[15px] font-semibold tracking-tight">Your cloned voices</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={openClone}
              className="group flex items-center gap-3.5 rounded-xl border border-dashed border-ember/50 bg-ember-soft/40 p-4 text-left transition-colors hover:bg-ember-soft"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-ember text-on-ember transition-transform group-hover:scale-105">
                <Mic className="size-[18px]" />
              </span>
              <span>
                <span className="block text-sm font-medium">Clone my voice</span>
                <span className="text-xs text-fg-muted">Record or upload a 30-second sample</span>
              </span>
            </button>
            {cloned.map((v) => (
              <VoiceRow key={v.id} voice={v} selected={draft.voiceId === v.id} onSelect={() => patchDraft({ voiceId: v.id })} preview={preview} compact />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="lib-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="lib-h" className="text-[15px] font-semibold tracking-tight">
            Voice library <span className="ml-1 font-normal text-fg-subtle">{library.length}</span>
          </h2>
          <SimulatedBadge label="Silent previews" />
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, accent, trait" className="w-full sm:w-60" />
          <div className="flex gap-1.5" role="group" aria-label="Gender">
            {(["all", "female", "male", "neutral"] as const).map((g) => (
              <Chip key={g} selected={gender === g} onClick={() => setGender(g)}>
                {g === "all" ? "All" : g[0].toUpperCase() + g.slice(1)}
              </Chip>
            ))}
          </div>
          <div className="w-full sm:w-40">
            <Select
              aria-label="Region"
              size="sm"
              value={region}
              onValueChange={(v) => setRegion(v as VoiceRegion | "all")}
              options={[{ value: "all", label: "All regions" }, ...REGIONS.map((r) => ({ value: r, label: r }))]}
            />
          </div>
        </div>
        {isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : library.length === 0 ? (
          <EmptyState
            title="No voices match"
            description="Try a different region or clear the search."
            action={
              <Button size="sm" variant="secondary" onClick={() => { setQ(""); setGender("all"); setRegion("all"); }}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <motion.ul layout role="radiogroup" aria-label="Voices" className="grid gap-2 xl:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {library.map((v) => (
                <motion.li key={v.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <VoiceRow voice={v} selected={draft.voiceId === v.id} onSelect={() => patchDraft({ voiceId: v.id })} preview={preview} />
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      </section>

      <AnimatePresence>
        {draft.voiceId && (
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            aria-labelledby="tune-h"
            className="mt-8 rounded-xl border border-line bg-surface p-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="tune-h" className="text-[15px] font-semibold tracking-tight">Fine-tune delivery</h2>
              <Button variant="ghost" size="xs" onClick={() => patchDraft({ voiceSettings: { speed: 1, pitch: 0, stability: 60 } })}>
                <RotateCcw /> Reset
              </Button>
            </div>
            <div className="mt-4 grid gap-5 sm:grid-cols-3">
              <Tune label="Speed" value={`${vs.speed.toFixed(2)}×`}>
                <Slider aria-label="Speed" min={0.5} max={2} step={0.05} value={[vs.speed]} onValueChange={([v]) => patchDraft({ voiceSettings: { ...vs, speed: v } })} />
              </Tune>
              <Tune label="Pitch" value={`${vs.pitch > 0 ? "+" : ""}${vs.pitch} st`}>
                <Slider aria-label="Pitch" min={-12} max={12} step={1} value={[vs.pitch]} onValueChange={([v]) => patchDraft({ voiceSettings: { ...vs, pitch: v } })} />
              </Tune>
              <Tune label="Stability" value={`${vs.stability}%`} hint="Lower is more expressive">
                <Slider aria-label="Stability" min={0} max={100} step={5} value={[vs.stability]} onValueChange={([v]) => patchDraft({ voiceSettings: { ...vs, stability: v } })} />
              </Tune>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <CloneVoiceDialog
        key={cloneKey}
        open={cloneOpen}
        onOpenChange={setCloneOpen}
        defaultName={draft.name ? `${draft.name} voice` : "My voice"}
        onCreated={(v) => patchDraft({ voiceId: v.id })}
      />
    </WithPreview>
  );
}

function Tune({ label, value, hint, children }: { label: string; value: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-xs text-fg-muted tabular">{value}</span>
      </div>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-fg-subtle">{hint}</p>}
    </div>
  );
}

function VoiceRow({
  voice: v,
  selected,
  onSelect,
  preview,
  compact,
}: {
  voice: Voice;
  selected: boolean;
  onSelect: () => void;
  preview: ReturnType<typeof usePreview>;
  compact?: boolean;
}) {
  const isPlaying = preview.playing?.id === v.id;
  const tone = v.tier === "cloned" ? "ember" : "cobalt";
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl border bg-surface p-3 transition-[border-color,box-shadow] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        selected ? (tone === "ember" ? "border-ember ring-2 ring-ember/25" : "border-cobalt ring-2 ring-cobalt/25") : "border-line hover:border-line-strong",
      )}
    >
      <Tooltip content={isPlaying ? "Stop preview" : "Preview (visual only in demo)"}>
        <button
          type="button"
          aria-label={isPlaying ? `Stop ${v.name} preview` : `Preview ${v.name}`}
          onClick={(e) => {
            e.stopPropagation();
            preview.toggle(v);
          }}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
            isPlaying ? (tone === "ember" ? "bg-ember text-on-ember" : "bg-cobalt text-on-cobalt") : "bg-surface-2 text-fg hover:bg-surface-3",
          )}
        >
          {isPlaying ? <Pause className="size-3.5 fill-current" /> : <Play className="ml-0.5 size-3.5 fill-current" />}
        </button>
      </Tooltip>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[13.5px] font-medium">{v.name}</p>
          {v.tier === "premium" && (
            <Badge tone="cobalt" size="sm">
              <Sparkles className="size-2.5" /> Premium
            </Badge>
          )}
          {v.tier === "cloned" && (
            <Badge tone="ember" size="sm">
              Cloned
            </Badge>
          )}
        </div>
        <p className="truncate text-xs text-fg-subtle capitalize">
          {v.gender} · {v.accent}
          {!compact && v.traits.length ? ` · ${v.traits.slice(0, 2).join(", ")}` : ""}
        </p>
      </div>
      {!compact && (
        <Waveform
          seed={v.id.length * 7 + v.name.charCodeAt(0)}
          bars={22}
          progress={isPlaying ? preview.playing!.t : 0}
          playing={isPlaying}
          className="hidden h-7 w-24 sm:flex"
          activeClassName={tone === "ember" ? "bg-ember" : "bg-cobalt"}
        />
      )}
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border transition-all",
          selected ? (tone === "ember" ? "border-ember bg-ember text-on-ember" : "border-cobalt bg-cobalt text-on-cobalt") : "border-line-strong",
        )}
      >
        {selected && <Check className="size-3" strokeWidth={3} />}
      </span>
    </div>
  );
}

const PASSAGE =
  "The quick light of morning settles on the city. I'm recording this sample so my digital twin sounds like me — warm, clear and natural. Every word I read helps capture my rhythm, my tone and the way I pause between ideas.";

const MIN_SECONDS = 15;

function CloneVoiceDialog({ open, onOpenChange, defaultName, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; defaultName: string; onCreated: (v: Voice) => void }) {
  const qc = useQueryClient();
  const rec = useMicRecorder({ bars: 56 });
  const [mode, setMode] = React.useState("record");
  const [file, setFile] = React.useState<File | null>(null);
  const [name, setName] = React.useState(defaultName);
  // State starts fresh on every open: the parent remounts this dialog with a new key.
  const [consent, setConsent] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const sample: Blob | null = mode === "record" ? (rec.status === "done" && rec.seconds >= MIN_SECONDS ? rec.blob : null) : file;
  const ready = !!sample && consent && name.trim().length >= 2;

  const submit = async () => {
    if (!sample) return;
    setBusy(true);
    try {
      const v = await services.voices.clone({ name: name.trim(), sample, consent: true });
      await qc.invalidateQueries({ queryKey: ["voices"] });
      onCreated(v);
      toast.success("Voice clone created", { description: `“${v.name}” is selected. (Demo — no voice model was trained.)` });
      onOpenChange(false);
    } catch {
      toast.error("Couldn't create the voice clone");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) rec.reset();
        onOpenChange(v);
      }}
      title="Clone your voice"
      description="A clean 30–60 second sample gives the best result. Recording stays in your browser until you submit."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="ember" disabled={!ready} loading={busy} loadingText="Creating clone…" onClick={submit}>
            <Wand2 /> Create voice clone
          </Button>
        </>
      }
    >
      <Tabs
        value={mode}
        onValueChange={setMode}
        variant="pill"
        listClassName="w-fit"
        items={[
          { value: "record", label: "Record", icon: <Mic /> },
          { value: "upload", label: "Upload audio", icon: <Upload /> },
        ]}
      >
        <TabsContent value="record" className="mt-4">
          <div className="rounded-xl border border-line bg-surface-2/60 p-4">
            <p className="text-xs font-medium tracking-wide text-fg-subtle uppercase">Read aloud</p>
            <p className="mt-2 font-serif text-[17px] leading-relaxed text-fg">{PASSAGE}</p>
          </div>
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-line p-4">
            <RecordButton rec={rec} />
            <div className="min-w-0 flex-1">
              <Waveform levels={rec.levels} bars={56} className="h-10 w-full" activeClassName="bg-ember" progress={rec.status === "done" ? 1 : 0} />
              <div className="mt-2 flex items-center justify-between text-xs text-fg-muted">
                <span aria-live="polite">
                  {rec.status === "recording"
                    ? rec.seconds < MIN_SECONDS
                      ? `Keep going — ${Math.ceil(MIN_SECONDS - rec.seconds)}s to the minimum`
                      : "Great — stop whenever you're ready"
                    : rec.status === "done"
                      ? rec.seconds < MIN_SECONDS
                        ? `Too short — record at least ${MIN_SECONDS} seconds`
                        : rec.simulated
                          ? "Demo sample recorded (no audio captured)"
                          : "Sample recorded"
                      : rec.status === "denied"
                        ? "Microphone blocked — allow it in site settings or use a demo sample"
                        : rec.status === "unsupported"
                          ? "Recording isn't supported in this browser"
                          : `Minimum ${MIN_SECONDS}s · quiet room recommended`}
                </span>
                <span className="font-mono tabular">{formatDuration(Math.floor(rec.seconds))}</span>
              </div>
            </div>
          </div>
          {(rec.status === "denied" || rec.status === "unsupported" || rec.status === "idle") && (
            <div className="mt-2 flex justify-end">
              <Button variant="ghost" size="xs" onClick={rec.simulate}>
                No microphone? Simulate a sample
              </Button>
            </div>
          )}
        </TabsContent>
        <TabsContent value="upload" className="mt-4">
          {file ? (
            <div className="flex items-center gap-3 rounded-xl border border-line p-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-ember-soft text-ember-fg">
                <Mic className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-fg-subtle">{formatBytes(file.size)}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setFile(null)}>
                Replace
              </Button>
            </div>
          ) : (
            <Dropzone
              tone="ember"
              compact
              accept={["audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/webm", ".mp3", ".wav", ".m4a"]}
              maxBytes={50 * 1024 * 1024}
              onFiles={([f]) => {
                setError(undefined);
                setFile(f);
              }}
              onReject={setError}
              title="Drop an audio file"
              hint="MP3, WAV or M4A · up to 50 MB · one speaker, no music"
            />
          )}
          {error && <p className="mt-2 text-[13px] text-danger-fg">{error}</p>}
        </TabsContent>
      </Tabs>
      <div className="mt-5 grid gap-4">
        <Field label="Voice name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <label className="flex items-start gap-2.5 text-[13px]">
          <Checkbox tone="ember" checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
          <span>This is my own voice, and I consent to BEAI creating a synthetic version of it for personas I control.</span>
        </label>
      </div>
    </Dialog>
  );
}

function RecordButton({ rec }: { rec: ReturnType<typeof useMicRecorder> }) {
  const recording = rec.status === "recording";
  return (
    <div className="relative">
      <AnimatePresence>
        {recording && (
          <motion.span
            className="absolute inset-0 rounded-full bg-ember/30"
            initial={{ scale: 1, opacity: 0.6 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 1.2, repeat: Infinity }}
          />
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => (recording ? rec.stop() : rec.status === "done" ? rec.reset() : rec.start())}
        disabled={rec.status === "requesting"}
        aria-label={recording ? "Stop recording" : rec.status === "done" ? "Discard and re-record" : "Start recording"}
        className="relative flex size-12 items-center justify-center rounded-full bg-ember text-on-ember shadow-md transition-transform hover:scale-105 disabled:opacity-60"
      >
        {recording ? <Square className="size-4 fill-current" /> : rec.status === "done" ? <RotateCcw className="size-4" /> : <Mic className="size-5" />}
      </button>
    </div>
  );
}
