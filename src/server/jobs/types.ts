import type { GenerationJob, Prisma, Teacher } from "../../generated/prisma/client.ts";
import type { ConsentScope } from "../../lib/teacher-schema.ts";
import type { Tx } from "../db.ts";

/** Non-AI failure with a message safe to show to admins. */
export class JobError extends Error {
  retryable: boolean;
  constructor(message: string, options: { retryable?: boolean; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "JobError";
    this.retryable = options.retryable ?? false;
  }
}

/** Thrown to the queue so it schedules another attempt. */
export class RetryLater extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "RetryLater";
  }
}

export type JobOutcome = "succeeded" | "failed" | "cancelled" | "skipped";

export type StepContext = {
  job: GenerationJob;
  teacher: Teacher;
  signal: AbortSignal;
  /** Folder for decrypted inputs and outputs, deleted after the step. */
  workDir: string;
  progress(percent: number): Promise<void>;
};

export type StepCommit = {
  output: Prisma.InputJsonValue;
  /** Cleanup after the commit (old blobs, old provider voices). Errors are logged. */
  after?: () => Promise<unknown>;
};

export type StepResult = {
  /** Writes the results, inside the transaction that marks the job SUCCEEDED. */
  commit(tx: Tx): Promise<StepCommit>;
  /** Undoes what lives outside the database when the result is thrown away. */
  discard?(): Promise<unknown>;
};

export type Step = {
  /** Consent scopes a real teacher must have granted for this job. */
  scopes(job: GenerationJob): ConsentScope[];
  run(ctx: StepContext): Promise<StepResult>;
  /** Called when the job ends in failure (e.g. mark the course document FAILED). */
  onFailure?(job: GenerationJob, message: string): Promise<unknown>;
};

export type RunOptions = {
  /** Aborted by the queue (job expired, worker stopping). */
  signal?: AbortSignal;
  /** How often a running job checks it was not cancelled (ms). */
  watchIntervalMs?: number;
};

