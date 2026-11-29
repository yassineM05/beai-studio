/**
 * HTTP adapters for the real BEAI API gateway.
 *
 * These are integration stubs: endpoint paths follow the architecture in the
 * spec (REST + WebSocket behind the API gateway). The backend team owns the
 * final routes — update `endpoints` and the payload mapping here only; no UI
 * code needs to change.
 */
import type {
  Agent,
  AgentReply,
  AnalyticsOverview,
  ApiKey,
  AppNotification,
  ActivityItem,
  Avatar,
  CreditUsage,
  GenerationJob,
  Invoice,
  KnowledgeSource,
  Language,
  Project,
  Session,
  User,
  VideoProjectDoc,
  Voice,
} from "@/types/domain";
import { ServiceError, type Services } from "../contracts";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const REALTIME = process.env.NEXT_PUBLIC_REALTIME_URL ?? "";

export const endpoints = {
  auth: {
    signIn: "/auth/sign-in",
    provider: (p: string) => `/auth/oauth/${p}`,
    signUp: "/auth/sign-up",
    verify: "/auth/verify-email",
    resend: "/auth/verify-email/resend",
    forgot: "/auth/password/forgot",
    reset: "/auth/password/reset",
    signOut: "/auth/sign-out",
  },
  account: {
    usage: "/account/usage",
    profile: "/account/profile",
    password: "/account/password",
    plan: "/account/plan",
    credits: "/account/credits",
    invoices: "/account/invoices",
  },
  projects: {
    list: "/projects",
    one: (id: string) => `/projects/${id}`,
    duplicate: (id: string) => `/projects/${id}/duplicate`,
  },
  avatars: { list: "/avatars", one: (id: string) => `/avatars/${id}` },
  voices: { list: "/voices", languages: "/voices/languages", clone: "/voices/clone" },
  knowledge: {
    files: "/knowledge/files",
    urls: "/knowledge/urls",
    one: (id: string) => `/knowledge/${id}`,
  },
  agents: { list: "/agents", one: (id: string) => `/agents/${id}`, ask: "/agents/test" },
  generation: {
    start: "/generations",
    one: (id: string) => `/generations/${id}`,
    cancel: (id: string) => `/generations/${id}/cancel`,
    retry: (id: string) => `/generations/${id}/retry`,
  },
  studio: { doc: (id: string) => `/studio/${id}` },
  activity: {
    notifications: "/notifications",
    readAll: "/notifications/read-all",
    read: (id: string) => `/notifications/${id}/read`,
    recent: "/activity",
  },
  analytics: { overview: (range: string) => `/analytics/overview?range=${range}` },
  developer: { keys: "/developer/keys", key: (id: string) => `/developer/keys/${id}` },
} as const;

let authToken: string | null = null;
export const setAuthToken = (t: string | null) => {
  authToken = t;
};

async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
  } catch {
    throw new ServiceError("Can't reach BEAI services. Check your connection.", "network");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      message?: string;
      code?: ServiceError["code"];
    };
    throw new ServiceError(
      body.message ?? `Request failed (${res.status})`,
      body.code ?? "unknown",
    );
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

const form = (fields: Record<string, string | Blob>) => {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
  return fd;
};

/** Generation progress arrives over the gateway's WebSocket. */
function subscribeSocket<T>(path: string, onMessage: (data: T) => void) {
  if (!REALTIME) return () => {};
  const ws = new WebSocket(`${REALTIME}${path}${authToken ? `?token=${authToken}` : ""}`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data) as T);
  return () => ws.close();
}

const jobCache = new Map<string, GenerationJob>();

export const httpServices: Services = {
  mode: "http",
  auth: {
    signIn: (input) => request<Session>(endpoints.auth.signIn, { method: "POST", json: input }),
    signInWithProvider: (p) => request<Session>(endpoints.auth.provider(p), { method: "POST" }),
    signUp: (input) =>
      request<{ email: string }>(endpoints.auth.signUp, { method: "POST", json: input }),
    verifyEmail: (input) =>
      request<Session>(endpoints.auth.verify, { method: "POST", json: input }),
    resendVerification: (email) =>
      request<void>(endpoints.auth.resend, { method: "POST", json: { email } }),
    requestPasswordReset: (email) =>
      request<void>(endpoints.auth.forgot, { method: "POST", json: { email } }),
    resetPassword: (input) => request<void>(endpoints.auth.reset, { method: "POST", json: input }),
    signOut: () => request<void>(endpoints.auth.signOut, { method: "POST" }),
  },
  account: {
    getUsage: () => request<CreditUsage>(endpoints.account.usage),
    updateProfile: (patch) =>
      request<User>(endpoints.account.profile, { method: "PATCH", json: patch }),
    changePassword: (input) =>
      request<void>(endpoints.account.password, { method: "POST", json: input }),
    changePlan: (plan) =>
      request<{ user: User; usage: CreditUsage }>(endpoints.account.plan, {
        method: "POST",
        json: { plan },
      }),
    purchaseCredits: (credits) =>
      request<CreditUsage>(endpoints.account.credits, { method: "POST", json: { credits } }),
    invoices: () => request<Invoice[]>(endpoints.account.invoices),
  },
  projects: {
    list: (q = {}) =>
      request<Project[]>(
        `${endpoints.projects.list}?${new URLSearchParams(q as Record<string, string>)}`,
      ),
    get: (id) => request<Project>(endpoints.projects.one(id)),
    create: (input) => request<Project>(endpoints.projects.list, { method: "POST", json: input }),
    update: (id, patch) =>
      request<Project>(endpoints.projects.one(id), { method: "PATCH", json: patch }),
    duplicate: (id) => request<Project>(endpoints.projects.duplicate(id), { method: "POST" }),
    remove: (id) => request<void>(endpoints.projects.one(id), { method: "DELETE" }),
  },
  avatars: {
    list: () => request<Avatar[]>(endpoints.avatars.list),
    get: (id) => request<Avatar>(endpoints.avatars.one(id)),
    upload: ({ name, file, kind }) =>
      request<Avatar>(endpoints.avatars.list, { method: "POST", body: form({ name, kind, file }) }),
    rename: (id, name) =>
      request<Avatar>(endpoints.avatars.one(id), { method: "PATCH", json: { name } }),
    remove: (id) => request<void>(endpoints.avatars.one(id), { method: "DELETE" }),
  },
  voices: {
    list: () => request<Voice[]>(endpoints.voices.list),
    languages: () => request<Language[]>(endpoints.voices.languages),
    clone: ({ name, sample }) =>
      request<Voice>(endpoints.voices.clone, {
        method: "POST",
        body: form({ name, sample, consent: "true" }),
      }),
  },
  knowledge: {
    addFile: (file) =>
      request<KnowledgeSource>(endpoints.knowledge.files, { method: "POST", body: form({ file }) }),
    addUrl: (url) =>
      request<KnowledgeSource>(endpoints.knowledge.urls, { method: "POST", json: { url } }),
    watch: (source, onUpdate) =>
      subscribeSocket<KnowledgeSource>(`/knowledge/${source.id}`, onUpdate),
  },
  agents: {
    list: () => request<Agent[]>(endpoints.agents.list),
    get: (id) => request<Agent>(endpoints.agents.one(id)),
    create: (draft) => request<Agent>(endpoints.agents.list, { method: "POST", json: draft }),
    update: (id, patch) =>
      request<Agent>(endpoints.agents.one(id), { method: "PATCH", json: patch }),
    setStatus: (id, status) =>
      request<Agent>(endpoints.agents.one(id), { method: "PATCH", json: { status } }),
    remove: (id) => request<void>(endpoints.agents.one(id), { method: "DELETE" }),
    ask: (input) => request<AgentReply>(endpoints.agents.ask, { method: "POST", json: input }),
  },
  generation: {
    start: async (input) => {
      const job = await request<GenerationJob>(endpoints.generation.start, {
        method: "POST",
        json: input,
      });
      jobCache.set(job.id, job);
      return job;
    },
    subscribe: (id, onUpdate) =>
      subscribeSocket<GenerationJob>(`/generations/${id}`, (j) => {
        jobCache.set(j.id, j);
        onUpdate(j);
      }),
    subscribeAll: (onChange) => subscribeSocket<GenerationJob[]>(`/generations`, onChange),
    get: (id) => jobCache.get(id),
    cancel: (id) => request<void>(endpoints.generation.cancel(id), { method: "POST" }),
    retry: (id) => request<GenerationJob>(endpoints.generation.retry(id), { method: "POST" }),
    dismiss: (id) => {
      jobCache.delete(id);
    },
  },
  studio: {
    getDoc: (id) => request<VideoProjectDoc>(endpoints.studio.doc(id)),
    saveDoc: (doc) =>
      request<VideoProjectDoc>(endpoints.studio.doc(doc.id), { method: "PUT", json: doc }),
  },
  activity: {
    notifications: () => request<AppNotification[]>(endpoints.activity.notifications),
    markAllRead: () => request<void>(endpoints.activity.readAll, { method: "POST" }),
    markRead: (id) => request<void>(endpoints.activity.read(id), { method: "POST" }),
    recent: () => request<ActivityItem[]>(endpoints.activity.recent),
  },
  analytics: {
    overview: (range) => request<AnalyticsOverview>(endpoints.analytics.overview(range)),
  },
  developer: {
    listKeys: () => request<ApiKey[]>(endpoints.developer.keys),
    createKey: (input) =>
      request<{ key: ApiKey; secret: string }>(endpoints.developer.keys, {
        method: "POST",
        json: input,
      }),
    revokeKey: (id) => request<void>(endpoints.developer.key(id), { method: "DELETE" }),
  },
};
