/**
 * Mock adapters — FRONTEND DEMONSTRATION ONLY.
 * Nothing here performs AI work. Progress, replies and results are simulated
 * so the interface can be exercised end-to-end before the real services exist.
 */
import { LANGUAGES } from "@/mocks/catalog";
import { DEFAULT_RETRIEVAL, DEMO_USER, PLANS } from "@/mocks/seed";
import { useDemoStore, latencyFactor } from "@/stores/demo";
import type {
  Agent,
  AgentReply,
  AnalyticsOverview,
  AnalyticsRange,
  Avatar,
  GenerationJob,
  JobStage,
  KnowledgeSource,
  Project,
  Scene,
  Session,
  VideoProjectDoc,
  Voice,
} from "@/types/domain";
import { seeded } from "@/lib/utils";
import { ServiceError, type Services } from "../contracts";
import { getDb, latency, persistDb, pushActivity, pushNotification } from "./db";

const nowIso = () => new Date().toISOString();
const newId = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const failing = () => useDemoStore.getState().simulateFailures;

function makeSession(email?: string, name?: string): Session {
  const d = getDb();
  if (email) d.user.email = email;
  if (name) d.user.name = name;
  persistDb();
  return {
    user: { ...d.user },
    token: `demo.${Math.random().toString(36).slice(2)}`,
    expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  };
}

/* ------------------------------- Generation ------------------------------- */

const VIDEO_STAGES: JobStage[] = [
  { id: "prepare", label: "Preparing assets", weight: 0.12 },
  { id: "voice", label: "Synthesizing voice", weight: 0.22 },
  { id: "render", label: "Rendering lip-sync + expression", weight: 0.4 },
  { id: "compose", label: "Compositing scenes", weight: 0.16 },
  { id: "encode", label: "Encoding 1080p MP4", weight: 0.1 },
];

const LIVE_STAGES: JobStage[] = [
  { id: "provision", label: "Provisioning agent", weight: 0.2 },
  { id: "index", label: "Indexing knowledge base", weight: 0.35 },
  { id: "warm", label: "Warming up avatar and voice", weight: 0.3 },
  { id: "stream", label: "Opening real-time stream", weight: 0.15 },
];

const jobs = new Map<string, GenerationJob>();
const jobListeners = new Map<string, Set<(j: GenerationJob) => void>>();
const allListeners = new Set<(jobs: GenerationJob[]) => void>();
const timers = new Map<string, ReturnType<typeof setInterval>>();

function emit(job: GenerationJob) {
  jobs.set(job.id, job);
  jobListeners.get(job.id)?.forEach((fn) => fn(job));
  const list = [...jobs.values()];
  allListeners.forEach((fn) => fn(list));
}

function stageForProgress(stages: JobStage[], progress: number) {
  let acc = 0;
  for (let i = 0; i < stages.length; i++) {
    acc += stages[i].weight;
    if (progress < acc - 1e-6) return i;
  }
  return stages.length - 1;
}

function runJob(jobId: string) {
  clearInterval(timers.get(jobId));
  const totalMs = (jobs.get(jobId)?.mode === "live" ? 15_000 : 24_000) * latencyFactor();
  const tick = 200;
  const failAt = failing() ? 0.55 + Math.random() * 0.1 : Infinity;
  let queueTicks = 0;

  const t = setInterval(() => {
    const job = jobs.get(jobId);
    if (!job || job.status === "cancelled") {
      clearInterval(t);
      return;
    }
    if (job.status === "queued") {
      queueTicks++;
      if (queueTicks % 8 === 0) {
        const queuePosition = job.queuePosition - 1;
        emit({ ...job, queuePosition, status: queuePosition <= 0 ? "running" : "queued" });
      }
      return;
    }
    // Slight ease so the last stretch feels deliberate rather than linear.
    const step = (tick / totalMs) * (job.progress > 0.85 ? 0.7 : 1.08);
    const progress = Math.min(1, job.progress + step);
    if (progress >= failAt) {
      clearInterval(t);
      const failed: GenerationJob = {
        ...job,
        progress,
        status: "failed",
        error: "Lip-sync alignment check failed on scene 2. (Simulated failure — demo controls)",
      };
      emit(failed);
      setProject(job.projectId, {
        status: "failed",
        failureReason: failed.error,
        progress: undefined,
      });
      pushNotification({
        kind: "error",
        title: "Generation failed",
        body: `“${job.title}” could not be completed.`,
        href: `/videos/${job.projectId}`,
      });
      return;
    }
    const remaining = Math.max(0, ((1 - progress) * totalMs) / 1000);
    if (progress >= 1) {
      clearInterval(t);
      emit({
        ...job,
        progress: 1,
        stageIndex: job.stages.length - 1,
        etaSec: 0,
        status: "completed",
      });
      setProject(job.projectId, { status: "completed", progress: undefined });
      pushNotification({
        kind: "success",
        title: job.mode === "live" ? "Agent ready to test" : "Video ready",
        body: `“${job.title}” finished ${job.mode === "live" ? "provisioning" : "rendering"}.`,
        href: job.kind === "agent" ? `/agents` : `/videos/${job.projectId}`,
      });
      pushActivity({ verb: "generated", subject: job.title, href: `/videos/${job.projectId}` });
      return;
    }
    emit({
      ...job,
      progress,
      stageIndex: stageForProgress(job.stages, progress),
      etaSec: remaining,
    });
    setProject(job.projectId, { progress });
  }, tick);
  timers.set(jobId, t);
}

function setProject(id: string, patch: Partial<Project>) {
  const d = getDb();
  const i = d.projects.findIndex((p) => p.id === id);
  if (i >= 0) {
    d.projects[i] = { ...d.projects[i], ...patch, updatedAt: nowIso() };
    persistDb();
  }
}

/* --------------------------------- Agents --------------------------------- */

const CANNED: { match: RegExp; answer: string; location: string }[] = [
  {
    match: /return|refund|exchange/i,
    answer:
      "You can return unworn items within 30 days with a receipt. Refunds go back to the original payment method within 5–7 business days.",
    location: "p.2, §4",
  },
  {
    match: /ship|deliver|track/i,
    answer:
      "Standard shipping takes 3–5 business days; express arrives in 1–2. You'll get a tracking link by email as soon as the order leaves the warehouse.",
    location: "p.1, §2",
  },
  {
    match: /hour|open|store|location/i,
    answer:
      "Stores are open Monday to Saturday, 9:00–19:00, and Sunday 11:00–17:00. Holiday hours are listed on the stores page.",
    location: "section “Opening hours”",
  },
  {
    match: /size|fit/i,
    answer:
      "Most customers take their usual size. If you're between sizes, the guide recommends sizing up for outerwear.",
    location: "p.1, table 2",
  },
  {
    match: /leave|holiday|vacation|pto/i,
    answer:
      "Full-time employees receive 25 days of annual leave plus public holidays. Requests need two weeks' notice through the HR portal.",
    location: "p.3, §2.1",
  },
  {
    match: /expense|reimburse/i,
    answer:
      "Submit expenses within 30 days with itemised receipts. Anything over 500 requires manager approval first.",
    location: "p.5, §6",
  },
  {
    match: /onboard|first week|checklist/i,
    answer:
      "Your first week covers laptop setup, a security briefing, and a 1:1 with your manager on day three.",
    location: "p.1, checklist",
  },
  {
    match: /price|cost|plan/i,
    answer:
      "Plans are billed monthly or annually. Annual billing saves two months compared with monthly.",
    location: "pricing section",
  },
];

function simulatedReply(
  question: string,
  sources: KnowledgeSource[],
  fallback: string,
  agentName: string,
): AgentReply {
  const ready = sources.filter((s) => s.status === "ready");
  const hit = CANNED.find((c) => c.match.test(question));
  const latencyMs = Math.round(320 + Math.random() * 260);
  if (!ready.length || !hit) {
    const text =
      fallback === "handoff"
        ? "I couldn't find that in my sources, so I've flagged it for a teammate who'll follow up shortly."
        : fallback === "general"
          ? `That isn't covered in ${agentName}'s sources yet. Here's general guidance — please verify before relying on it.`
          : "I'm not sure — I couldn't find that in the sources I've been given.";
    return { text, citations: [], confidence: "low", latencyMs, simulated: true };
  }
  const src = ready[Math.abs(hashCode(question)) % ready.length];
  return {
    text: hit.answer,
    citations: [
      {
        sourceId: src.id,
        sourceName: src.name,
        location: src.type === "url" ? "page excerpt" : hit.location,
      },
    ],
    confidence: "high",
    latencyMs,
    simulated: true,
  };
}

function hashCode(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

/* -------------------------------- Analytics ------------------------------- */

function series(rand: () => number, n: number, base: number, swing: number, trend = 0) {
  return Array.from({ length: n }, (_, i) =>
    Math.max(
      0,
      Math.round(base + (rand() - 0.5) * swing + trend * i + Math.sin(i / 2.3) * swing * 0.25),
    ),
  );
}

function analytics(range: AnalyticsRange): AnalyticsOverview {
  const n = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const rand = seeded(n * 7919);
  const day = (i: number) => new Date(Date.now() - (n - 1 - i) * 86_400_000).toISOString();
  const credits = series(rand, n, 42, 30, 0.35);
  const conv = series(rand, n, 380, 220, 3.5);
  const vids = Array.from({ length: n }, () => ({
    video: Math.round(2 + rand() * 6),
    twin: Math.round(rand() * 2.4),
    agent: Math.round(rand() * 1.6),
  }));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const vidTotals = vids.map((v) => v.video + v.twin + v.agent);
  const minutes = vidTotals.map((v) => Math.round(v * (0.8 + rand() * 0.9) * 10) / 10);
  return {
    range,
    kpis: {
      creditsUsed: { value: sum(credits), delta: 0.12, series: credits },
      videosGenerated: { value: sum(vidTotals), delta: 0.18, series: vidTotals },
      agentConversations: { value: sum(conv), delta: 0.27, series: conv },
      minutesRendered: { value: Math.round(sum(minutes) * 10) / 10, delta: -0.04, series: minutes },
    },
    credits: credits.map((value, i) => ({ date: day(i), value })),
    videosByKind: vids.map((v, i) => ({ date: day(i), ...v })),
    conversations: conv.map((value, i) => ({ date: day(i), value })),
    languages: [
      { language: "English", share: 0.46 },
      { language: "Spanish", share: 0.17 },
      { language: "French", share: 0.12 },
      { language: "Japanese", share: 0.09 },
      { language: "Arabic", share: 0.08 },
      { language: "Other (23)", share: 0.08 },
    ],
    topAgents: getDb()
      .agents.filter((a) => a.conversations > 0)
      .sort((a, b) => b.conversations - a.conversations)
      .map((a) => ({
        id: a.id,
        name: a.name,
        conversations: Math.round(a.conversations * (n / 30)),
        satisfaction: a.satisfaction,
        avatarId: a.avatarId,
      })),
  };
}

/* ----------------------------------- API ---------------------------------- */

export const mockServices: Services = {
  mode: "mock",

  auth: {
    async signIn({ email, password }) {
      await latency(600, 1000);
      if (password === "wrongpass" || failing()) {
        throw new ServiceError(
          "That email and password don't match. Check them and try again.",
          "invalid_credentials",
        );
      }
      return makeSession(email);
    },
    async signInWithProvider() {
      await latency(900, 1400);
      return makeSession(DEMO_USER.email, DEMO_USER.name);
    },
    async signUp({ email, name }) {
      await latency(700, 1100);
      if (email.toLowerCase().startsWith("taken@")) {
        throw new ServiceError("An account with this email already exists.", "email_taken");
      }
      getDb().user.name = name;
      persistDb();
      return { email };
    },
    async verifyEmail({ email, code }) {
      await latency(600, 900);
      if (code === "000000")
        throw new ServiceError("That code is incorrect or has expired.", "invalid_code");
      return makeSession(email);
    },
    async resendVerification() {
      await latency(400, 700);
    },
    async requestPasswordReset() {
      await latency(600, 900);
    },
    async resetPassword() {
      await latency(600, 900);
    },
    async signOut() {
      await latency(150, 300);
    },
  },

  account: {
    async getUsage() {
      await latency(200, 400);
      return { ...getDb().usage };
    },
    async updateProfile(patch) {
      await latency();
      const d = getDb();
      d.user = { ...d.user, ...patch };
      persistDb();
      return { ...d.user };
    },
    async changePassword({ current }) {
      await latency(500, 800);
      if (current === "wrongpass")
        throw new ServiceError("Your current password is incorrect.", "invalid_credentials");
    },
    async changePlan(plan) {
      await latency(700, 1100);
      if (failing())
        throw new ServiceError(
          "The billing service didn't respond. No changes were made.",
          "network",
        );
      const d = getDb();
      d.user = { ...d.user, plan };
      d.usage = {
        ...d.usage,
        creditsTotal: PLANS[plan].credits,
        minutesTotal: PLANS[plan].minutes,
      };
      pushActivity({
        verb: "updated",
        subject: `Plan changed to ${PLANS[plan].name}`,
        href: "/settings/billing",
      });
      persistDb();
      return { user: { ...d.user }, usage: { ...d.usage } };
    },
    async purchaseCredits(credits) {
      await latency(800, 1200);
      if (failing())
        throw new ServiceError("The payment step didn't complete. You weren't charged.", "network");
      const d = getDb();
      d.usage = { ...d.usage, creditsTotal: d.usage.creditsTotal + credits };
      persistDb();
      return { ...d.usage };
    },
    async invoices() {
      await latency(200, 400);
      return [...getDb().invoices];
    },
  },

  projects: {
    async list(query = {}) {
      await latency(260, 520);
      let list = [...getDb().projects];
      if (query.status && query.status !== "all")
        list = list.filter((p) => p.status === query.status);
      if (query.kind && query.kind !== "all") list = list.filter((p) => p.kind === query.kind);
      if (query.search) {
        const q = query.search.toLowerCase();
        list = list.filter((p) => p.title.toLowerCase().includes(q));
      }
      return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(id) {
      await latency(200, 400);
      const p = getDb().projects.find((x) => x.id === id);
      if (!p) throw new ServiceError("Project not found", "not_found");
      return { ...p };
    },
    async create(input) {
      await latency();
      const p: Project = {
        status: "draft",
        language: "English",
        createdAt: nowIso(),
        updatedAt: nowIso(),
        ...input,
        id: newId("pr"),
      };
      getDb().projects.unshift(p);
      persistDb();
      pushActivity({ verb: "created", subject: p.title, href: `/studio/${p.id}` });
      return p;
    },
    async update(id, patch) {
      await latency(200, 400);
      setProject(id, patch);
      if (patch.status === "published") {
        const p = getDb().projects.find((x) => x.id === id);
        if (p) pushActivity({ verb: "published", subject: p.title, href: `/videos/${id}` });
      }
      return { ...getDb().projects.find((p) => p.id === id)! };
    },
    async duplicate(id) {
      await latency();
      const d = getDb();
      const src = d.projects.find((p) => p.id === id);
      if (!src) throw new ServiceError("Project not found", "not_found");
      const copy: Project = {
        ...src,
        id: newId("pr"),
        title: `${src.title} (copy)`,
        status: "draft",
        views: undefined,
        shares: undefined,
        progress: undefined,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      d.projects.unshift(copy);
      persistDb();
      return copy;
    },
    async remove(id) {
      await latency();
      const d = getDb();
      d.projects = d.projects.filter((p) => p.id !== id);
      persistDb();
    },
  },

  avatars: {
    async list() {
      await latency(300, 600);
      return [...getDb().avatars];
    },
    async get(id) {
      await latency(150, 300);
      const a = getDb().avatars.find((x) => x.id === id);
      if (!a) throw new ServiceError("Avatar not found", "not_found");
      return a;
    },
    async upload({ name, kind }) {
      await latency(900, 1400);
      const palette = ["#E7BC9C", "#CC9470", "#8E5A3B", "#F2D7C2", "#B98560"];
      const a: Avatar = {
        id: newId("av"),
        name,
        kind,
        style: "photoreal",
        quality: "express",
        gender: "neutral",
        tags: [kind === "twin" ? "My twin" : "Custom", "Consent verified"],
        status: "processing",
        progress: 0.05,
        usedInProjects: 0,
        createdAt: nowIso(),
        portrait: {
          skin: palette[Math.floor(Math.random() * palette.length)],
          hair: "#33251E",
          hairStyle: "short",
          outfit: "#2B3542",
          backdrop: ["#E4E8F1", "#BCC6DD"],
        },
      };
      const d = getDb();
      d.avatars.unshift(a);
      persistDb();
      // Simulated processing so the card animates to "ready".
      const t = setInterval(() => {
        const cur = getDb().avatars.find((x) => x.id === a.id);
        if (!cur) return clearInterval(t);
        cur.progress = Math.min(1, (cur.progress ?? 0) + 0.08);
        if (cur.progress >= 1) {
          cur.status = "ready";
          cur.progress = undefined;
          clearInterval(t);
          pushNotification({
            kind: "success",
            title: "Avatar ready",
            body: `“${cur.name}” is ready to use.`,
            href: "/avatars",
          });
        }
        persistDb();
      }, 700 * latencyFactor());
      return a;
    },
    async rename(id, name) {
      await latency();
      const a = getDb().avatars.find((x) => x.id === id);
      if (!a) throw new ServiceError("Avatar not found", "not_found");
      a.name = name;
      persistDb();
      return a;
    },
    async remove(id) {
      await latency();
      const d = getDb();
      d.avatars = d.avatars.filter((a) => a.id !== id);
      persistDb();
    },
  },

  voices: {
    async list() {
      await latency(250, 500);
      return [...getDb().voices];
    },
    async languages() {
      return LANGUAGES;
    },
    async clone({ name }) {
      await latency(1400, 2200);
      const v: Voice = {
        id: newId("vc"),
        name,
        gender: "neutral",
        accent: "Cloned voice",
        region: "Europe",
        language: "English",
        locale: "en",
        traits: ["personal", "cloned"],
        tier: "cloned",
        sampleSeconds: 10,
      };
      getDb().voices.unshift(v);
      persistDb();
      return v;
    },
  },

  knowledge: {
    async addFile(file) {
      await latency(250, 450);
      return {
        id: newId("ks"),
        type: "file",
        name: file.name,
        sizeBytes: file.size,
        pages: Math.max(1, Math.round(file.size / 60_000)),
        status: "queued",
        progress: 0,
        addedAt: nowIso(),
      };
    },
    async addUrl(url) {
      await latency(250, 450);
      return {
        id: newId("ks"),
        type: "url",
        name: url,
        status: "queued",
        progress: 0,
        addedAt: nowIso(),
      };
    },
    watch(source, onUpdate) {
      let s = { ...source, status: "indexing" as const, progress: 0 };
      const willFail = failing() || /corrupt/i.test(source.name);
      onUpdate(s);
      const t = setInterval(() => {
        const progress = Math.min(1, (s.progress ?? 0) + 0.06 + Math.random() * 0.08);
        if (willFail && progress > 0.6) {
          clearInterval(t);
          onUpdate({ ...s, status: "failed", progress });
          return;
        }
        if (progress >= 1) {
          clearInterval(t);
          onUpdate({ ...s, status: "ready", progress: 1 });
          return;
        }
        s = { ...s, progress };
        onUpdate(s);
      }, 260 * latencyFactor());
      return () => clearInterval(t);
    },
  },

  agents: {
    async list() {
      await latency(300, 550);
      return [...getDb().agents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(id) {
      await latency(200, 400);
      const a = getDb().agents.find((x) => x.id === id);
      if (!a) throw new ServiceError("Agent not found", "not_found");
      return structuredClone(a);
    },
    async create(draft) {
      await latency();
      const d = getDb();
      const agent: Agent = {
        id: newId("ag"),
        name: draft.name || "Untitled agent",
        avatarId: draft.avatarId ?? "av_nova",
        voiceId: draft.voiceId ?? "vc_claire",
        status: "live",
        personality: {
          role: draft.personality?.role ?? "Helpful assistant",
          instructions: draft.personality?.instructions ?? "",
          tone: draft.personality?.tone ?? "friendly",
          responseStyle: draft.personality?.responseStyle ?? "balanced",
          boundaries: draft.personality?.boundaries ?? "",
          greeting: draft.personality?.greeting ?? `Hi, I'm ${draft.name}. How can I help?`,
        },
        knowledge: draft.knowledge ?? [],
        retrieval: draft.retrieval ?? DEFAULT_RETRIEVAL,
        advanced: {
          llmProvider: "beai",
          memory: true,
          generativeUi: { images: true, forms: false, quizzes: false, video: false },
          languages: [draft.language],
        },
        deployment: {
          allowedDomains: [],
          widgetPosition: "bottom-right",
          widgetTheme: "auto",
          accentColor: "#3459E6",
        },
        conversations: 0,
        satisfaction: 0,
        avgLatencyMs: 0,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      d.agents.unshift(agent);
      persistDb();
      pushActivity({ verb: "deployed", subject: agent.name, href: `/agents/${agent.id}` });
      return agent;
    },
    async update(id, patch) {
      await latency(350, 650);
      const d = getDb();
      const i = d.agents.findIndex((a) => a.id === id);
      if (i < 0) throw new ServiceError("Agent not found", "not_found");
      d.agents[i] = { ...d.agents[i], ...patch, updatedAt: nowIso() };
      persistDb();
      return structuredClone(d.agents[i]);
    },
    async setStatus(id, status) {
      return mockServices.agents.update(id, { status });
    },
    async remove(id) {
      await latency();
      const d = getDb();
      d.agents = d.agents.filter((a) => a.id !== id);
      persistDb();
    },
    async ask({ question, sources, retrieval, agentName }) {
      await latency(700, 1300);
      return simulatedReply(question, sources, retrieval.fallback, agentName);
    },
  },

  generation: {
    async start({ draft, title, kind, projectId }) {
      await latency(300, 500);
      let pid = projectId;
      const d = getDb();
      if (!pid) {
        const p: Project = {
          id: newId("pr"),
          title,
          kind,
          status: "processing",
          avatarId: draft.avatarId ?? "av_nova",
          voiceId: draft.voiceId,
          language: draft.language,
          script: draft.script,
          durationSec:
            draft.deliveryMode === "video"
              ? Math.max(8, Math.round(draft.script.split(/\s+/).length / 2.5))
              : undefined,
          scenes: 1,
          resolution: "1080p",
          progress: 0,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        };
        d.projects.unshift(p);
        pid = p.id;
      } else {
        setProject(pid, { status: "processing", progress: 0, failureReason: undefined });
      }
      persistDb();
      const stages = draft.deliveryMode === "live" ? LIVE_STAGES : VIDEO_STAGES;
      const job: GenerationJob = {
        id: newId("job"),
        projectId: pid,
        title,
        kind,
        mode: draft.deliveryMode,
        status: "queued",
        stageIndex: 0,
        stages,
        progress: 0,
        etaSec: (draft.deliveryMode === "live" ? 15 : 24) * latencyFactor() + 3,
        queuePosition: 2,
        startedAt: nowIso(),
      };
      emit(job);
      runJob(job.id);
      return job;
    },
    subscribe(jobId, onUpdate) {
      if (!jobListeners.has(jobId)) jobListeners.set(jobId, new Set());
      jobListeners.get(jobId)!.add(onUpdate);
      const j = jobs.get(jobId);
      if (j) onUpdate(j);
      return () => {
        jobListeners.get(jobId)?.delete(onUpdate);
      };
    },
    subscribeAll(onChange) {
      allListeners.add(onChange);
      onChange([...jobs.values()]);
      return () => {
        allListeners.delete(onChange);
      };
    },
    get(jobId) {
      return jobs.get(jobId);
    },
    async cancel(jobId) {
      await latency(200, 400);
      const j = jobs.get(jobId);
      if (!j) return;
      clearInterval(timers.get(jobId));
      emit({ ...j, status: "cancelled" });
      setProject(j.projectId, { status: "draft", progress: undefined });
    },
    async retry(jobId) {
      await latency(200, 400);
      const j = jobs.get(jobId);
      if (!j) throw new ServiceError("Job not found", "not_found");
      const next: GenerationJob = {
        ...j,
        status: "queued",
        progress: 0,
        stageIndex: 0,
        queuePosition: 1,
        error: undefined,
        startedAt: nowIso(),
      };
      emit(next);
      setProject(j.projectId, { status: "processing", progress: 0, failureReason: undefined });
      runJob(jobId);
      return next;
    },
    dismiss(jobId) {
      jobs.delete(jobId);
      jobListeners.delete(jobId);
      const list = [...jobs.values()];
      allListeners.forEach((fn) => fn(list));
    },
  },

  studio: {
    async getDoc(projectId) {
      await latency(250, 450);
      const d = getDb();
      if (d.studioDocs[projectId]) return structuredClone(d.studioDocs[projectId]);
      const p = d.projects.find((x) => x.id === projectId);
      const script =
        p?.script ?? "Welcome! In this video we'll walk through what's new this quarter.";
      const sentences = script.match(/[^.!?]+[.!?]*/g) ?? [script];
      const sceneCount = Math.max(1, Math.min(p?.scenes ?? 2, 4));
      const per = Math.ceil(sentences.length / sceneCount);
      const scenes: Scene[] = Array.from({ length: sceneCount }, (_, i) => ({
        id: newId("sc"),
        script:
          sentences
            .slice(i * per, (i + 1) * per)
            .join(" ")
            .trim() || "Add your script for this scene.",
        durationSec: 8 + i * 2,
        background:
          i % 2
            ? { type: "solid", value: "#E9E4DA" }
            : { type: "gradient", value: "linear-gradient(135deg,#1C2233,#2E3A55)" },
        placement: i % 2 ? "left" : "center",
        avatarX: 0.5,
        avatarY: 0.55,
        avatarScale: 1,
        overlays:
          i === 0
            ? [
                {
                  id: newId("tx"),
                  text: p?.title ?? "Untitled video",
                  style: "lower-third",
                  x: 0.06,
                  y: 0.66,
                },
              ]
            : [],
        transition: "fade",
      }));
      const doc: VideoProjectDoc = {
        id: projectId,
        title: p?.title ?? "Untitled video",
        avatarId: p?.avatarId ?? "av_nova",
        voiceId: p?.voiceId ?? "vc_claire",
        aspect: "16:9",
        subtitles: true,
        scenes,
        updatedAt: nowIso(),
      };
      d.studioDocs[projectId] = doc;
      persistDb();
      return structuredClone(doc);
    },
    async saveDoc(doc) {
      await latency(250, 500);
      const d = getDb();
      d.studioDocs[doc.id] = { ...doc, updatedAt: nowIso() };
      setProject(doc.id, {
        title: doc.title,
        avatarId: doc.avatarId,
        voiceId: doc.voiceId,
        scenes: doc.scenes.length,
      });
      persistDb();
      return structuredClone(d.studioDocs[doc.id]);
    },
  },

  activity: {
    async notifications() {
      await latency(200, 400);
      return [...getDb().notifications];
    },
    async markAllRead() {
      await latency(150, 300);
      getDb().notifications.forEach((n) => (n.read = true));
      persistDb();
    },
    async markRead(id) {
      const n = getDb().notifications.find((x) => x.id === id);
      if (n) n.read = true;
      persistDb();
    },
    async recent() {
      await latency(250, 450);
      return [...getDb().activity];
    },
  },

  analytics: {
    async overview(range) {
      await latency(400, 800);
      if (failing()) throw new ServiceError("Analytics are temporarily unavailable.", "network");
      return analytics(range);
    },
  },

  developer: {
    async listKeys() {
      await latency(200, 400);
      return [...getDb().apiKeys];
    },
    async createKey({ name, scopes }) {
      await latency(500, 800);
      // Demo secrets are visibly marked and never authenticate against anything.
      const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
      const body = Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (b) => alphabet[b % alphabet.length],
      ).join("");
      const prefix = "beai_demo_";
      const key = {
        id: `key_${body.slice(0, 6)}`,
        name,
        prefix,
        last4: body.slice(-4),
        scopes,
        createdAt: new Date().toISOString(),
      };
      const d = getDb();
      d.apiKeys = [key, ...d.apiKeys];
      persistDb();
      return { key, secret: prefix + body };
    },
    async revokeKey(id) {
      await latency(300, 500);
      const d = getDb();
      d.apiKeys = d.apiKeys.filter((k) => k.id !== id);
      persistDb();
    },
  },
};
