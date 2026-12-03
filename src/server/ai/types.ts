// Types shared by every AI port. A port is an interface the platform calls; an
// adapter implements it for one provider (the mock today, real models later).
// Nothing outside src/server/ai knows which adapter is running.

export const PORT_NAMES = [
  "avatar",
  "voiceCloner",
  "voice",
  "lipSync",
  "stt",
  "manners",
  "tutor",
  "embeddings",
  "guard",
  "watermark",
] as const;
export type PortName = (typeof PORT_NAMES)[number];

/** Returned by every adapter's info(); stored on GenerationJob for traceability. */
export type ProviderInfo = {
  /** Adapter name, i.e. the value of the *_PROVIDER variable that selects it. */
  provider: string;
  /** Version of the adapter or model, recorded with every generated asset. */
  version: string;
  /** Model identifier when relevant (e.g. an embedding model). */
  model?: string;
  /** true for demonstration adapters: the interface shows a "démonstration" badge. */
  simulated: boolean;
  /** Free-form capability flags documented per port (e.g. "streaming", "fr"). */
  capabilities: string[];
};

export type CallOptions = {
  /** Cancels the call (consent withdrawn, job cancelled, timeout). Adapters must honor it. */
  signal?: AbortSignal;
};

/** A decrypted file on local disk, deleted by the caller after the call. */
export type MediaFile = {
  path: string;
  mimeType: string;
  durationMs?: number | null;
};

/** Audio held in memory (synthesized speech, a student's question). */
export type AudioData = {
  data: Uint8Array;
  mimeType: string;
  durationMs: number;
};

export const AI_ERROR_CODES = [
  "invalid_input",
  "contract_violation",
  "unavailable",
  "timeout",
  "aborted",
  "unsupported",
  "not_configured",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

const RETRYABLE: Record<AiErrorCode, boolean> = {
  invalid_input: false,
  contract_violation: false,
  unavailable: true,
  timeout: true,
  aborted: false,
  unsupported: false,
  not_configured: false,
};

/**
 * The only error type that leaves the AI layer. The job pipeline (P3) retries
 * when `retryable` is true; the message is French and safe to show to admins.
 */
export class AiError extends Error {
  code: AiErrorCode;
  port?: PortName;
  provider?: string;
  retryable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    options: { port?: PortName; provider?: string; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AiError";
    this.code = code;
    this.port = options.port;
    this.provider = options.provider;
    this.retryable = options.retryable ?? RETRYABLE[code];
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof AiError && (error.code === "aborted" || error.code === "timeout")) ||
    (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
  );
}

/** Adapters call this before and between expensive steps. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  const reason = signal.reason as { name?: string } | undefined;
  if (reason?.name === "TimeoutError")
    throw new AiError("timeout", "Le service IA a mis trop de temps à répondre.");
  throw new AiError("aborted", "Traitement annulé.");
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      try {
        throwIfAborted(signal);
      } catch (error) {
        reject(error);
      }
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
