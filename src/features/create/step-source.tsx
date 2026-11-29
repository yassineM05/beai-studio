"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Camera,
  Check,
  CheckCircle2,
  FileImage,
  FileVideo2,
  Info,
  RefreshCw,
  ScanEye,
  ShieldCheck,
  Upload,
  VideoOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Progress, SimulatedBadge, Skeleton } from "@/components/ui/display";
import { Checkbox, Chip } from "@/components/ui/controls";
import { Dropzone } from "@/components/ui/dropzone";
import { SearchInput } from "@/components/ui/input";
import { Dialog } from "@/components/ui/overlay";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { useAvatars, useVoiceMap } from "@/hooks/queries";
import { useCamera } from "@/hooks/use-media";
import { toast } from "@/stores/toast";
import { formatBytes } from "@/lib/format";
import { cn, sleep } from "@/lib/utils";
import type { Avatar } from "@/types/domain";
import { getCaptureFile, setCaptureFile, useWizard } from "./store";
import { PersonaPreview } from "./persona-preview";
import { UploadAvatarForm } from "@/features/avatars/upload-avatar";

export function StepSource() {
  const path = useWizard((s) => s.draft.path);
  return path === "clone" ? <CaptureStep /> : <AvatarStep />;
}

export function StepHeader({ title, description, aside }: { title: React.ReactNode; description: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] md:text-2xl">{title}</h1>
        <p className="mt-1 max-w-xl text-sm text-fg-muted">{description}</p>
      </div>
      {aside}
    </header>
  );
}

export function WithPreview({ children, speaking }: { children: React.ReactNode; speaking?: boolean }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">{children}</div>
      <aside className="hidden lg:block">
        <div className="sticky top-6">
          <p className="mb-2 text-xs font-medium tracking-wide text-fg-subtle uppercase">Live preview</p>
          <PersonaPreview speaking={speaking} />
        </div>
      </aside>
    </div>
  );
}

/* --------------------------------- Agent: avatar -------------------------------- */

type AvatarFilter = "all" | "photoreal" | "illustrated" | "mine";

function AvatarStep() {
  const { data, isLoading } = useAvatars();
  const avatarId = useWizard((s) => s.draft.avatarId);
  const voiceId = useWizard((s) => s.draft.voiceId);
  const patchDraft = useWizard((s) => s.patchDraft);
  const voices = useVoiceMap();
  const [tab, setTab] = React.useState("library");
  const [filter, setFilter] = React.useState<AvatarFilter>("all");
  const [q, setQ] = React.useState("");
  const selected = data?.find((a) => a.id === avatarId);

  const list = (data ?? []).filter((a) => {
    if (filter === "photoreal" && a.style !== "photoreal") return false;
    if (filter === "illustrated" && a.style !== "illustrated") return false;
    if (filter === "mine" && a.kind === "stock") return false;
    if (q && !`${a.name} ${a.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const choose = (a: Avatar) => {
    patchDraft({ avatarId: a.id, ...(voiceId ? {} : a.defaultVoiceId ? { voiceId: a.defaultVoiceId } : {}) });
  };

  return (
    <WithPreview>
      <StepHeader title="Choose your agent's face" description="Associate an existing avatar or upload a new one. The avatar is the identity your audience will see." />
      <Tabs
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "library", label: "Avatar library", count: data?.length },
          { value: "upload", label: "Upload new", icon: <Upload /> },
        ]}
      >
        <TabsContent value="library" className="mt-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder="Search avatars or tags" className="w-full sm:w-64" />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["photoreal", "Photoreal"],
                  ["illustrated", "Illustrated"],
                  ["mine", "Custom & twins"],
                ] as const
              ).map(([v, l]) => (
                <Chip key={v} selected={filter === v} onClick={() => setFilter(v)}>
                  {l}
                </Chip>
              ))}
            </div>
          </div>
          {isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
              ))}
            </div>
          ) : list.length === 0 ? (
            <EmptyState title="No avatars match" description="Try another filter or clear the search." action={<Button size="sm" variant="secondary" onClick={() => { setQ(""); setFilter("all"); }}>Clear filters</Button>} />
          ) : (
            <motion.div layout role="radiogroup" aria-label="Avatars" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              <AnimatePresence mode="popLayout">
                {list.map((a, i) => (
                  <AvatarTile key={a.id} avatar={a} index={i} selected={a.id === avatarId} onSelect={() => choose(a)} />
                ))}
              </AnimatePresence>
            </motion.div>
          )}
        </TabsContent>
        <TabsContent value="upload" className="mt-5">
          <UploadAvatarForm
            onUploaded={(a) => {
              choose(a);
              setTab("library");
              setFilter("mine");
            }}
          />
        </TabsContent>
      </Tabs>

      <AnimatePresence>
        {selected && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-4">
            <Portrait spec={selected.portrait} style={selected.style} framing="head" className="size-12 rounded-full" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{selected.name}</p>
              <p className="text-xs text-fg-muted capitalize">
                {selected.style} · {selected.quality} quality · {selected.gender}
                {selected.tags.length ? ` · ${selected.tags.slice(0, 3).join(", ")}` : ""}
              </p>
            </div>
            {selected.defaultVoiceId && voices.get(selected.defaultVoiceId) && (
              <p className="text-xs text-fg-muted">
                Suggested voice: <span className="font-medium text-fg">{voices.get(selected.defaultVoiceId)!.name}</span>
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </WithPreview>
  );
}

function AvatarTile({ avatar: a, selected, onSelect, index }: { avatar: Avatar; selected: boolean; onSelect: () => void; index: number }) {
  const processing = a.status === "processing";
  return (
    <motion.button
      layout
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${a.name}${processing ? " (processing)" : ""}`}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.3, delay: Math.min(index, 12) * 0.02 }}
      onClick={onSelect}
      className={cn(
        "group relative overflow-hidden rounded-xl border bg-surface text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        selected ? "border-cobalt ring-2 ring-cobalt/35" : "border-line hover:border-line-strong",
      )}
    >
      <div className="relative aspect-[4/5] overflow-hidden">
        <Portrait spec={a.portrait} style={a.style} processing={processing} className="size-full transition-transform duration-500 group-hover:scale-[1.04]" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent" />
        <div className="absolute inset-x-2.5 bottom-2 text-white">
          <p className="truncate text-[13px] font-medium">{a.name}</p>
          <p className="truncate text-[11px] capitalize opacity-75">{a.kind === "stock" ? a.style : a.kind === "twin" ? "Your twin" : "Custom"}</p>
        </div>
        {a.quality !== "standard" && (
          <span className="absolute top-2 left-2 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-medium text-white capitalize backdrop-blur">{a.quality}</span>
        )}
        <span
          className={cn(
            "absolute top-2 right-2 flex size-5 items-center justify-center rounded-full border transition-all",
            selected ? "border-cobalt bg-cobalt text-on-cobalt" : "border-white/60 bg-black/20 opacity-0 group-hover:opacity-100",
          )}
        >
          {selected && <Check className="size-3" strokeWidth={3} />}
        </span>
        {processing && (
          <div className="absolute inset-x-2.5 top-9">
            <Progress value={a.progress ?? 0.3} size="xs" className="bg-white/25 [&>div]:bg-white" label={`${a.name} processing`} />
          </div>
        )}
      </div>
    </motion.button>
  );
}

/* ------------------------------ Clone: capture & consent ------------------------------ */

function CaptureStep() {
  const capture = useWizard((s) => s.capture);
  const patchCapture = useWizard((s) => s.patchCapture);
  const [tab, setTab] = React.useState<string>(capture.method === "live" ? "live" : "upload");
  const [policyOpen, setPolicyOpen] = React.useState(false);
  const hasMedia = !!capture.method && (!!getCaptureFile() || !!capture.avatarId);

  const setMedia = (file: File, method: "upload" | "live") => {
    setCaptureFile(file);
    if (capture.previewUrl) URL.revokeObjectURL(capture.previewUrl);
    patchCapture({
      method,
      fileName: file.name,
      fileKind: file.type.startsWith("video") ? "video" : "image",
      fileSize: file.size,
      previewUrl: URL.createObjectURL(file),
      liveness: "idle",
      avatarId: undefined,
    });
  };

  const clearMedia = () => {
    setCaptureFile(null);
    if (capture.previewUrl) URL.revokeObjectURL(capture.previewUrl);
    patchCapture({ method: null, fileName: undefined, fileKind: undefined, fileSize: undefined, previewUrl: undefined, liveness: "idle", avatarId: undefined });
  };

  return (
    <WithPreview>
      <StepHeader
        title="Capture yourself"
        description="Your twin is built from a photo or a short video of you. Nothing is processed until you give consent below."
        aside={
          <Badge tone="ember" size="sm">
            <ShieldCheck className="size-3" /> Consent-first
          </Badge>
        }
      />

      <section aria-label="Source media">
        {hasMedia ? (
          <MediaSummary onReplace={clearMedia} />
        ) : capture.method && !getCaptureFile() ? (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-soft p-3 text-[13px] text-warning-fg">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              We kept your progress, but local files aren&apos;t stored after a refresh. Please re-select <strong>{capture.fileName}</strong> or record again.
            </span>
          </div>
        ) : null}
        {!hasMedia && (
          <Tabs
            value={tab}
            onValueChange={setTab}
            items={[
              { value: "upload", label: "Upload", icon: <Upload /> },
              { value: "live", label: "Record live", icon: <Camera /> },
            ]}
          >
            <TabsContent value="upload" className="mt-5">
              <UploadSource onFile={(f) => setMedia(f, "upload")} />
            </TabsContent>
            <TabsContent value="live" className="mt-5">
              <LiveCapture onCapture={(f) => setMedia(f, "live")} />
            </TabsContent>
          </Tabs>
        )}
      </section>

      <section aria-labelledby="consent-h" className="mt-8">
        <h2 id="consent-h" className="text-[15px] font-semibold tracking-tight">Ownership & consent</h2>
        <p className="mt-1 text-[13px] text-fg-muted">Required before any processing. Recorded with a timestamp on your consent receipt.</p>
        <div className="mt-4 flex flex-col gap-2.5">
          <ConsentRow
            checked={capture.ownership}
            onChange={(v) => patchCapture({ ownership: v, ...(v ? {} : { liveness: "idle" }) })}
            title="This is me"
            body="I confirm the person in this media is me, and I own the rights to this likeness."
          />
          <ConsentRow
            checked={capture.consent}
            onChange={(v) => patchCapture({ consent: v, ...(v ? {} : { liveness: "idle" }) })}
            title="I consent to creating my digital twin"
            body={
              <>
                BEAI may process my face and voice only to create the twin I direct. I can revoke consent and delete it at any time.{" "}
                <button type="button" onClick={() => setPolicyOpen(true)} className="font-medium text-ember-fg underline-offset-2 hover:underline">
                  Read the consent policy
                </button>
              </>
            }
          />
        </div>
      </section>

      <Liveness disabled={!hasMedia || !capture.ownership || !capture.consent} />

      <Dialog
        open={policyOpen}
        onOpenChange={setPolicyOpen}
        title="Digital twin consent policy"
        description="Summary — the full policy is provided by BEAI's legal team."
        size="md"
        footer={
          <Button
            variant="ember"
            onClick={() => {
              patchCapture({ consent: true });
              setPolicyOpen(false);
            }}
          >
            I agree
          </Button>
        }
      >
        <ul className="flex flex-col gap-3 text-[13px] text-fg-muted">
          {[
            ["Purpose-limited", "Your likeness and voice are used only for personas you create and approve."],
            ["You stay in control", "Every video made with your twin is listed in your account. Revoke consent to disable the twin instantly."],
            ["Right to erasure", "Deleting your twin removes source media and derived models within 30 days."],
            ["No resale", "Your likeness is never offered in the public avatar library or used to train shared models."],
            ["Disclosure", "Published media carries an AI-generated label and provenance metadata by default."],
          ].map(([t, b]) => (
            <li key={t} className="flex gap-2.5">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ember" />
              <span>
                <span className="font-medium text-fg">{t}.</span> {b}
              </span>
            </li>
          ))}
        </ul>
      </Dialog>
    </WithPreview>
  );
}

function ConsentRow({ checked, onChange, title, body }: { checked: boolean; onChange: (v: boolean) => void; title: string; body: React.ReactNode }) {
  const id = React.useId();
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border p-3.5 transition-colors", checked ? "border-ember/45 bg-ember-soft/50" : "border-line bg-surface")}>
      <Checkbox id={id} tone="ember" checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <div className="text-[13px]">
        <label htmlFor={id} className="font-medium">
          {title}
        </label>
        <p className="mt-0.5 text-fg-muted">{body}</p>
      </div>
    </div>
  );
}

function MediaSummary({ onReplace }: { onReplace: () => void }) {
  const c = useWizard((s) => s.capture);
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-4 rounded-xl border border-line bg-surface p-3">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-surface-2">
        {c.previewUrl ? (
          c.fileKind === "video" ? (
            <video src={c.previewUrl} className="size-full object-cover" muted loop autoPlay playsInline />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.previewUrl} alt="Your capture" className="size-full object-cover" />
          )
        ) : (
          <div className="flex size-full items-center justify-center text-fg-subtle">{c.fileKind === "video" ? <FileVideo2 /> : <FileImage />}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <CheckCircle2 className="size-4 text-success" />
          {c.method === "live" ? "Live capture ready" : "Media ready"}
        </p>
        <p className="mt-0.5 truncate text-xs text-fg-subtle">
          {c.fileName}
          {c.fileSize ? ` · ${formatBytes(c.fileSize)}` : ""}
        </p>
      </div>
      <Button variant="secondary" size="sm" onClick={onReplace}>
        <RefreshCw /> Replace
      </Button>
    </motion.div>
  );
}

function UploadSource({ onFile }: { onFile: (f: File) => void }) {
  const [error, setError] = React.useState<string>();
  return (
    <div className="flex flex-col gap-3">
      <Dropzone
        tone="ember"
        accept={["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"]}
        maxBytes={500 * 1024 * 1024}
        onFiles={([f]) => {
          setError(undefined);
          onFile(f);
        }}
        onReject={setError}
        title="Drop a photo or a 30–60s video of you"
        hint="JPG, PNG, WebP, MP4, MOV or WebM · up to 500 MB"
      />
      {error && (
        <p role="alert" className="text-[13px] text-danger-fg">
          {error}
        </p>
      )}
      <ul className="grid gap-2 text-xs text-fg-muted sm:grid-cols-3">
        {["Face the camera, shoulders visible", "Soft, even light — no harsh shadows", "Plain background, no one else in frame"].map((t) => (
          <li key={t} className="flex items-start gap-1.5">
            <Check className="mt-px size-3.5 shrink-0 text-ember" /> {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LiveCapture({ onCapture }: { onCapture: (f: File) => void }) {
  const { videoRef, status: camStatus, start: startCam, stop: stopCam, snapshot } = useCamera();
  const [count, setCount] = React.useState<number | null>(null);

  const capture = async () => {
    for (let i = 3; i > 0; i--) {
      setCount(i);
      await sleep(800);
    }
    setCount(null);
    const blob = await snapshot();
    stopCam();
    if (!blob) {
      toast.error("Couldn't read the camera frame", { description: "Try again or upload a photo instead." });
      return;
    }
    onCapture(new File([blob], `live-capture-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`, { type: "image/jpeg" }));
    toast.success("Captured", { description: "Stored locally until you continue." });
  };

  const demoCapture = async () => {
    // A tiny generated frame so the flow can be explored without a camera. Clearly marked as demo media.
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 600;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 0, 600);
    g.addColorStop(0, "#e9ddd0");
    g.addColorStop(1, "#c9b6a3");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 480, 600);
    ctx.fillStyle = "#8a6a55";
    ctx.beginPath();
    ctx.ellipse(240, 250, 95, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b4a63";
    ctx.fillRect(110, 400, 260, 200);
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.font = "600 22px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("DEMO CAPTURE", 240, 560);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
    if (blob) onCapture(new File([blob], "demo-capture.jpg", { type: "image/jpeg" }));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="relative aspect-video bg-[#0d0e10]">
        {camStatus === "live" ? (
          <>
            <video ref={videoRef} className="size-full -scale-x-100 object-cover" muted playsInline />
            <svg viewBox="0 0 160 90" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
              <defs>
                <mask id="face-cut">
                  <rect width="160" height="90" fill="white" />
                  <ellipse cx="80" cy="42" rx="17" ry="23" fill="black" />
                </mask>
              </defs>
              <rect width="160" height="90" fill="rgba(0,0,0,.45)" mask="url(#face-cut)" />
              <ellipse cx="80" cy="42" rx="17" ry="23" fill="none" stroke="white" strokeOpacity=".85" strokeWidth=".5" strokeDasharray="2 1.5" />
            </svg>
            <p className="absolute inset-x-0 bottom-3 text-center text-xs text-white/85">Center your face in the oval</p>
            <AnimatePresence>
              {count !== null && (
                <motion.span
                  key={count}
                  initial={{ opacity: 0, scale: 1.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  className="absolute inset-0 flex items-center justify-center text-6xl font-semibold text-white drop-shadow-lg"
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </>
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center text-white/80">
            {camStatus === "denied" || camStatus === "unsupported" ? (
              <>
                <VideoOff className="size-7 text-white/60" />
                <p className="max-w-sm text-sm">
                  {camStatus === "denied" ? "Camera access was blocked. Allow it in your browser's site settings, or continue with a demo capture." : "This browser doesn't support camera capture."}
                </p>
              </>
            ) : (
              <>
                <span className="flex size-14 items-center justify-center rounded-full bg-white/10">
                  <Camera className="size-6" />
                </span>
                <p className="text-sm">Your camera stays local — frames are only kept if you capture.</p>
              </>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
        <SimulatedBadge label="Demo capture available" />
        <div className="flex gap-2">
          {camStatus === "live" ? (
            <>
              <Button variant="ghost" size="sm" onClick={stopCam} disabled={count !== null}>
                Stop camera
              </Button>
              <Button variant="ember" size="sm" onClick={capture} disabled={count !== null}>
                <Camera /> Capture
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={demoCapture}>
                Use demo capture
              </Button>
              <Button variant="ember" size="sm" onClick={startCam} loading={camStatus === "requesting"} loadingText="Requesting…">
                <Camera /> Start camera
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const LIVENESS_PROMPTS = ["Look straight at the camera", "Turn your head slowly left", "Now turn right", "Blink twice", "Smile"];

function Liveness({ disabled }: { disabled: boolean }) {
  const liveness = useWizard((s) => s.capture.liveness);
  const patchCapture = useWizard((s) => s.patchCapture);
  const [i, setI] = React.useState(0);

  const run = async () => {
    patchCapture({ liveness: "running" });
    for (let k = 0; k < LIVENESS_PROMPTS.length; k++) {
      setI(k);
      await sleep(900);
      if (useWizard.getState().capture.liveness !== "running") return;
    }
    patchCapture({ liveness: "passed" });
  };

  return (
    <section aria-labelledby="liveness-h" className={cn("mt-8 rounded-xl border p-4 transition-colors", liveness === "passed" ? "border-success/40 bg-success-soft/40" : "border-line bg-surface", disabled && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-4">
        <span className={cn("flex size-10 items-center justify-center rounded-lg", liveness === "passed" ? "bg-success-soft text-success-fg" : "bg-surface-2 text-fg-muted")}>
          {liveness === "passed" ? <CheckCircle2 className="size-5" /> : <ScanEye className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="liveness-h" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            Liveness check <SimulatedBadge label="Placeholder" />
          </h2>
          <p className="text-[13px] text-fg-muted" aria-live="polite">
            {liveness === "passed"
              ? "Verified for this demo. In production, BEAI's identity service confirms a real, present person."
              : liveness === "running"
                ? LIVENESS_PROMPTS[i]
                : disabled
                  ? "Add your media and confirm both statements above to unlock."
                  : "A short guided check that the capture belongs to a real, present person."}
          </p>
        </div>
        {liveness === "passed" ? (
          <Badge tone="success">Passed</Badge>
        ) : (
          <Button variant="ember" size="sm" disabled={disabled || liveness === "running"} loading={liveness === "running"} loadingText="Checking…" onClick={run}>
            Start check
          </Button>
        )}
      </div>
      {liveness === "running" && (
        <div className="mt-4">
          <Progress value={(i + 1) / LIVENESS_PROMPTS.length} tone="ember" size="sm" label="Liveness progress" />
        </div>
      )}
    </section>
  );
}
