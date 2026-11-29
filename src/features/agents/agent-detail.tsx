"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Cpu, FileText, Globe2, MessagesSquare, MoreHorizontal, Plus, Rocket, Smile, Sparkles, Timer, UserRound, X } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, Skeleton } from "@/components/ui/display";
import { Chip, RadioCard, RadioGroup, Switch } from "@/components/ui/controls";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuTrigger, Select, Tooltip } from "@/components/ui/overlay";
import { SegmentedControl, Tabs } from "@/components/ui/tabs";
import { CodeBlock } from "@/components/ui/code-block";
import { Portrait } from "@/components/media/portrait";
import { useAgent, useAgentMutations, useAvatarMap, useLanguages, useVoiceMap } from "@/hooks/queries";
import { toast } from "@/stores/toast";
import { formatNumber, formatRelative, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Agent, KnowledgeSource, Tone } from "@/types/domain";
import { agentStatusTone, embedSnippet, useAgentActions } from "./agent-list";
import { KnowledgeSources, RetrievalSettingsForm } from "./knowledge-manager";
import { Playground } from "./playground";

type TabId = "overview" | "personality" | "knowledge" | "advanced" | "deploy";
const TABS: { value: TabId; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "personality", label: "Personality" },
  { value: "knowledge", label: "Knowledge" },
  { value: "advanced", label: "Advanced" },
  { value: "deploy", label: "Deploy" },
];

export function AgentDetail({ id }: { id: string }) {
  const { data: agent, isLoading, isError } = useAgent(id);
  if (isLoading) return <DetailSkeleton />;
  if (isError || !agent)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<UserRound />}
          title="Agent not found"
          description="It may have been deleted, or the link is incomplete."
          action={
            <Button asChild size="sm" variant="secondary">
              <Link href="/agents">Back to agents</Link>
            </Button>
          }
        />
      </div>
    );
  return <Editor key={agent.id} agent={agent} />;
}

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8">
      <Skeleton className="h-4 w-24" />
      <div className="mt-5 flex items-center gap-4">
        <Skeleton className="size-14 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3.5 w-64" />
        </div>
      </div>
      <Skeleton className="mt-8 h-9 w-full max-w-lg" />
      <Skeleton className="mt-6 h-80 w-full rounded-xl" />
    </div>
  );
}

function Editor({ agent }: { agent: Agent }) {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (params.get("tab") as TabId) || "overview";
  const [draft, setDraft] = React.useState<Agent>(agent);
  const { update } = useAgentMutations();
  const { items, dialogs, toggle, toggling, canToggle } = useAgentActions(agent);
  const avatars = useAvatarMap();
  const avatar = avatars.get(draft.avatarId);
  const dirty = React.useMemo(() => JSON.stringify(stripVolatile(draft)) !== JSON.stringify(stripVolatile(agent)), [draft, agent]);
  const [speaking, setSpeaking] = React.useState(false);

  const patch = (p: Partial<Agent>) => setDraft((d) => ({ ...d, ...p }));
  const setTab = (t: string) => router.replace(`/agents/${agent.id}${t === "overview" ? "" : `?tab=${t}`}`, { scroll: false });

  const save = async () => {
    const endpointIssue = validateAdvanced(draft);
    if (endpointIssue) {
      setTab("advanced");
      toast.error("Check the custom model settings", { description: endpointIssue });
      return;
    }
    const saved = await update.mutateAsync({ id: agent.id, patch: { ...stripVolatile(draft), knowledge: draft.knowledge } });
    setDraft(saved);
    toast.success("Changes saved", { description: agent.status === "live" ? "Live visitors get the update on their next message." : undefined });
  };

  // Warn before leaving with unsaved edits.
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const onKnowledge = React.useCallback((fn: (prev: KnowledgeSource[]) => KnowledgeSource[]) => setDraft((d) => ({ ...d, knowledge: fn(d.knowledge) })), []);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 pb-28 md:px-8 md:py-8 md:pb-28">
      <Link href="/agents" className="inline-flex items-center gap-1.5 text-[13px] text-fg-muted transition-colors hover:text-fg">
        <ArrowLeft className="size-3.5" /> Agents
      </Link>

      <header className="mt-4 flex flex-wrap items-center gap-4">
        <div className="relative">
          {avatar ? <Portrait spec={avatar.portrait} style={avatar.style} framing="head" speaking={speaking} className="size-14 rounded-full" /> : <Skeleton className="size-14 rounded-full" />}
          <span className={cn("absolute right-0 bottom-0 size-3.5 rounded-full ring-[3px] ring-canvas", agent.status === "live" ? "bg-success" : agent.status === "paused" ? "bg-warning" : "bg-fg-subtle")} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-[-0.02em]">{agent.name}</h1>
            <Badge tone={agentStatusTone[agent.status]} size="sm" dot pulse={agent.status === "live"}>
              {agent.status}
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-sm text-fg-muted">{agent.personality.role || "No role set"} · updated {formatRelative(agent.updatedAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          {canToggle && (
            <label className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13px]">
              Live
              <Switch size="sm" checked={agent.status === "live"} disabled={toggling} onCheckedChange={() => void toggle()} aria-label="Agent live" />
            </label>
          )}
          {agent.status === "draft" && (
            <Button
              variant="accent"
              size="sm"
              loading={toggling}
              onClick={async () => {
                await update.mutateAsync({ id: agent.id, patch: { status: "live" } });
                toast.success(`${agent.name} is live`);
              }}
            >
              <Rocket /> Go live
            </Button>
          )}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" size="icon-sm" aria-label="More actions">
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>{items}</MenuContent>
          </Menu>
        </div>
      </header>

      <div className="mt-6">
        <Tabs value={tab} onValueChange={setTab} items={TABS.map((t) => ({ ...t, count: t.value === "knowledge" ? draft.knowledge.length : undefined }))} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="mt-6">
          {tab === "overview" && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <Stat icon={<MessagesSquare />} label="Conversations" value={agent.conversations ? formatNumber(agent.conversations) : "—"} />
                  <Stat icon={<Smile />} label="Satisfaction" value={agent.satisfaction ? `${Math.round(agent.satisfaction * 100)}%` : "—"} />
                  <Stat icon={<Timer />} label="Avg. first response" value={agent.avgLatencyMs ? `${formatNumber(agent.avgLatencyMs)} ms` : "—"} />
                  <Stat icon={<FileText />} label="Knowledge" value={pluralize(draft.knowledge.filter((k) => k.status === "ready").length, "source")} />
                </div>
                <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-2">
                  {avatar && <Portrait spec={avatar.portrait} style={avatar.style} framing="bust" speaking={speaking} className="size-full" />}
                  <span className="absolute top-3 left-3 rounded-md bg-black/50 px-2 py-1 text-[10.5px] font-medium tracking-wide text-white/90 backdrop-blur">DEMO PREVIEW · NO LIVE STREAM</span>
                </div>
              </div>
              <Playground
                agentName={draft.name}
                greeting={draft.personality.greeting}
                sources={draft.knowledge}
                retrieval={draft.retrieval}
                avatar={avatar}
                onSpeakingChange={setSpeaking}
                height="h-[380px]"
              />
            </div>
          )}
          {tab === "personality" && <PersonalityTab draft={draft} patch={patch} />}
          {tab === "knowledge" && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
              <KnowledgeSources sources={draft.knowledge} onChange={onKnowledge} />
              <Card className="p-5 lg:self-start">
                <p className="mb-4 text-[15px] font-semibold tracking-tight">Retrieval</p>
                <RetrievalSettingsForm value={draft.retrieval} onChange={(retrieval) => patch({ retrieval })} />
              </Card>
            </div>
          )}
          {tab === "advanced" && <AdvancedTab draft={draft} patch={patch} />}
          {tab === "deploy" && <DeployTab draft={draft} patch={patch} />}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 flex justify-center px-4"
          >
            <div className="flex w-full max-w-lg items-center gap-3 rounded-xl border border-line bg-inverse py-2 pr-2 pl-4 text-inverse-fg shadow-xl">
              <span className="flex-1 text-[13px]">Unsaved changes</span>
              <Button variant="ghost" size="sm" className="text-inverse-fg hover:bg-white/10" onClick={() => setDraft(agent)}>
                Discard
              </Button>
              <Button size="sm" variant="accent" onClick={save} loading={update.isPending} loadingText="Saving…">
                <Check /> Save
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {dialogs}
    </div>
  );
}

function stripVolatile(a: Agent) {
  // Knowledge indexing progress shouldn't mark the form dirty — compare ids/status only.
  const { updatedAt: _u, conversations: _c, satisfaction: _s, avgLatencyMs: _l, status: _st, ...rest } = a;
  void _u;
  void _c;
  void _s;
  void _l;
  void _st;
  return { ...rest, knowledge: a.knowledge.map((k) => ({ id: k.id, name: k.name })) };
}

const endpointSchema = z.string().trim().url().refine((u) => u.startsWith("https://"), "Custom endpoints must use https://");

function validateAdvanced(a: Agent): string | null {
  if (a.advanced.llmProvider !== "custom") return null;
  const r = endpointSchema.safeParse(a.advanced.customEndpoint ?? "");
  if (!r.success) return "Enter a valid https:// endpoint for your model.";
  if (!a.advanced.customModel?.trim()) return "Enter the model name your endpoint expects.";
  return null;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="flex items-center justify-between text-[13px] text-fg-muted">
        {label} <span className="text-fg-subtle [&_svg]:size-4">{icon}</span>
      </p>
      <p className="mt-2 text-xl font-semibold tracking-tight tabular">{value}</p>
    </Card>
  );
}

const TONES: Tone[] = ["friendly", "professional", "empathetic", "playful", "concise"];

function PersonalityTab({ draft, patch }: { draft: Agent; patch: (p: Partial<Agent>) => void }) {
  const p = draft.personality;
  const voices = useVoiceMap();
  const avatars = useAvatarMap();
  const set = (x: Partial<Agent["personality"]>) => patch({ personality: { ...p, ...x } });
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-5">
        <Field label="Agent name">{(a) => <Input {...a} value={draft.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} />}</Field>
        <Field label="Role">{(a) => <Input {...a} value={p.role} onChange={(e) => set({ role: e.target.value })} />}</Field>
        <div>
          <p className="mb-2 text-[13px] font-medium">Tone</p>
          <div className="flex flex-wrap gap-1.5">
            {TONES.map((t) => (
              <Chip key={t} selected={p.tone === t} onClick={() => set({ tone: t })}>
                {t[0].toUpperCase() + t.slice(1)}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Response length</p>
          <SegmentedControl
            aria-label="Response length"
            value={p.responseStyle}
            onChange={(v) => set({ responseStyle: v })}
            options={[
              { value: "brief", label: "Brief" },
              { value: "balanced", label: "Balanced" },
              { value: "detailed", label: "Detailed" },
            ]}
          />
        </div>
        <Field label="Greeting">{(a) => <Textarea {...a} rows={2} value={p.greeting} onChange={(e) => set({ greeting: e.target.value })} />}</Field>
        <Field label="Instructions" optional>
          {(a) => <Textarea {...a} rows={4} value={p.instructions} onChange={(e) => set({ instructions: e.target.value })} />}
        </Field>
        <Field label="Boundaries" optional>
          {(a) => <Textarea {...a} rows={2} value={p.boundaries} onChange={(e) => set({ boundaries: e.target.value })} />}
        </Field>
      </div>
      <Card className="self-start">
        <CardHeader title="Face & voice" description="Swap without retraining." />
        <div className="flex flex-col gap-4 px-5 pb-5">
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Avatar</p>
            <Select
              aria-label="Avatar"
              value={draft.avatarId}
              onValueChange={(v) => patch({ avatarId: v })}
              options={[...avatars.values()].filter((a) => a.status === "ready").map((a) => ({ value: a.id, label: a.name, description: a.kind === "stock" ? a.style : a.kind }))}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Voice</p>
            <Select aria-label="Voice" value={draft.voiceId} onValueChange={(v) => patch({ voiceId: v })} options={[...voices.values()].map((v) => ({ value: v.id, label: v.name, description: v.accent }))} />
          </div>
        </div>
      </Card>
    </div>
  );
}

function AdvancedTab({ draft, patch }: { draft: Agent; patch: (p: Partial<Agent>) => void }) {
  const adv = draft.advanced;
  const { data: languages } = useLanguages();
  const set = (x: Partial<Agent["advanced"]>) => patch({ advanced: { ...adv, ...x } });
  const endpointError = adv.llmProvider === "custom" && adv.customEndpoint && !endpointSchema.safeParse(adv.customEndpoint).success ? "Use a full https:// URL" : undefined;
  const langName = (code: string) => languages?.find((l) => l.code === code)?.name ?? code;

  return (
    <div className="grid max-w-3xl gap-8">
      <section>
        <h2 className="mb-1 text-[15px] font-semibold tracking-tight">Language model</h2>
        <p className="mb-3 text-[13px] text-fg-muted">Which model generates replies. BEAI handles routing, safety filters and grounding either way.</p>
        <RadioGroup value={adv.llmProvider} onValueChange={(v) => set({ llmProvider: v as "beai" | "custom" })} className="sm:grid-cols-2">
          <RadioCard value="beai" icon={<Sparkles className="size-4" />} title="BEAI managed" description="Tuned for grounded, low-latency conversation." />
          <RadioCard value="custom" icon={<Cpu className="size-4" />} title="Bring your own" description="Point to an OpenAI-compatible endpoint." />
        </RadioGroup>
        <AnimatePresence initial={false}>
          {adv.llmProvider === "custom" && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Endpoint URL" error={endpointError}>
                  {(a) => <Input {...a} value={adv.customEndpoint ?? ""} onChange={(e) => set({ customEndpoint: e.target.value })} placeholder="https://llm.yourcompany.com/v1" />}
                </Field>
                <Field label="Model">{(a) => <Input {...a} value={adv.customModel ?? ""} onChange={(e) => set({ customModel: e.target.value })} placeholder="e.g. support-v3" />}</Field>
              </div>
              <p className="mt-2 text-xs text-fg-subtle">Credentials for custom endpoints are stored server-side by your workspace admin — never paste API keys here.</p>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <section className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
        <ToggleRow title="Conversation memory" body="Remember context within a visitor's session." checked={adv.memory} onChange={(memory) => set({ memory })} />
        <ToggleRow title="Show images" body="Attach relevant images from your sources." checked={adv.generativeUi.images} onChange={(images) => set({ generativeUi: { ...adv.generativeUi, images } })} />
        <ToggleRow title="Inline forms" body="Collect details (e.g. order number) in a form." checked={adv.generativeUi.forms} onChange={(forms) => set({ generativeUi: { ...adv.generativeUi, forms } })} />
        <ToggleRow title="Quizzes" body="Check understanding in training scenarios." checked={adv.generativeUi.quizzes} onChange={(quizzes) => set({ generativeUi: { ...adv.generativeUi, quizzes } })} />
        <ToggleRow title="Video replies" body="Answer with short pre-rendered clips when available." checked={adv.generativeUi.video} onChange={(video) => set({ generativeUi: { ...adv.generativeUi, video } })} />
      </section>

      <section>
        <h2 className="mb-1 text-[15px] font-semibold tracking-tight">Languages</h2>
        <p className="mb-3 text-[13px] text-fg-muted">The agent replies in the visitor&apos;s language when it&apos;s on this list.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {adv.languages.map((code) => (
            <span key={code} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pr-1 pl-2.5 text-xs">
              {langName(code)}
              <button
                type="button"
                aria-label={`Remove ${langName(code)}`}
                disabled={adv.languages.length === 1}
                onClick={() => set({ languages: adv.languages.filter((l) => l !== code) })}
                className="rounded-full p-0.5 hover:bg-surface-3 disabled:opacity-40"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          <div className="w-44">
            <Select
              aria-label="Add language"
              size="sm"
              value=""
              placeholder="Add language…"
              onValueChange={(v) => v && !adv.languages.includes(v) && set({ languages: [...adv.languages, v] })}
              options={(languages ?? []).filter((l) => !adv.languages.includes(l.code)).map((l) => ({ value: l.code, label: l.name }))}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function ToggleRow({ title, body, checked, onChange }: { title: string; body: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 p-4">
      <span>
        <span className="block text-[13px] font-medium">{title}</span>
        <span className="text-xs text-fg-muted">{body}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </label>
  );
}

const ACCENTS = ["#3459E6", "#E4572E", "#1BAF7A", "#7C5CFF", "#111215", "#D9467A"];

function DeployTab({ draft, patch }: { draft: Agent; patch: (p: Partial<Agent>) => void }) {
  const dep = draft.deployment;
  const set = (x: Partial<Agent["deployment"]>) => patch({ deployment: { ...dep, ...x } });
  const [domain, setDomain] = React.useState("");
  const [hexDraft, setHexDraft] = React.useState(dep.accentColor);
  const [lastAccent, setLastAccent] = React.useState(dep.accentColor);
  if (lastAccent !== dep.accentColor) {
    setLastAccent(dep.accentColor);
    setHexDraft(dep.accentColor);
  }

  const addDomain = () => {
    const d = domain.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
    if (!/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) return toast.error("Enter a domain like shop.example.com");
    if (!dep.allowedDomains.includes(d)) set({ allowedDomains: [...dep.allowedDomains, d] });
    setDomain("");
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <div>
          <p className="mb-2 text-[13px] font-medium">Placement</p>
          <SegmentedControl
            aria-label="Widget placement"
            value={dep.widgetPosition}
            onChange={(widgetPosition) => set({ widgetPosition })}
            options={[
              { value: "bottom-right", label: "Bottom right" },
              { value: "bottom-left", label: "Bottom left" },
              { value: "inline", label: "Inline" },
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Theme</p>
          <SegmentedControl
            aria-label="Widget theme"
            value={dep.widgetTheme}
            onChange={(widgetTheme) => set({ widgetTheme })}
            options={[
              { value: "auto", label: "Match site" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Accent colour</p>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENTS.map((c) => (
              <Tooltip key={c} content={c}>
                <button
                  type="button"
                  aria-label={`Accent ${c}`}
                  aria-pressed={dep.accentColor.toLowerCase() === c.toLowerCase()}
                  onClick={() => set({ accentColor: c })}
                  className={cn("size-7 rounded-full ring-offset-2 ring-offset-canvas transition-transform hover:scale-110", dep.accentColor.toLowerCase() === c.toLowerCase() && "ring-2 ring-fg")}
                  style={{ background: c }}
                />
              </Tooltip>
            ))}
            <Input
              value={hexDraft}
              onChange={(e) => {
                setHexDraft(e.target.value);
                if (/^#[0-9a-f]{6}$/i.test(e.target.value)) set({ accentColor: e.target.value });
              }}
              aria-label="Custom accent hex"
              className="h-8 w-28 font-mono text-xs"
              aria-invalid={!/^#[0-9a-f]{6}$/i.test(hexDraft)}
            />
          </div>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-medium">Allowed domains</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addDomain();
            }}
            className="flex gap-2"
          >
            <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="shop.example.com" aria-label="Allowed domain" />
            <Button type="submit" variant="secondary" disabled={!domain.trim()}>
              <Plus /> Add
            </Button>
          </form>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {dep.allowedDomains.length === 0 ? (
              <p className="text-xs text-fg-subtle">No restrictions — the widget loads on any site.</p>
            ) : (
              dep.allowedDomains.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pr-1 pl-2.5 font-mono text-xs">
                  <Globe2 className="size-3 text-fg-subtle" /> {d}
                  <button type="button" aria-label={`Remove ${d}`} onClick={() => set({ allowedDomains: dep.allowedDomains.filter((x) => x !== d) })} className="rounded-full p-0.5 hover:bg-surface-3">
                    <X className="size-3" />
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
        <CodeBlock code={embedSnippet(draft)} language="html" title="Embed code" />
      </div>
      <div className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-xs font-medium tracking-wide text-fg-subtle uppercase">Widget preview</p>
        <WidgetPreview agent={draft} />
      </div>
    </div>
  );
}

function WidgetPreview({ agent }: { agent: Agent }) {
  const avatars = useAvatarMap();
  const av = avatars.get(agent.avatarId);
  const dep = agent.deployment;
  const dark = dep.widgetTheme === "dark";
  const [open, setOpen] = React.useState(true);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
      <div className="flex items-center gap-1.5 border-b border-line bg-surface-2 px-3 py-2">
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="size-2.5 rounded-full bg-line-strong" />
        <span className="ml-2 flex-1 truncate rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-fg-subtle">{dep.allowedDomains[0] ?? "your-site.com"}</span>
      </div>
      <div className="relative h-[420px] bg-[repeating-linear-gradient(0deg,transparent_0_22px,var(--line)_22px_23px)] p-5">
        <div className="h-4 w-1/2 rounded bg-surface-3" />
        <div className="mt-3 h-3 w-3/4 rounded bg-surface-3/70" />
        <div className="mt-2 h-3 w-2/3 rounded bg-surface-3/70" />
        {dep.widgetPosition === "inline" ? (
          <div className={cn("mt-6 overflow-hidden rounded-xl border shadow-md", dark ? "border-white/10 bg-[#16171a] text-white" : "border-black/10 bg-white text-[#111215]")}>
            <WidgetBody agent={agent} av={av} dark={dark} />
          </div>
        ) : (
          <div className={cn("absolute bottom-4 flex flex-col gap-3", dep.widgetPosition === "bottom-right" ? "right-4 items-end" : "left-4 items-start")}>
            <AnimatePresence>
              {open && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.96 }}
                  className={cn("w-64 overflow-hidden rounded-xl border shadow-xl", dark ? "border-white/10 bg-[#16171a] text-white" : "border-black/10 bg-white text-[#111215]")}
                >
                  <WidgetBody agent={agent} av={av} dark={dark} />
                </motion.div>
              )}
            </AnimatePresence>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-label={open ? "Close widget preview" : "Open widget preview"}
              className="size-12 overflow-hidden rounded-full shadow-lg ring-2 ring-white"
              style={{ background: dep.accentColor }}
            >
              {av && <Portrait spec={av.portrait} style={av.style} framing="head" className="size-full" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function WidgetBody({ agent, av, dark }: { agent: Agent; av?: ReturnType<ReturnType<typeof useAvatarMap>["get"]>; dark: boolean }) {
  return (
    <>
      <div className="flex items-center gap-2 px-3 py-2.5 text-white" style={{ background: agent.deployment.accentColor }}>
        {av && <Portrait spec={av.portrait} style={av.style} framing="head" className="size-7 rounded-full ring-1 ring-white/40" />}
        <span className="text-[13px] font-medium">{agent.name}</span>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <p className={cn("max-w-[85%] rounded-xl rounded-bl-sm px-3 py-2 text-xs", dark ? "bg-white/10" : "bg-black/5")}>{agent.personality.greeting || `Hi, I'm ${agent.name}.`}</p>
        <p className={cn("mt-1 rounded-lg border px-3 py-2 text-xs", dark ? "border-white/10 text-white/50" : "border-black/10 text-black/40")}>Ask a question…</p>
      </div>
    </>
  );
}
