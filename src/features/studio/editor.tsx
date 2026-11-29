"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, Reorder, useDragControls } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlignCenter,
  ArrowLeft,
  Captions,
  Check,
  Copy,
  CornerDownRight,
  GripVertical,
  ImageIcon,
  LayoutTemplate,
  Move,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Redo2,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  UserRound,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/display";
import { Slider, Switch } from "@/components/ui/controls";
import { Dropzone } from "@/components/ui/dropzone";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Dialog, Menu, MenuContent, MenuItem, MenuTrigger, Select, Tooltip } from "@/components/ui/overlay";
import { SegmentedControl, Tabs, TabsContent } from "@/components/ui/tabs";
import { Kbd } from "@/components/ui/display";
import { Spinner } from "@/components/ui/spinner";
import { SimPlayer } from "@/components/media/sim-player";
import { Portrait } from "@/components/media/portrait";
import { qk, useAvatarMap, useAvatars, useUsage, useVoices } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { estimateSpeechSeconds, formatDuration, formatNumber } from "@/lib/format";
import { cn, uid } from "@/lib/utils";
import type { Scene, TextOverlay, VideoProjectDoc } from "@/types/domain";
import { SceneCanvas, sceneBackground } from "./scene-canvas";

/* --------------------------------- history -------------------------------- */

interface History {
  past: VideoProjectDoc[];
  present: VideoProjectDoc;
  future: VideoProjectDoc[];
  group?: string;
  at: number;
}
type Action = { type: "set"; doc: VideoProjectDoc; group?: string; at: number } | { type: "undo" } | { type: "redo" };

function historyReducer(h: History, a: Action): History {
  switch (a.type) {
    case "set": {
      // Typing in the same field within a second coalesces into one undo step.
      const merge = !!a.group && a.group === h.group && a.at - h.at < 1200;
      return { past: merge ? h.past : [...h.past.slice(-49), h.present], present: a.doc, future: [], group: a.group, at: a.at };
    }
    case "undo":
      if (!h.past.length) return h;
      return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], at: 0 };
    case "redo":
      if (!h.future.length) return h;
      return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), at: 0 };
  }
}

/* --------------------------------- presets -------------------------------- */

const SOLIDS = ["#F4F1EA", "#E9E4DA", "#DDE7F0", "#F3E2D8", "#1C2233", "#111215"];
const GRADIENTS = [
  "linear-gradient(135deg,#1C2233,#2E3A55)",
  "linear-gradient(135deg,#3459E6,#7C5CFF)",
  "linear-gradient(160deg,#0F2027,#2C5364)",
  "linear-gradient(135deg,#F6D5C4,#E4572E)",
  "radial-gradient(circle at 30% 20%,#2A2F3A,#0D0E10)",
  "linear-gradient(135deg,#E9F5EE,#B8E0C8)",
];

function newScene(): Scene {
  return {
    id: uid("sc"),
    script: "",
    durationSec: 8,
    background: { type: "solid", value: "#F4F1EA" },
    placement: "center",
    avatarX: 0.5,
    avatarY: 0.55,
    avatarScale: 1,
    overlays: [],
    transition: "fade",
  };
}

const sceneSeconds = (s: Scene) => Math.max(3, estimateSpeechSeconds(s.script.replace(/\[pause[^\]]*\]/g, "")) + (s.script.match(/\[pause/g)?.length ?? 0));

/* ---------------------------------- shell --------------------------------- */

export function StudioEditor({ id }: { id: string }) {
  const { data, isLoading, isError } = useQuery({ queryKey: qk.studio(id), queryFn: () => services.studio.getDoc(id), staleTime: Infinity, retry: false });
  if (isLoading)
    return (
      <div className="flex h-[calc(100dvh-56px)] flex-col">
        <Skeleton className="h-14 rounded-none" />
        <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[220px_1fr_300px]">
          <Skeleton className="rounded-xl" />
          <Skeleton className="rounded-xl" />
          <Skeleton className="rounded-xl" />
        </div>
      </div>
    );
  if (isError || !data)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState title="Project not found" description="It may have been deleted." action={<Button asChild size="sm" variant="secondary"><Link href="/studio">Back to studio</Link></Button>} />
      </div>
    );
  return <Editor key={data.id} initial={data} />;
}

type SaveState = "saved" | "saving" | "unsaved" | "error";

function Editor({ initial }: { initial: VideoProjectDoc }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [h, dispatch] = React.useReducer(historyReducer, { past: [], present: initial, future: [], at: 0 });
  const doc = h.present;
  const [selected, setSelected] = React.useState(doc.scenes[0]?.id);
  const [overlayId, setOverlayId] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [generateOpen, setGenerateOpen] = React.useState(false);
  const [mobilePanel, setMobilePanel] = React.useState<"scenes" | "inspect" | null>(null);
  const avatars = useAvatarMap();
  const avatar = avatars.get(doc.avatarId);
  const scene = doc.scenes.find((s) => s.id === selected) ?? doc.scenes[0];
  const sceneIndex = doc.scenes.findIndex((s) => s.id === scene?.id);
  const total = doc.scenes.reduce((n, s) => n + sceneSeconds(s), 0);
  const state: SaveState = saving ? "saving" : saveError ? "error" : saved === doc ? "saved" : "unsaved";

  const set = React.useCallback((fn: (d: VideoProjectDoc) => VideoProjectDoc, group?: string) => {
    dispatch({ type: "set", doc: fn(h.present), group, at: Date.now() });
  }, [h.present]);
  const setScene = (patch: Partial<Scene>, group?: string) => set((d) => ({ ...d, scenes: d.scenes.map((s) => (s.id === scene.id ? { ...s, ...patch } : s)) }), group);

  // Debounced autosave.
  React.useEffect(() => {
    if (saved === doc) return;
    const t = setTimeout(async () => {
      setSaving(true);
      try {
        await services.studio.saveDoc(doc);
        setSaved(doc);
        setSaveError(false);
        qc.setQueryData(qk.studio(doc.id), doc);
      } catch {
        setSaveError(true);
      } finally {
        setSaving(false);
      }
    }, 900);
    return () => clearTimeout(t);
  }, [doc, saved, qc]);

  // Undo / redo shortcuts (native undo inside text fields is left alone).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!scene) return null;

  const addScene = () => {
    const s = newScene();
    set((d) => ({ ...d, scenes: [...d.scenes.slice(0, sceneIndex + 1), { ...s, background: scene.background }, ...d.scenes.slice(sceneIndex + 1)] }));
    setSelected(s.id);
  };
  const duplicateScene = (sc: Scene) => {
    const copy = { ...structuredClone(sc), id: uid("sc"), overlays: sc.overlays.map((o) => ({ ...o, id: uid("tx") })) };
    const i = doc.scenes.findIndex((s) => s.id === sc.id);
    set((d) => ({ ...d, scenes: [...d.scenes.slice(0, i + 1), copy, ...d.scenes.slice(i + 1)] }));
    setSelected(copy.id);
  };
  const deleteScene = (sc: Scene) => {
    if (doc.scenes.length === 1) return;
    const i = doc.scenes.findIndex((s) => s.id === sc.id);
    set((d) => ({ ...d, scenes: d.scenes.filter((s) => s.id !== sc.id) }));
    const remaining = doc.scenes.filter((s) => s.id !== sc.id);
    if (sc.id === scene.id) setSelected(remaining[Math.max(0, i - 1)]?.id ?? remaining[0]?.id);
    toast.success("Scene deleted", { description: "Press Ctrl+Z to undo." });
  };

  const scenesPanel = (
    <ScenesPanel
      doc={doc}
      selected={scene.id}
      avatar={avatar}
      onSelect={(sid) => {
        setSelected(sid);
        setOverlayId(null);
        setMobilePanel(null);
      }}
      onReorder={(scenes) => set((d) => ({ ...d, scenes }), "reorder")}
      onAdd={addScene}
      onDuplicate={duplicateScene}
      onDelete={deleteScene}
    />
  );
  const inspector = <Inspector doc={doc} scene={scene} setDoc={set} setScene={setScene} overlayId={overlayId} setOverlayId={setOverlayId} />;

  return (
    <div className="flex min-h-[calc(100dvh-56px)] flex-col lg:h-[calc(100dvh-56px)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 md:px-4">
        <Tooltip content="Back to studio">
          <Button asChild variant="ghost" size="icon-sm">
            <Link href="/studio" aria-label="Back to studio">
              <ArrowLeft />
            </Link>
          </Button>
        </Tooltip>
        <Input
          value={doc.title}
          onChange={(e) => set((d) => ({ ...d, title: e.target.value }), "title")}
          aria-label="Video title"
          className="h-8 w-44 border-transparent bg-transparent font-medium shadow-none hover:border-line focus:border-cobalt md:w-64"
        />
        <SaveIndicator state={state} />
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Tooltip content="Undo" shortcut="Ctrl Z">
            <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!h.past.length} onClick={() => dispatch({ type: "undo" })}>
              <Undo2 />
            </Button>
          </Tooltip>
          <Tooltip content="Redo" shortcut="Ctrl ⇧ Z">
            <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!h.future.length} onClick={() => dispatch({ type: "redo" })}>
              <Redo2 />
            </Button>
          </Tooltip>
          <span className="mx-1 hidden h-5 w-px bg-line md:block" />
          <SegmentedControl
            aria-label="Aspect ratio"
            size="sm"
            value={doc.aspect}
            onChange={(aspect) => set((d) => ({ ...d, aspect }))}
            options={[
              { value: "16:9", label: "16:9", title: "Landscape" },
              { value: "9:16", label: "9:16", title: "Vertical" },
              { value: "1:1", label: "1:1", title: "Square" },
            ]}
          />
          <Tooltip content={doc.subtitles ? "Subtitles on" : "Subtitles off"}>
            <Button variant={doc.subtitles ? "secondary" : "ghost"} size="icon-sm" aria-pressed={doc.subtitles} aria-label="Toggle subtitles" onClick={() => set((d) => ({ ...d, subtitles: !d.subtitles }))}>
              <Captions />
            </Button>
          </Tooltip>
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>
            <Play /> Preview
          </Button>
          <Button variant="accent" size="sm" onClick={() => setGenerateOpen(true)}>
            <Sparkles /> Generate
          </Button>
        </div>
      </div>

      {/* Mobile panel switcher */}
      <div className="flex gap-2 border-b border-line px-3 py-2 lg:hidden">
        <Button variant="secondary" size="sm" onClick={() => setMobilePanel("scenes")}>
          <PanelLeft /> Scenes ({doc.scenes.length})
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setMobilePanel("inspect")}>
          <PanelRight /> Edit scene
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[220px_minmax(0,1fr)_320px]">
        <aside className="hidden min-h-0 overflow-y-auto border-r border-line bg-surface lg:block">{scenesPanel}</aside>

        <main className="flex min-h-0 flex-col overflow-y-auto bg-canvas">
          <div className="flex flex-1 items-center justify-center p-4 md:p-8">
            <motion.div layout transition={{ type: "spring", stiffness: 300, damping: 32 }} className={cn("w-full", doc.aspect === "16:9" ? "max-w-3xl" : doc.aspect === "1:1" ? "max-w-md" : "max-w-[300px]")}>
              <SceneCanvas
                scene={scene}
                avatar={avatar}
                aspect={doc.aspect}
                subtitles={doc.subtitles}
                selectedOverlay={overlayId}
                onSelectOverlay={setOverlayId}
                onMoveOverlay={(oid, x, y) => setScene({ overlays: scene.overlays.map((o) => (o.id === oid ? { ...o, x, y } : o)) })}
                className="rounded-xl shadow-lg ring-1 ring-line"
              />
              <p className="mt-2 text-center text-[11.5px] text-fg-subtle">
                Scene {sceneIndex + 1} of {doc.scenes.length} · drag text to reposition · total ≈ {formatDuration(total)}
              </p>
            </motion.div>
          </div>
          <div className="border-t border-line bg-surface p-4">
            <div className="mx-auto max-w-3xl">
              <div className="mb-2 flex items-center justify-between">
                <Label htmlFor="scene-script" className="text-[13px]">
                  Scene {sceneIndex + 1} script
                </Label>
                <div className="flex items-center gap-3 text-xs text-fg-subtle">
                  <span className="tabular">≈ {formatDuration(sceneSeconds(scene))}</span>
                  <button type="button" className="hover:text-fg" onClick={() => setScene({ script: `${scene.script.trimEnd()} [pause 1s] ` }, `script:${scene.id}`)}>
                    + Pause
                  </button>
                </div>
              </div>
              <Textarea
                id="scene-script"
                rows={3}
                value={scene.script}
                maxLength={1500}
                placeholder="What the presenter says in this scene…"
                onChange={(e) => setScene({ script: e.target.value }, `script:${scene.id}`)}
              />
            </div>
          </div>
        </main>

        <aside className="hidden min-h-0 overflow-y-auto border-l border-line bg-surface lg:block">{inspector}</aside>
      </div>

      {/* Mobile drawers */}
      <Dialog open={mobilePanel === "scenes"} onOpenChange={(v) => !v && setMobilePanel(null)} title="Scenes" size="sm">
        {scenesPanel}
      </Dialog>
      <Dialog open={mobilePanel === "inspect"} onOpenChange={(v) => !v && setMobilePanel(null)} title={`Scene ${sceneIndex + 1}`} size="md">
        {inspector}
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen} title={`Preview · ${doc.title}`} description="Animated preview of your script — the final render comes from the rendering service." size="xl">
        <SimPlayer
          avatar={avatar}
          script={doc.scenes.map((s) => s.script).join(" ")}
          background={sceneBackground(doc.scenes[0]).backgroundImage ?? sceneBackground(doc.scenes[0]).backgroundColor}
          aspect={doc.aspect}
          title={doc.title}
          defaultSubtitles={doc.subtitles}
          className={cn(doc.aspect === "9:16" && "mx-auto max-w-[300px]", doc.aspect === "1:1" && "mx-auto max-w-md")}
        />
      </Dialog>

      <GenerateDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        doc={doc}
        total={total}
        onStarted={() => {
          void qc.invalidateQueries({ queryKey: ["projects"] });
          router.push(`/videos/${doc.id}`);
        }}
        ensureSaved={async () => {
          if (saved !== doc) {
            await services.studio.saveDoc(doc);
            setSaved(doc);
          }
        }}
      />
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-fg-subtle" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={state} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} className="flex items-center gap-1.5">
          {state === "saving" ? (
            <>
              <Spinner className="size-3" /> Saving…
            </>
          ) : state === "saved" ? (
            <>
              <Check className="size-3.5 text-success" /> Saved
            </>
          ) : state === "error" ? (
            <span className="text-danger-fg">Couldn&apos;t save — retrying</span>
          ) : (
            <>Unsaved changes</>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* --------------------------------- scenes --------------------------------- */

function ScenesPanel({
  doc,
  selected,
  avatar,
  onSelect,
  onReorder,
  onAdd,
  onDuplicate,
  onDelete,
}: {
  doc: VideoProjectDoc;
  selected: string;
  avatar?: ReturnType<ReturnType<typeof useAvatarMap>["get"]>;
  onSelect: (id: string) => void;
  onReorder: (s: Scene[]) => void;
  onAdd: () => void;
  onDuplicate: (s: Scene) => void;
  onDelete: (s: Scene) => void;
}) {
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between px-1">
        <p className="text-xs font-medium tracking-wide text-fg-subtle uppercase">Scenes</p>
        <Tooltip content="Add scene">
          <Button variant="ghost" size="icon-xs" aria-label="Add scene" onClick={onAdd}>
            <Plus />
          </Button>
        </Tooltip>
      </div>
      <Reorder.Group axis="y" values={doc.scenes} onReorder={onReorder} className="flex flex-col gap-2">
        {doc.scenes.map((s, i) => (
          <SceneItem
            key={s.id}
            scene={s}
            index={i}
            doc={doc}
            avatar={avatar}
            active={s.id === selected}
            onSelect={() => onSelect(s.id)}
            onDuplicate={() => onDuplicate(s)}
            onDelete={() => onDelete(s)}
            canDelete={doc.scenes.length > 1}
          />
        ))}
      </Reorder.Group>
      <Button variant="secondary" size="sm" className="w-full" onClick={onAdd}>
        <Plus /> Add scene
      </Button>
    </div>
  );
}

function SceneItem({
  scene: s,
  index,
  doc,
  avatar,
  active,
  onSelect,
  onDuplicate,
  onDelete,
  canDelete,
}: {
  scene: Scene;
  index: number;
  doc: VideoProjectDoc;
  avatar?: ReturnType<ReturnType<typeof useAvatarMap>["get"]>;
  active: boolean;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={s} dragListener={false} dragControls={controls} className="relative" whileDrag={{ scale: 1.03, boxShadow: "0 12px 28px rgb(0 0 0 / .18)", zIndex: 10 }}>
      <div className={cn("group rounded-lg border bg-surface p-1.5 transition-colors", active ? "border-cobalt ring-2 ring-cobalt/25" : "border-line hover:border-line-strong")}>
        <button type="button" onClick={onSelect} className="block w-full text-left outline-none focus-visible:outline-2 focus-visible:outline-cobalt" aria-label={`Scene ${index + 1}`} aria-current={active}>
          <SceneCanvas scene={s} avatar={avatar} aspect={doc.aspect === "9:16" ? "1:1" : doc.aspect} className="rounded-md" />
        </button>
        <div className="mt-1.5 flex items-center gap-1">
          <button
            type="button"
            aria-label={`Reorder scene ${index + 1}`}
            onPointerDown={(e) => controls.start(e)}
            className="cursor-grab touch-none rounded p-0.5 text-fg-subtle hover:text-fg active:cursor-grabbing"
          >
            <GripVertical className="size-3.5" />
          </button>
          <span className="text-xs font-medium">{index + 1}</span>
          <span className="truncate text-[11px] text-fg-subtle">{s.script ? s.script.slice(0, 24) : "Empty scene"}</span>
          <Menu>
            <MenuTrigger asChild>
              <button type="button" aria-label={`Scene ${index + 1} actions`} className="ml-auto rounded p-0.5 text-fg-subtle opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100 data-[state=open]:opacity-100">
                <CornerDownRight className="size-3.5 rotate-90" />
              </button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem icon={<Copy />} onSelect={onDuplicate}>
                Duplicate
              </MenuItem>
              <MenuItem icon={<Trash2 />} destructive disabled={!canDelete} onSelect={onDelete}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>
    </Reorder.Item>
  );
}

/* -------------------------------- inspector ------------------------------- */

function Inspector({
  doc,
  scene,
  setDoc,
  setScene,
  overlayId,
  setOverlayId,
}: {
  doc: VideoProjectDoc;
  scene: Scene;
  setDoc: (fn: (d: VideoProjectDoc) => VideoProjectDoc, group?: string) => void;
  setScene: (p: Partial<Scene>, group?: string) => void;
  overlayId: string | null;
  setOverlayId: (id: string | null) => void;
}) {
  const [tab, setTab] = React.useState("presenter");
  const [lastOverlay, setLastOverlay] = React.useState(overlayId);
  if (overlayId !== lastOverlay) {
    setLastOverlay(overlayId);
    if (overlayId) setTab("text");
  }
  const { data: avatars } = useAvatars();
  const { data: voices } = useVoices();

  return (
    <div className="p-4">
      <Tabs
        value={tab}
        onValueChange={setTab}
        size="sm"
        variant="pill"
        items={[
          { value: "presenter", label: "Presenter", icon: <UserRound /> },
          { value: "background", label: "Scene", icon: <ImageIcon /> },
          { value: "text", label: "Text", icon: <Type /> },
        ]}
      >
        <TabsContent value="presenter" className="mt-4 flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[13px] font-medium">Avatar</p>
            <div className="grid grid-cols-4 gap-1.5">
              {(avatars ?? [])
                .filter((a) => a.status === "ready")
                .map((a) => (
                  <Tooltip key={a.id} content={a.name}>
                    <button
                      type="button"
                      aria-label={a.name}
                      aria-pressed={doc.avatarId === a.id}
                      onClick={() => setDoc((d) => ({ ...d, avatarId: a.id, voiceId: a.defaultVoiceId ?? d.voiceId }))}
                      className={cn("overflow-hidden rounded-lg border transition-[border-color,box-shadow]", doc.avatarId === a.id ? "border-cobalt ring-2 ring-cobalt/30" : "border-line hover:border-line-strong")}
                    >
                      <Portrait spec={a.portrait} style={a.style} framing="head" className="aspect-square w-full" />
                    </button>
                  </Tooltip>
                ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Voice</p>
            <Select aria-label="Voice" value={doc.voiceId} onValueChange={(v) => setDoc((d) => ({ ...d, voiceId: v }))} options={(voices ?? []).map((v) => ({ value: v.id, label: v.name, description: v.accent }))} />
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Placement</p>
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  ["left", "Left"],
                  ["center", "Center"],
                  ["right", "Right"],
                  ["corner", "Corner"],
                  ["custom", "Free"],
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={scene.placement === v}
                  onClick={() => setScene({ placement: v })}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10.5px] transition-colors",
                    scene.placement === v ? "border-cobalt bg-cobalt-soft text-cobalt-fg" : "border-line text-fg-muted hover:border-line-strong",
                  )}
                >
                  <PlacementGlyph p={v} />
                  {l}
                </button>
              ))}
            </div>
            <AnimatePresence initial={false}>
              {scene.placement === "custom" && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="mt-4 flex flex-col gap-4">
                    <SliderRow label="Horizontal" value={scene.avatarX} min={0.1} max={0.9} format={(v) => `${Math.round(v * 100)}%`} onChange={(avatarX) => setScene({ avatarX }, `ax:${scene.id}`)} />
                    <SliderRow label="Vertical" value={scene.avatarY} min={0.3} max={0.8} format={(v) => `${Math.round(v * 100)}%`} onChange={(avatarY) => setScene({ avatarY }, `ay:${scene.id}`)} />
                    <SliderRow label="Size" value={scene.avatarScale} min={0.4} max={1.3} format={(v) => `${Math.round(v * 100)}%`} onChange={(avatarScale) => setScene({ avatarScale }, `as:${scene.id}`)} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </TabsContent>

        <TabsContent value="background" className="mt-4 flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[13px] font-medium">Solid</p>
            <div className="grid grid-cols-6 gap-1.5">
              {SOLIDS.map((c) => (
                <Swatch key={c} style={{ background: c }} label={c} active={scene.background.type === "solid" && scene.background.value === c} onClick={() => setScene({ background: { type: "solid", value: c } })} />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Gradient</p>
            <div className="grid grid-cols-6 gap-1.5">
              {GRADIENTS.map((g, i) => (
                <Swatch key={g} style={{ backgroundImage: g }} label={`Gradient ${i + 1}`} active={scene.background.type === "gradient" && scene.background.value === g} onClick={() => setScene({ background: { type: "gradient", value: g } })} />
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Image</p>
            <Dropzone
              compact
              accept={["image/jpeg", "image/png", "image/webp"]}
              maxBytes={15 * 1024 * 1024}
              onFiles={([f]) => setScene({ background: { type: "image", value: URL.createObjectURL(f) } })}
              onReject={(r) => toast.error("Image not added", { description: r })}
              title="Drop a background image"
              hint="JPG, PNG or WebP · kept in this browser session until the asset service is connected"
              icon={<ImageIcon />}
            />
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Transition in</p>
            <SegmentedControl
              aria-label="Transition"
              size="sm"
              value={scene.transition}
              onChange={(transition) => setScene({ transition })}
              options={[
                { value: "cut", label: "Cut" },
                { value: "fade", label: "Fade" },
                { value: "slide", label: "Slide" },
              ]}
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDoc((d) => ({ ...d, scenes: d.scenes.map((s) => ({ ...s, background: scene.background })) }))}
          >
            <LayoutTemplate /> Apply background to all scenes
          </Button>
        </TabsContent>

        <TabsContent value="text" className="mt-4 flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["title", "Title"],
                ["lower-third", "Lower third"],
                ["caption", "Caption"],
              ] as const
            ).map(([style, label]) => (
              <Button
                key={style}
                variant="secondary"
                size="sm"
                onClick={() => {
                  const o: TextOverlay = { id: uid("tx"), text: style === "title" ? doc.title : style === "lower-third" ? "Name · Role" : "Caption text", style, x: style === "title" ? 0.08 : 0.06, y: style === "title" ? 0.12 : 0.66 };
                  setScene({ overlays: [...scene.overlays, o] });
                  setOverlayId(o.id);
                }}
              >
                <Plus /> {label}
              </Button>
            ))}
          </div>
          {scene.overlays.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-fg-subtle">No text on this scene yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {scene.overlays.map((o) => (
                <li key={o.id} className={cn("rounded-lg border p-2.5 transition-colors", overlayId === o.id ? "border-cobalt bg-cobalt-soft/40" : "border-line")}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="text-[11px] font-medium text-fg-muted capitalize">{o.style.replace("-", " ")}</span>
                    <Tooltip content="Centre horizontally">
                      <button type="button" aria-label="Centre horizontally" onClick={() => setScene({ overlays: scene.overlays.map((x) => (x.id === o.id ? { ...x, x: 0.3 } : x)) })} className="ml-auto rounded p-1 text-fg-subtle hover:bg-surface-2 hover:text-fg">
                        <AlignCenter className="size-3.5" />
                      </button>
                    </Tooltip>
                    <Tooltip content="Drag on the canvas or use arrow keys">
                      <span className="rounded p-1 text-fg-subtle">
                        <Move className="size-3.5" />
                      </span>
                    </Tooltip>
                    <Tooltip content="Remove">
                      <button
                        type="button"
                        aria-label="Remove text"
                        onClick={() => {
                          setScene({ overlays: scene.overlays.filter((x) => x.id !== o.id) });
                          if (overlayId === o.id) setOverlayId(null);
                        }}
                        className="rounded p-1 text-fg-subtle hover:bg-danger-soft hover:text-danger-fg"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </Tooltip>
                  </div>
                  <Input
                    value={o.text}
                    onFocus={() => setOverlayId(o.id)}
                    onChange={(e) => setScene({ overlays: scene.overlays.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) }, `tx:${o.id}`)}
                    aria-label={`${o.style} text`}
                    className="h-8 text-[13px]"
                  />
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PlacementGlyph({ p }: { p: Scene["placement"] }) {
  const pos = { left: "left-1 bottom-0", center: "left-1/2 -translate-x-1/2 bottom-0", right: "right-1 bottom-0", corner: "right-0.5 bottom-0.5 scale-75", custom: "left-1/2 top-1/2 -translate-1/2" }[p];
  return (
    <span className="relative block h-5 w-8 overflow-hidden rounded-sm bg-current/10">
      <span className={cn("absolute h-4 w-2.5 rounded-t-full bg-current/70", pos)} />
    </span>
  );
}

function Swatch({ style, label, active, onClick }: { style: React.CSSProperties; label: string; active: boolean; onClick: () => void }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        style={style}
        className={cn("aspect-square rounded-md ring-1 ring-black/10 ring-inset transition-transform hover:scale-105", active && "outline-2 outline-offset-2 outline-cobalt")}
      />
    </Tooltip>
  );
}

function SliderRow({ label, value, min, max, format, onChange }: { label: string; value: number; min: number; max: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-xs">
        <span className="text-fg-muted">{label}</span>
        <span className="font-mono tabular">{format(value)}</span>
      </div>
      <Slider aria-label={label} min={min} max={max} step={0.01} value={[value]} onValueChange={([v]) => onChange(v)} />
    </div>
  );
}

/* -------------------------------- generate -------------------------------- */

function GenerateDialog({
  open,
  onOpenChange,
  doc,
  total,
  onStarted,
  ensureSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  doc: VideoProjectDoc;
  total: number;
  onStarted: () => void;
  ensureSaved: () => Promise<void>;
}) {
  const { data: usage } = useUsage();
  const [busy, setBusy] = React.useState(false);
  const [notify, setNotify] = React.useState(true);
  const credits = Math.max(5, Math.ceil(total / 2));
  const left = usage ? usage.creditsTotal - usage.creditsUsed : undefined;
  const empty = doc.scenes.filter((s) => !s.script.trim()).length;

  const go = async () => {
    setBusy(true);
    try {
      await ensureSaved();
      const script = doc.scenes.map((s) => s.script.trim()).filter(Boolean).join(" ");
      await services.projects.update(doc.id, { script, durationSec: Math.round(total), scenes: doc.scenes.length });
      await services.generation.start({
        draft: { path: "agent", name: doc.title, avatarId: doc.avatarId, voiceId: doc.voiceId, voiceSettings: { speed: 1, pitch: 0, stability: 60 }, deliveryMode: "video", script, language: "en", expression: "neutral" },
        title: doc.title,
        kind: "video",
        projectId: doc.id,
      });
      toast.success("Rendering started", { description: notify ? "We'll notify you when it's ready. (Simulated render.)" : "Simulated render in progress." });
      onOpenChange(false);
      onStarted();
    } catch {
      toast.error("Couldn't start rendering");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Generate video"
      description={`${doc.scenes.length} scenes · ≈ ${formatDuration(total)} · ${doc.aspect} · 1080p`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="accent" onClick={go} loading={busy} loadingText="Starting…" disabled={empty === doc.scenes.length || (left !== undefined && credits > left)}>
            <Sparkles /> Generate
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2.5">
          <span className="flex items-center gap-1.5">
            <Zap className="size-4 text-cobalt" /> Estimated cost
          </span>
          <span className="font-medium tabular">{credits} credits</span>
        </div>
        {left !== undefined && <p className="text-xs text-fg-subtle">{formatNumber(left)} credits available after this cycle&apos;s usage.</p>}
        {empty > 0 && (
          <p className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-fg">
            {empty === doc.scenes.length ? "Add a script to at least one scene." : `${empty} empty scene${empty > 1 ? "s" : ""} will be skipped.`}
          </p>
        )}
        <label className="flex items-center justify-between gap-3 pt-1">
          <span>Notify me when it&apos;s ready</span>
          <Switch size="sm" checked={notify} onCheckedChange={setNotify} aria-label="Notify when ready" />
        </label>
        <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
          <Kbd>Esc</Kbd> to keep editing
        </p>
      </div>
    </Dialog>
  );
}
