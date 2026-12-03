import { open } from "node:fs/promises";
import path from "node:path";
import { fileTypeFromFile } from "file-type";
import { formatDuration, type UploadRule } from "../../lib/upload-rules.ts";
import { UploadError } from "./errors.ts";
import { probeMedia } from "./probe.ts";

export type ValidatedUpload = {
  ext: string;
  mimeType: string;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  /** Accepted, but the admin should know (e.g. voice shorter than recommended). */
  warnings: string[];
};

const TEXT_MIME: Record<string, string> = { txt: "text/plain", md: "text/markdown" };
const TOLERANCE_MS = 500;

function formatList(rule: UploadRule): string {
  return rule.formats
    .filter((f) => f !== "opus" && !(rule.media === "audio" && f === "mp4"))
    .map((f) => f.toUpperCase())
    .join(", ");
}

/** Text has no magic bytes: accept only valid UTF-8 with no NUL bytes. */
async function looksLikeUtf8Text(file: string): Promise<boolean> {
  const handle = await open(file, "r");
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const buffer = Buffer.alloc(64 * 1024);
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      const chunk = buffer.subarray(0, bytesRead);
      if (chunk.includes(0)) return false;
      decoder.decode(chunk, { stream: true });
    }
    decoder.decode();
    return true;
  } catch {
    return false;
  } finally {
    await handle.close();
  }
}

/**
 * Checks a received file against its rule using its actual bytes: magic-number
 * format detection (the declared name and Content-Type are not trusted), then
 * ffprobe for dimensions and durations.
 */
export async function validateUpload(
  rule: UploadRule,
  tempPath: string,
  originalName: string,
): Promise<ValidatedUpload> {
  const detected = await fileTypeFromFile(tempPath);
  let ext: string;
  let mimeType: string;

  if (detected) {
    ext = detected.ext;
    mimeType = detected.mime;
  } else {
    const declared = path.extname(originalName).slice(1).toLowerCase();
    if (declared in TEXT_MIME && rule.formats.includes(declared) && (await looksLikeUtf8Text(tempPath))) {
      ext = declared;
      mimeType = TEXT_MIME[declared];
    } else {
      throw new UploadError(
        "unsupported_format",
        `Format non reconnu. Formats acceptés : ${formatList(rule)}.`,
      );
    }
  }

  if (!rule.formats.includes(ext)) {
    const heic = ext === "heic" ? " Convertissez la photo en JPG avant de l'envoyer." : "";
    throw new UploadError(
      "unsupported_format",
      `Format ${ext.toUpperCase()} non accepté pour « ${rule.label} ». Formats acceptés : ${formatList(rule)}.${heic}`,
    );
  }

  const result: ValidatedUpload = {
    ext,
    mimeType,
    durationMs: null,
    width: null,
    height: null,
    warnings: [],
  };

  if (rule.media === "document" && !["jpg", "png", "webp"].includes(ext)) return result;

  let probe;
  try {
    probe = await probeMedia(tempPath);
  } catch {
    throw new UploadError("unreadable", "Le fichier est illisible ou corrompu.");
  }
  result.durationMs = rule.media === "audio" || rule.media === "video" ? probe.durationMs : null;
  result.width = probe.width;
  result.height = probe.height;

  if (rule.media === "image" || rule.media === "document") {
    if (!probe.width || !probe.height) {
      throw new UploadError("unreadable", "Impossible de lire les dimensions de l'image.");
    }
    const short = Math.min(probe.width, probe.height);
    if (rule.minShortSidePx && short < rule.minShortSidePx) {
      throw new UploadError(
        "too_small",
        `Image trop petite (${probe.width} × ${probe.height} px). Le plus petit côté doit faire au moins ${rule.minShortSidePx} px.`,
      );
    }
    return result;
  }

  if (rule.media === "audio") {
    if (!probe.hasAudio) throw new UploadError("missing_stream", "Aucune piste audio dans ce fichier.");
    // A WebM/MP4 recording without picture is audio, whatever its container says.
    if (!probe.hasVideo && mimeType.startsWith("video/")) mimeType = mimeType.replace("video/", "audio/");
    result.mimeType = mimeType;
  }

  if (rule.media === "video") {
    if (!probe.hasVideo) throw new UploadError("missing_stream", "Aucune piste vidéo dans ce fichier.");
    if (!probe.hasAudio) {
      result.warnings.push(
        "La vidéo n'a pas de son : les manières vocales ne pourront pas en être extraites.",
      );
    }
  }

  const durationMs = probe.durationMs;
  if (durationMs === null) {
    throw new UploadError("unreadable", "Impossible de déterminer la durée du fichier.");
  }
  if (rule.minDurationS && durationMs + TOLERANCE_MS < rule.minDurationS * 1000) {
    throw new UploadError(
      "too_short",
      `Durée trop courte (${formatDuration(durationMs / 1000)}). Minimum : ${formatDuration(rule.minDurationS)}.`,
    );
  }
  if (rule.maxDurationS && durationMs - TOLERANCE_MS > rule.maxDurationS * 1000) {
    throw new UploadError(
      "too_long",
      `Durée trop longue (${formatDuration(durationMs / 1000)}). Maximum : ${formatDuration(rule.maxDurationS)}.`,
    );
  }
  if (rule.recommendedDurationS) {
    const [lo, hi] = rule.recommendedDurationS;
    if (durationMs < lo * 1000 || durationMs > hi * 1000) {
      result.warnings.push(
        `Durée acceptée, mais ${formatDuration(lo)} à ${formatDuration(hi)} donnent un meilleur clonage.`,
      );
    }
  }
  return result;
}
