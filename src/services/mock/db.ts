/**
 * In-browser store backing the mock adapters. Persisted to localStorage so a
 * demo survives reloads; "Reset demo data" in Settings clears it.
 */
import { AVATARS, VOICES } from "@/mocks/catalog";
import {
  DEMO_USAGE,
  DEMO_USER,
  SEED_ACTIVITY,
  SEED_AGENTS,
  SEED_API_KEYS,
  SEED_INVOICES,
  SEED_NOTIFICATIONS,
  SEED_PROJECTS,
} from "@/mocks/seed";
import type {
  ActivityItem,
  Agent,
  ApiKey,
  AppNotification,
  Avatar,
  CreditUsage,
  Invoice,
  Project,
  User,
  VideoProjectDoc,
  Voice,
} from "@/types/domain";
import { latencyFactor } from "@/stores/demo";
import { sleep } from "@/lib/utils";

const KEY = "beai.mockdb.v1";

export interface MockDb {
  user: User;
  usage: CreditUsage;
  projects: Project[];
  avatars: Avatar[];
  voices: Voice[];
  agents: Agent[];
  notifications: AppNotification[];
  activity: ActivityItem[];
  studioDocs: Record<string, VideoProjectDoc>;
  apiKeys: ApiKey[];
  invoices: Invoice[];
}

const seed = (): MockDb => ({
  user: structuredClone(DEMO_USER),
  usage: structuredClone(DEMO_USAGE),
  projects: structuredClone(SEED_PROJECTS),
  avatars: structuredClone(AVATARS),
  voices: structuredClone(VOICES),
  agents: structuredClone(SEED_AGENTS),
  notifications: structuredClone(SEED_NOTIFICATIONS),
  activity: structuredClone(SEED_ACTIVITY),
  studioDocs: {},
  apiKeys: structuredClone(SEED_API_KEYS),
  invoices: structuredClone(SEED_INVOICES),
});

let db: MockDb | null = null;

export function getDb(): MockDb {
  if (db) return db;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        db = { ...seed(), ...(JSON.parse(raw) as MockDb) };
        // Simulated avatar processing runs on in-page timers; anything mid-flight
        // when the page was closed is treated as finished, as a server would have.
        db.avatars = db.avatars.map((a) =>
          a.status === "processing" ? { ...a, status: "ready", progress: undefined } : a,
        );
        return db;
      }
    } catch {
      /* storage unavailable — fall through to seed */
    }
  }
  db = seed();
  return db;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function persistDb() {
  if (typeof window === "undefined" || !db) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      /* quota or privacy mode — demo still works in memory */
    }
  }, 150);
}

export function resetDb() {
  db = seed();
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Simulated network latency, scaled by the demo latency setting. */
export async function latency(min = 280, max = 640) {
  const ms = (min + Math.random() * (max - min)) * latencyFactor();
  await sleep(ms);
}

export function pushActivity(item: Omit<ActivityItem, "id" | "createdAt">) {
  const d = getDb();
  d.activity.unshift({ ...item, id: `ac_${Date.now()}`, createdAt: new Date().toISOString() });
  d.activity = d.activity.slice(0, 30);
  persistDb();
}

type NotifyListener = (n: AppNotification) => void;
const notifyListeners = new Set<NotifyListener>();

export function onNotification(fn: NotifyListener) {
  notifyListeners.add(fn);
  return () => {
    notifyListeners.delete(fn);
  };
}

export function pushNotification(n: Omit<AppNotification, "id" | "createdAt" | "read">) {
  const d = getDb();
  const full: AppNotification = {
    ...n,
    id: `nt_${Date.now()}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  d.notifications.unshift(full);
  persistDb();
  notifyListeners.forEach((fn) => fn(full));
}
