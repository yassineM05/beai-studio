import { ADAPTERS, PORTS, type AdapterDefinition } from "./catalog.ts";
import { checkInfo, withContract, type AiPorts, type Ctx } from "./guarded.ts";
import type { PortMap } from "./ports/index.ts";
import { AiError, PORT_NAMES, type PortName, type ProviderInfo } from "./types.ts";

// Picks the adapter of each port from the environment and hands out checked
// instances. Changing VOICE_PROVIDER=mock to another name listed in the catalog
// is the only change needed to switch implementations.
//
//   import { ai } from "@/server/ai/registry";
//   const speech = await ai().voice.synthesize({ … });

export const DEFAULT_PROVIDER = "mock";

type Env = Record<string, string | undefined>;

/** Adapters added at runtime (tests, plugins), on top of the catalog. */
const registered: AdapterDefinition[] = [];
const instances = new Map<string, { port: unknown; info: ProviderInfo }>();

function definitionsOf(port: PortName): AdapterDefinition[] {
  const extra = registered.filter((d) => d.port === port);
  const names = new Set(extra.map((d) => d.name));
  return [...extra, ...(ADAPTERS[port] as AdapterDefinition[]).filter((d) => !names.has(d.name))];
}

/** Adapter names available for a port, catalog and registered ones. */
export function adapterNames(port: PortName): string[] {
  return definitionsOf(port).map((d) => d.name);
}

/** Value of the port's *_PROVIDER variable, "mock" when unset. */
export function providerName(port: PortName, env: Env = process.env): string {
  return env[PORTS[port].env]?.trim() || DEFAULT_PROVIDER;
}

function definition(port: PortName, name: string): AdapterDefinition {
  const found = definitionsOf(port).find((d) => d.name === name);
  if (!found) {
    throw new AiError(
      "not_configured",
      `${PORTS[port].env}="${name}" : adaptateur inconnu. Valeurs possibles : ${adapterNames(port).join(", ")}.`,
      { port, provider: name },
    );
  }
  return found;
}

/** Parses the adapter's settings and builds it, without the contract checks. */
function build<P extends PortName>(
  port: P,
  name: string,
  env: Env,
): { def: AdapterDefinition; adapter: PortMap[P] } {
  const def = definition(port, name);

  // Only the variable names and messages are reported, never their values (secrets).
  const config = def.config.safeParse(env);
  if (!config.success) {
    const problems = config.error.issues.map(
      (i) => `${i.path.join(".") || "configuration"} : ${i.message}`,
    );
    throw new AiError(
      "not_configured",
      `Configuration de « ${name} » (${PORTS[port].label}) invalide — ${problems.join(" ; ")}`,
      {
        port,
        provider: name,
      },
    );
  }

  try {
    return { def, adapter: def.create(config.data) as PortMap[P] };
  } catch (error) {
    if (error instanceof AiError) throw error;
    throw new AiError(
      "not_configured",
      `Impossible d'initialiser « ${name} » (${PORTS[port].label}).`,
      {
        port,
        provider: name,
        cause: error,
      },
    );
  }
}

/**
 * The adapter as written, without the registry's checks and time limits. For
 * contract tests (an adapter must honor `signal` by itself) and diagnostics
 * only: application code goes through ai() or adapterFor().
 */
export function rawAdapter<P extends PortName>(
  port: P,
  name: string,
  env: Env = process.env,
): PortMap[P] {
  return build(port, name, env).adapter;
}

function create<P extends PortName>(
  port: P,
  name: string,
  env: Env,
): { port: AiPorts[P]; info: ProviderInfo } {
  const { def, adapter } = build(port, name, env);
  const ctx: Ctx = { port, provider: name, timeoutMs: def.timeoutMs ?? PORTS[port].timeoutMs };
  const info = checkInfo(ctx, adapter.info(), { simulated: def.simulated });
  const guarded = withContract(port, adapter, ctx, { lipSync: () => ai().lipSync });
  return { port: guarded, info };
}

function cached<P extends PortName>(port: P, name: string, env: Env = process.env) {
  const key = `${port}:${name}`;
  let entry = instances.get(key);
  if (!entry) {
    entry = create(port, name, env);
    instances.set(key, entry);
  }
  return entry as { port: AiPorts[P]; info: ProviderInfo };
}

/**
 * A specific adapter, whatever the configuration says. Used when the adapter is
 * dictated by stored data: a voice cloned with provider X must be deleted by X,
 * even if VOICE_CLONER_PROVIDER has changed since.
 */
export function adapterFor<P extends PortName>(port: P, name: string): AiPorts[P] {
  return cached(port, name).port;
}

const ports = Object.fromEntries(
  PORT_NAMES.map((port) => [
    port,
    { enumerable: true, get: () => cached(port, providerName(port)).port },
  ]),
);
const facade = Object.defineProperties({}, ports) as AiPorts;

/** The configured adapters, created on first use and checked against their contract. */
export function ai(): AiPorts {
  return facade;
}

/** The ProviderInfo of the configured adapter of a port, recorded on GenerationJob. */
export function providerInfo(port: PortName): ProviderInfo {
  return cached(port, providerName(port)).info;
}

export type PortStatus = {
  port: PortName;
  label: string;
  description: string;
  env: string;
  provider: string;
  available: string[];
  info: ProviderInfo | null;
  error: string | null;
};

/** One line per port, for the administration page and diagnostics. */
export function aiStatus(env: Env = process.env): PortStatus[] {
  return PORT_NAMES.map((port) => {
    const provider = providerName(port, env);
    const base = { port, ...PORTS[port], provider, available: adapterNames(port) };
    try {
      return { ...base, info: cached(port, provider, env).info, error: null };
    } catch (error) {
      return { ...base, info: null, error: error instanceof Error ? error.message : String(error) };
    }
  });
}

/**
 * Called once at server start (src/instrumentation.ts): a wrong *_PROVIDER or
 * a missing setting keeps the server from serving pages, with a clear message,
 * instead of failing on a student's first question. In production, demonstration adapters are
 * refused unless AI_ALLOW_MOCKS=true.
 */
export function assertAiConfig(env: Env = process.env): PortStatus[] {
  const status = aiStatus(env);
  const errors = status.filter((s) => s.error).map((s) => `- ${s.label} : ${s.error}`);
  if (env.NODE_ENV === "production" && env.AI_ALLOW_MOCKS !== "true") {
    const simulated = status.filter((s) => s.info?.simulated).map((s) => s.env);
    if (simulated.length) {
      errors.push(
        `- Adaptateurs de démonstration en production (${simulated.join(", ")}) : branchez de vrais modèles, ou mettez AI_ALLOW_MOCKS=true pour une démonstration.`,
      );
    }
  }
  if (errors.length) {
    throw new AiError("not_configured", `Configuration IA invalide :\n${errors.join("\n")}`);
  }
  return status;
}

/** Adds or replaces an adapter (tests, or adapters living outside the catalog). */
export function registerAdapter(def: AdapterDefinition): void {
  const i = registered.findIndex((d) => d.port === def.port && d.name === def.name);
  if (i >= 0) registered.splice(i, 1);
  registered.push(def);
  resetAi();
}

/** Forgets the instances (tests, configuration change). Registered adapters are kept unless `all`. */
export function resetAi(options: { all?: boolean } = {}): void {
  instances.clear();
  if (options.all) registered.length = 0;
}
