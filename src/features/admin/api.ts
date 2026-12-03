"use client";

import type { FileDto } from "@/server/teachers/dto";

// Browser-side calls to the admin API. Errors carry the server's French message.

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ErrorBody = { error?: { code?: string; message?: string; details?: unknown } };

function toApiError(status: number, body: ErrorBody | null): ApiError {
  return new ApiError(
    status,
    body?.error?.code ?? "unknown",
    body?.error?.message ?? "Une erreur est survenue. Réessayez.",
    body?.error?.details,
  );
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, "network", "Connexion au serveur impossible. Vérifiez votre réseau.");
  }
  const body = (await response.json().catch(() => null)) as (T & ErrorBody) | null;
  if (!response.ok) throw toApiError(response.status, body);
  return body as T;
}

export type UploadResult = { file: FileDto; warnings: string[] };

/** PUT with upload progress (fetch can't report it). */
export function uploadTeacherFile(
  teacherId: string,
  kind: string,
  file: Blob,
  name: string,
  { onProgress, signal }: { onProgress?: (ratio: number) => void; signal?: AbortSignal } = {},
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `/api/admin/teachers/${teacherId}/files?kind=${encodeURIComponent(kind)}&name=${encodeURIComponent(name)}`;
    xhr.open("PUT", url);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      const body = xhr.response as (UploadResult & ErrorBody) | null;
      if (xhr.status >= 200 && xhr.status < 300 && body) resolve(body);
      else reject(toApiError(xhr.status, body));
    };
    xhr.onerror = () => reject(new ApiError(0, "network", "Le téléversement a été interrompu."));
    xhr.onabort = () => reject(new ApiError(0, "aborted", "Téléversement annulé."));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

/** Fresh signed link to view or download a stored file. */
export async function fileLink(fileId: string): Promise<string> {
  const { url } = await api<{ url: string }>(`/api/files/${fileId}/link`, { method: "POST" });
  return url;
}

export async function openFile(fileId: string) {
  const url = await fileLink(fileId);
  window.open(url, "_blank", "noopener");
}
