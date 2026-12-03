import type {
  ConsentRecord,
  GenerationJob,
  StoredFile,
  Teacher,
} from "../../generated/prisma/client.ts";

// JSON shapes sent to the browser. Storage keys and wrapped keys never leave the server.

export type FileDto = {
  id: string;
  kind: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  biometric: boolean;
  createdAt: string;
};

export function fileDto(file: StoredFile): FileDto {
  return {
    id: file.id,
    kind: file.kind,
    originalName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: Number(file.sizeBytes),
    durationMs: file.durationMs,
    width: file.width,
    height: file.height,
    biometric: file.biometric,
    createdAt: file.createdAt.toISOString(),
  };
}

export type ConsentDto = {
  id: string;
  status: string;
  termsVersion: string;
  scopes: string[];
  signerName: string;
  signedAt: string;
  documentFileId: string | null;
  recordedAt: string;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
};

export function consentDto(consent: ConsentRecord): ConsentDto {
  return {
    id: consent.id,
    status: consent.status,
    termsVersion: consent.termsVersion,
    scopes: consent.scopes,
    signerName: consent.signerName,
    signedAt: consent.signedAt.toISOString(),
    documentFileId: consent.signedDocumentFileId,
    recordedAt: consent.recordedAt.toISOString(),
    withdrawnAt: consent.withdrawnAt?.toISOString() ?? null,
    withdrawalReason: consent.withdrawalReason,
  };
}

export type JobDto = {
  id: string;
  type: string;
  status: string;
  provider: string | null;
  providerVersion: string | null;
  attempts: number;
  maxAttempts: number;
  progress: number;
  error: string | null;
  /** Warnings the adapter returned (blurry photo, defaults used…). */
  warnings: string[];
  runId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

function outputWarnings(output: unknown): string[] {
  const w = (output as { warnings?: unknown } | null)?.warnings;
  return Array.isArray(w) ? w.filter((x): x is string => typeof x === "string") : [];
}

export function jobDto(job: GenerationJob): JobDto {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    provider: job.provider,
    providerVersion: job.providerVersion,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    progress: job.progress,
    error: job.error,
    warnings: outputWarnings(job.output),
    runId: job.runId,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
  };
}

export type TeacherDto = {
  id: string;
  kind: string;
  status: string;
  displayName: string;
  honorific: string | null;
  bio: string | null;
  subjects: string[];
  levels: string[];
  languages: string[];
  schoolId: string | null;
  era: string | null;
  birthYear: number | null;
  deathYear: number | null;
  /** Admin only: biographical sources of a historical figure. */
  sources: string | null;
  createdAt: string;
  updatedAt: string;
  withdrawnAt: string | null;
};

export function teacherDto(teacher: Teacher): TeacherDto {
  return {
    id: teacher.id,
    kind: teacher.kind,
    status: teacher.status,
    displayName: teacher.displayName,
    honorific: teacher.honorific,
    bio: teacher.bio,
    subjects: teacher.subjects,
    levels: teacher.levels,
    languages: teacher.languages,
    schoolId: teacher.schoolId,
    era: teacher.era,
    birthYear: teacher.birthYear,
    deathYear: teacher.deathYear,
    sources: teacher.sources,
    createdAt: teacher.createdAt.toISOString(),
    updatedAt: teacher.updatedAt.toISOString(),
    withdrawnAt: teacher.withdrawnAt?.toISOString() ?? null,
  };
}
