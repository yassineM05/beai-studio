/**
 * Service contracts — the only surface the UI talks to.
 *
 * Two implementations exist:
 *  - `mock/`  in-browser demo adapters (simulated latency, progress, replies)
 *  - `http/`  thin clients for the real BEAI API gateway
 *
 * Swap between them with NEXT_PUBLIC_API_MODE. Pages never import an
 * implementation directly, so the backend can land without UI rewrites.
 */
import type {
  ActivityItem,
  Agent,
  AgentReply,
  AnalyticsOverview,
  AnalyticsRange,
  ApiKey,
  ApiScope,
  AppNotification,
  Avatar,
  CreditUsage,
  GenerationJob,
  ID,
  Invoice,
  KnowledgeSource,
  Language,
  PersonaDraft,
  PlanTier,
  Project,
  ProjectStatus,
  RetrievalSettings,
  Session,
  User,
  VideoProjectDoc,
  Voice,
} from "@/types/domain";

export interface AuthService {
  signIn(input: { email: string; password: string; remember?: boolean }): Promise<Session>;
  signInWithProvider(provider: "google" | "linkedin" | "apple"): Promise<Session>;
  signUp(input: { name: string; email: string; password: string }): Promise<{ email: string }>;
  verifyEmail(input: { email: string; code: string }): Promise<Session>;
  resendVerification(email: string): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(input: { token: string; password: string }): Promise<void>;
  signOut(): Promise<void>;
}

export interface AccountService {
  getUsage(): Promise<CreditUsage>;
  updateProfile(patch: Partial<User>): Promise<User>;
  changePassword(input: { current: string; next: string }): Promise<void>;
  changePlan(plan: PlanTier): Promise<{ user: User; usage: CreditUsage }>;
  purchaseCredits(credits: number): Promise<CreditUsage>;
  invoices(): Promise<Invoice[]>;
}

export interface DeveloperService {
  listKeys(): Promise<ApiKey[]>;
  /** Returns the full secret exactly once; only the prefix and last 4 are stored. */
  createKey(input: { name: string; scopes: ApiScope[] }): Promise<{ key: ApiKey; secret: string }>;
  revokeKey(id: ID): Promise<void>;
}

export interface ProjectListQuery {
  status?: ProjectStatus | "all";
  kind?: Project["kind"] | "all";
  search?: string;
}

export interface ProjectService {
  list(query?: ProjectListQuery): Promise<Project[]>;
  get(id: ID): Promise<Project>;
  create(input: Partial<Project> & Pick<Project, "title" | "kind" | "avatarId">): Promise<Project>;
  update(id: ID, patch: Partial<Project>): Promise<Project>;
  duplicate(id: ID): Promise<Project>;
  remove(id: ID): Promise<void>;
}

export interface AvatarService {
  list(): Promise<Avatar[]>;
  get(id: ID): Promise<Avatar>;
  upload(input: { name: string; file: File; kind: Avatar["kind"] }): Promise<Avatar>;
  rename(id: ID, name: string): Promise<Avatar>;
  remove(id: ID): Promise<void>;
}

export interface VoiceService {
  list(): Promise<Voice[]>;
  languages(): Promise<Language[]>;
  clone(input: { name: string; sample: Blob; consent: true }): Promise<Voice>;
}

export interface KnowledgeService {
  addFile(file: File): Promise<KnowledgeSource>;
  addUrl(url: string): Promise<KnowledgeSource>;
  /** Streams indexing progress for a source until it is ready or failed. */
  watch(source: KnowledgeSource, onUpdate: (s: KnowledgeSource) => void): () => void;
}

export interface AgentService {
  list(): Promise<Agent[]>;
  get(id: ID): Promise<Agent>;
  create(draft: PersonaDraft): Promise<Agent>;
  update(id: ID, patch: Partial<Agent>): Promise<Agent>;
  setStatus(id: ID, status: Agent["status"]): Promise<Agent>;
  remove(id: ID): Promise<void>;
  /** Test question against an agent configuration. Mock replies set `simulated: true`. */
  ask(input: {
    question: string;
    sources: KnowledgeSource[];
    retrieval: RetrievalSettings;
    agentName: string;
  }): Promise<AgentReply>;
}

export interface GenerationService {
  start(input: {
    draft: PersonaDraft;
    title: string;
    kind: Project["kind"];
    projectId?: ID;
  }): Promise<GenerationJob>;
  subscribe(jobId: ID, onUpdate: (job: GenerationJob) => void): () => void;
  /** Fires whenever any job changes — powers the global jobs tray. */
  subscribeAll(onChange: (jobs: GenerationJob[]) => void): () => void;
  get(jobId: ID): GenerationJob | undefined;
  cancel(jobId: ID): Promise<void>;
  retry(jobId: ID): Promise<GenerationJob>;
  dismiss(jobId: ID): void;
}

export interface StudioService {
  getDoc(projectId: ID): Promise<VideoProjectDoc>;
  saveDoc(doc: VideoProjectDoc): Promise<VideoProjectDoc>;
}

export interface ActivityService {
  notifications(): Promise<AppNotification[]>;
  markAllRead(): Promise<void>;
  markRead(id: ID): Promise<void>;
  recent(): Promise<ActivityItem[]>;
}

export interface AnalyticsService {
  overview(range: AnalyticsRange): Promise<AnalyticsOverview>;
}

export interface Services {
  mode: "mock" | "http";
  auth: AuthService;
  account: AccountService;
  projects: ProjectService;
  avatars: AvatarService;
  voices: VoiceService;
  knowledge: KnowledgeService;
  agents: AgentService;
  generation: GenerationService;
  studio: StudioService;
  activity: ActivityService;
  analytics: AnalyticsService;
  developer: DeveloperService;
}

export class ServiceError extends Error {
  constructor(
    message: string,
    public code:
      | "invalid_credentials"
      | "email_taken"
      | "invalid_code"
      | "not_found"
      | "rate_limited"
      | "network"
      | "insufficient_credits"
      | "unknown" = "unknown",
  ) {
    super(message);
    this.name = "ServiceError";
  }
}
