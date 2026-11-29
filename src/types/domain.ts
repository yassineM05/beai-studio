/**
 * Domain model shared by the UI and the service layer.
 * These are the contracts the backend team implements against — keep them
 * framework-free and serialisable (ISO date strings, no class instances).
 */

export type ID = string;
export type ISODate = string;

/* ---------------------------------- Users --------------------------------- */

export type PlanTier = "starter" | "pro" | "enterprise";

export interface User {
  id: ID;
  name: string;
  email: string;
  role: string;
  company: string;
  plan: PlanTier;
  timezone: string;
  emailVerified: boolean;
  createdAt: ISODate;
}

export interface Session {
  user: User;
  token: string;
  expiresAt: ISODate;
}

export interface CreditUsage {
  creditsUsed: number;
  creditsTotal: number;
  minutesUsed: number;
  minutesTotal: number;
  renewsAt: ISODate;
}

export interface Invoice {
  id: ID;
  date: ISODate;
  description: string;
  /** Amount in minor units (cents). */
  amount: number;
  currency: "USD";
  status: "paid" | "open";
}

export type ApiScope = "videos:read" | "videos:write" | "agents:read" | "agents:write" | "analytics:read";

export interface ApiKey {
  id: ID;
  name: string;
  /** Visible prefix, e.g. "beai_live_". The full secret is only returned once, at creation. */
  prefix: string;
  last4: string;
  scopes: ApiScope[];
  createdAt: ISODate;
  lastUsedAt?: ISODate;
}

/* --------------------------------- Avatars -------------------------------- */

export type AvatarKind = "stock" | "custom" | "twin";
export type AvatarStyle = "photoreal" | "illustrated";
export type AvatarQuality = "standard" | "express" | "premium" | "studio";
export type Gender = "female" | "male" | "neutral";
export type AssetStatus = "ready" | "processing" | "failed";

/** Visual recipe for the placeholder portrait renderer (replaced by `imageUrl` when real renders exist). */
export interface PortraitSpec {
  skin: string;
  hair: string;
  hairStyle: "short" | "long" | "bun" | "curly" | "buzz" | "bob" | "waves";
  outfit: string;
  backdrop: [string, string];
  accent?: string;
}

export interface Avatar {
  id: ID;
  name: string;
  kind: AvatarKind;
  style: AvatarStyle;
  quality: AvatarQuality;
  gender: Gender;
  tags: string[];
  defaultVoiceId?: ID;
  status: AssetStatus;
  progress?: number;
  usedInProjects: number;
  createdAt: ISODate;
  portrait: PortraitSpec;
  imageUrl?: string;
}

/* ---------------------------------- Voices -------------------------------- */

export type VoiceTier = "library" | "premium" | "cloned";

export interface Voice {
  id: ID;
  name: string;
  gender: Gender;
  accent: string;
  region: VoiceRegion;
  language: string;
  locale: string;
  traits: string[];
  tier: VoiceTier;
  sampleUrl?: string;
  sampleSeconds: number;
}

export type VoiceRegion =
  | "Africa"
  | "Americas"
  | "Asia"
  | "Europe"
  | "Middle East"
  | "Oceania";

export interface VoiceSettings {
  speed: number; // 0.5 – 2
  pitch: number; // -12 – 12 semitones
  stability: number; // 0 – 100
}

export interface Language {
  code: string;
  name: string;
  native: string;
}

/* --------------------------------- Projects ------------------------------- */

export type ProjectStatus = "draft" | "processing" | "completed" | "published" | "failed";
export type ProjectKind = "video" | "agent" | "twin";

export interface Project {
  id: ID;
  title: string;
  kind: ProjectKind;
  status: ProjectStatus;
  avatarId: ID;
  voiceId?: ID;
  language: string;
  durationSec?: number;
  progress?: number;
  scenes?: number;
  views?: number;
  shares?: number;
  resolution?: string;
  script?: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  failureReason?: string;
}

/* ------------------------------ Knowledge base ---------------------------- */

export type KnowledgeSourceType = "file" | "url";
export type KnowledgeStatus = "queued" | "indexing" | "ready" | "failed";

export interface KnowledgeSource {
  id: ID;
  type: KnowledgeSourceType;
  name: string;
  sizeBytes?: number;
  pages?: number;
  status: KnowledgeStatus;
  progress?: number;
  addedAt: ISODate;
}

export interface RetrievalSettings {
  chunkSize: number; // tokens
  topK: number;
  fallback: "not-sure" | "handoff" | "general";
  strictGrounding: boolean;
  showCitations: boolean;
}

/* ---------------------------------- Agents -------------------------------- */

export type AgentStatus = "live" | "paused" | "draft" | "provisioning";
export type Tone = "friendly" | "professional" | "playful" | "empathetic" | "concise";

export interface AgentPersonality {
  role: string;
  instructions: string;
  tone: Tone;
  responseStyle: "brief" | "balanced" | "detailed";
  boundaries: string;
  greeting: string;
}

export interface AgentAdvanced {
  llmProvider: "beai" | "custom";
  customEndpoint?: string;
  customModel?: string;
  memory: boolean;
  generativeUi: { images: boolean; forms: boolean; quizzes: boolean; video: boolean };
  languages: string[];
}

export interface AgentDeployment {
  allowedDomains: string[];
  widgetPosition: "bottom-right" | "bottom-left" | "inline";
  widgetTheme: "light" | "dark" | "auto";
  accentColor: string;
}

export interface Agent {
  id: ID;
  name: string;
  avatarId: ID;
  voiceId: ID;
  status: AgentStatus;
  personality: AgentPersonality;
  knowledge: KnowledgeSource[];
  retrieval: RetrievalSettings;
  advanced: AgentAdvanced;
  deployment: AgentDeployment;
  conversations: number;
  satisfaction: number; // 0–1
  avgLatencyMs: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Citation {
  sourceId: ID;
  sourceName: string;
  location: string;
}

export interface AgentReply {
  text: string;
  citations: Citation[];
  confidence: "high" | "medium" | "low";
  latencyMs: number;
  /** Always true for the mock adapter — the UI uses this to label output. */
  simulated: boolean;
}

/* -------------------------------- Generation ------------------------------ */

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface JobStage {
  id: string;
  label: string;
  weight: number;
}

export interface GenerationJob {
  id: ID;
  projectId: ID;
  title: string;
  kind: ProjectKind;
  mode: DeliveryMode;
  status: JobStatus;
  stageIndex: number;
  stages: JobStage[];
  progress: number; // 0–1
  etaSec: number;
  queuePosition: number;
  startedAt: ISODate;
  error?: string;
}

/* --------------------------------- Personas ------------------------------- */

export type PersonaPath = "agent" | "clone";
export type DeliveryMode = "video" | "live";
export type Expression = "neutral" | "happy" | "serious" | "surprised" | "warm";
export type CaptureSource = "photo" | "video" | "live";

export interface PersonaDraft {
  path: PersonaPath;
  name: string;
  avatarId?: ID;
  voiceId?: ID;
  voiceSettings: VoiceSettings;
  deliveryMode: DeliveryMode;
  script: string;
  language: string;
  expression: Expression;
  personality?: Partial<AgentPersonality>;
  knowledge?: KnowledgeSource[];
  retrieval?: RetrievalSettings;
}

/* -------------------------------- Video studio ---------------------------- */

export type AvatarPlacement = "center" | "left" | "right" | "corner" | "custom";

export interface TextOverlay {
  id: ID;
  text: string;
  style: "title" | "caption" | "lower-third";
  x: number; // 0–1
  y: number; // 0–1
}

export interface Scene {
  id: ID;
  script: string;
  durationSec: number;
  background: { type: "solid" | "gradient" | "image"; value: string };
  placement: AvatarPlacement;
  avatarX: number; // 0–1, used when placement = custom
  avatarY: number;
  avatarScale: number;
  overlays: TextOverlay[];
  transition: "cut" | "fade" | "slide";
}

export interface VideoProjectDoc {
  id: ID;
  title: string;
  avatarId: ID;
  voiceId: ID;
  aspect: "16:9" | "9:16" | "1:1";
  subtitles: boolean;
  scenes: Scene[];
  updatedAt: ISODate;
}

/* ------------------------------ Notifications ----------------------------- */

export type NotificationKind = "success" | "info" | "warning" | "error";

export interface AppNotification {
  id: ID;
  kind: NotificationKind;
  title: string;
  body: string;
  href?: string;
  read: boolean;
  createdAt: ISODate;
}

export interface ActivityItem {
  id: ID;
  verb: "created" | "published" | "generated" | "shared" | "updated" | "failed" | "deployed";
  subject: string;
  href?: string;
  createdAt: ISODate;
}

/* -------------------------------- Analytics ------------------------------- */

export type AnalyticsRange = "7d" | "30d" | "90d";

export interface SeriesPoint {
  date: ISODate;
  value: number;
}

export interface AnalyticsOverview {
  range: AnalyticsRange;
  kpis: {
    creditsUsed: { value: number; delta: number; series: number[] };
    videosGenerated: { value: number; delta: number; series: number[] };
    agentConversations: { value: number; delta: number; series: number[] };
    minutesRendered: { value: number; delta: number; series: number[] };
  };
  credits: SeriesPoint[];
  videosByKind: { date: ISODate; video: number; twin: number; agent: number }[];
  conversations: SeriesPoint[];
  languages: { language: string; share: number }[];
  topAgents: { id: ID; name: string; conversations: number; satisfaction: number; avatarId: ID }[];
}
