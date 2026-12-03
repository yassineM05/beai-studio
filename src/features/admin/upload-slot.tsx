"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Eye,
  FileText,
  Film,
  ImageIcon,
  Lock,
  Mic,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Progress } from "@/components/ui/display";
import { Dropzone } from "@/components/ui/dropzone";
import { ConfirmDialog } from "@/components/ui/overlay";
import { formatBytes, formatClock } from "@/lib/format";
import { formatDuration, type UploadRule } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";
import type { FileDto } from "@/server/teachers/dto";
import { toast } from "@/stores/toast";
import { ApiError, api, fileLink, openFile, uploadTeacherFile } from "./api";

// ── Browser pre-checks (the server re-checks everything from the bytes) ─────

function mediaDuration(file: Blob, video: boolean): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(video ? "video" : "audio");
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      if (el.duration === Infinity) {
        // MediaRecorder WebM has no duration header: seeking far forces the browser to compute it.
        el.ontimeupdate = () => {
          el.ontimeupdate = null;
          done(Number.isFinite(el.duration) ? el.duration : null);
        };
        el.currentTime = Number.MAX_SAFE_INTEGER;
        return;
      }
      done(Number.isFinite(el.duration) ? el.duration : null);
    };
    el.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    el.src = url;
  });
}

async function imageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Returns a French error, or null when the file looks acceptable. */
export async function precheck(rule: UploadRule, file: Blob): Promise<string | null> {
  if (file.size > rule.maxMB * 1024 * 1024) {
    return `Fichier trop lourd (${formatBytes(file.size)}). Maximum : ${rule.maxMB} Mo.`;
  }
  if (rule.media === "image" && rule.minShortSidePx) {
    const size = await imageSize(file);
    if (size && Math.min(size.width, size.height) < rule.minShortSidePx) {
      return `Image trop petite (${size.width} × ${size.height} px). Minimum : ${rule.minShortSidePx} px sur le plus petit côté.`;
    }
  }
  if (rule.media === "audio" || rule.media === "video") {
    const seconds = await mediaDuration(file, rule.media === "video");
    if (seconds !== null) {
      if (rule.minDurationS && seconds + 0.5 < rule.minDurationS) {
        return `Trop court (${formatDuration(seconds)}). Minimum : ${formatDuration(rule.minDurationS)}.`;
      }
      if (rule.maxDurationS && seconds - 0.5 > rule.maxDurationS) {
        return `Trop long (${formatDuration(seconds)}). Maximum : ${formatDuration(rule.maxDurationS)}.`;
      }
    }
  }
  return null;
}

// ── Upload hook ──────────────────────────────────────────────────────────────

export function useTeacherUpload(teacherId: string, rule: UploadRule) {
  const router = useRouter();
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const abortRef = React.useRef<AbortController | null>(null);

  const upload = React.useCallback(
    async (file: Blob, name: string) => {
      setError(null);
      setWarnings([]);
      const problem = await precheck(rule, file);
      if (problem) {
        setError(problem);
        return false;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setProgress(0);
      try {
        const result = await uploadTeacherFile(teacherId, rule.kind, file, name, {
          onProgress: setProgress,
          signal: controller.signal,
        });
        setWarnings(result.warnings);
        toast.success(`${rule.label} enregistré`);
        router.refresh();
        return true;
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "aborted")) {
          setError(e instanceof Error ? e.message : "Téléversement impossible.");
        }
        return false;
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [router, rule, teacherId],
  );

  const cancel = () => abortRef.current?.abort();
  return { upload, cancel, progress, error, setError, warnings };
}

// ── File row ─────────────────────────────────────────────────────────────────

function MediaPreview({ file }: { file: FileDto }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const isImage = file.mimeType.startsWith("image/");

  React.useEffect(() => {
    if (!isImage) return;
    let live = true;
    fileLink(file.id)
      .then((u) => live && setUrl(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [file.id, isImage]);

  if (!isImage) return null;
  return (
    <div className="border-line bg-surface-2 relative aspect-[4/3] w-full overflow-hidden rounded-lg border">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived link; next/image would cache it
        <img src={url} alt="" className="size-full object-contain" />
      ) : (
        <div className="skeleton size-full" />
      )}
    </div>
  );
}

function PlayableMedia({ file }: { file: FileDto }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const video = file.mimeType.startsWith("video/");
  if (!file.mimeType.startsWith("audio/") && !video) return null;
  if (url) {
    return video ? (
      <video src={url} controls autoPlay className="mt-2 w-full rounded-lg" />
    ) : (
      <audio src={url} controls autoPlay className="mt-2 w-full" />
    );
  }
  return (
    <Button
      variant="secondary"
      size="xs"
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          setUrl(await fileLink(file.id));
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Lecture impossible");
        } finally {
          setLoading(false);
        }
      }}
    >
      {video ? <Film /> : <Mic />} {video ? "Regarder" : "Écouter"}
    </Button>
  );
}

export function FileRow({ file, onDeleted }: { file: FileDto; onDeleted?: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const Icon = file.mimeType.startsWith("image/")
    ? ImageIcon
    : file.mimeType.startsWith("audio/")
      ? Mic
      : file.mimeType.startsWith("video/")
        ? Film
        : FileText;

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/api/admin/files/${file.id}`, { method: "DELETE" });
      toast.success("Fichier supprimé");
      setConfirm(false);
      onDeleted?.();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Suppression impossible");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="border-line bg-surface-2 text-fg-muted flex size-9 shrink-0 items-center justify-center rounded-lg border">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{file.originalName}</div>
          <div className="text-fg-subtle flex flex-wrap items-center gap-x-2 text-xs">
            <span>{formatBytes(file.sizeBytes)}</span>
            {file.durationMs !== null && <span>· {formatClock(file.durationMs / 1000)}</span>}
            {file.width && file.height && (
              <span>
                · {file.width} × {file.height} px
              </span>
            )}
            {file.biometric && (
              <span className="inline-flex items-center gap-1">
                · <Lock className="size-3" /> biométrique, chiffré
              </span>
            )}
          </div>
        </div>
        {!file.mimeType.startsWith("image/") &&
          !file.mimeType.startsWith("audio/") &&
          !file.mimeType.startsWith("video/") && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Ouvrir"
              onClick={() => openFile(file.id).catch((e) => toast.error(e.message))}
            >
              <Eye />
            </Button>
          )}
        {onDeleted !== undefined && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Supprimer ${file.originalName}`}
            onClick={() => setConfirm(true)}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      <PlayableMedia file={file} />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Supprimer ce fichier ?"
        description="Le fichier chiffré est effacé définitivement."
        confirmLabel="Supprimer"
        destructive
        loading={deleting}
        onConfirm={remove}
      />
    </div>
  );
}

// ── Slot ─────────────────────────────────────────────────────────────────────

export function UploadSlot({
  teacherId,
  rule,
  files,
  lockedReason,
  extra,
  className,
}: {
  teacherId: string;
  rule: UploadRule;
  files: FileDto[];
  /** When set, uploads are disabled and this explains why. */
  lockedReason?: string | null;
  /** Rendered under the dropzone (e.g. the voice recorder). */
  extra?: React.ReactNode;
  className?: string;
}) {
  const { upload, cancel, progress, error, setError, warnings } = useTeacherUpload(teacherId, rule);
  const current = rule.multiple ? files : files.slice(-1);
  const showDropzone = rule.multiple || current.length === 0;
  const [replacing, setReplacing] = React.useState(false);

  const onFiles = async (picked: File[]) => {
    for (const f of picked) {
      const ok = await upload(f, f.name);
      if (!ok) break;
    }
    setReplacing(false);
  };

  return (
    <div className={cn("border-line bg-surface rounded-xl border p-4 shadow-xs", className)}>
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold tracking-tight">{rule.label}</h3>
          {rule.biometric && (
            <Badge size="sm" tone="neutral">
              <Lock /> Biométrique
            </Badge>
          )}
        </div>
        <p className="text-fg-muted mt-1 text-xs">{rule.hint}</p>
      </div>

      {lockedReason ? (
        <div className="border-line-strong text-fg-muted flex items-center gap-2 rounded-lg border border-dashed px-3 py-4 text-[13px]">
          <Lock className="size-4 shrink-0" /> {lockedReason}
        </div>
      ) : (
        <>
          {current.length > 0 && (
            <div className="flex flex-col gap-3">
              {!rule.multiple && <MediaPreview file={current[0]} />}
              {current.map((f) => (
                <FileRow key={f.id} file={f} onDeleted={() => setError(null)} />
              ))}
            </div>
          )}

          <AnimatePresence initial={false}>
            {progress !== null && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 flex items-center gap-3"
              >
                <Progress
                  value={progress}
                  indeterminate={progress >= 1}
                  className="flex-1"
                  label="Téléversement"
                />
                <span className="text-fg-muted w-24 text-right text-xs tabular-nums">
                  {progress >= 1 ? "Vérification…" : `${Math.round(progress * 100)} %`}
                </span>
                <Button variant="ghost" size="icon-xs" aria-label="Annuler" onClick={cancel}>
                  <X />
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

          {(showDropzone || replacing) && progress === null && (
            <Dropzone
              className={cn(current.length > 0 && "mt-3")}
              accept={rule.accept.split(",")}
              maxBytes={rule.maxMB * 1024 * 1024}
              multiple={rule.multiple}
              compact={current.length > 0}
              hint={`${rule.maxMB >= 1024 ? `${rule.maxMB / 1024} Go` : `${rule.maxMB} Mo`} maximum`}
              onFiles={onFiles}
              onReject={(msg) => setError(msg)}
            />
          )}

          {!rule.multiple && current.length > 0 && !replacing && progress === null && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setReplacing(true)}
            >
              <RefreshCw /> Remplacer
            </Button>
          )}

          {extra && progress === null && <div className="mt-3">{extra}</div>}

          {error && (
            <p role="alert" className="text-danger-fg mt-3 flex items-start gap-1.5 text-[13px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          )}
          {warnings.map((w) => (
            <p key={w} className="text-warning-fg mt-2 flex items-start gap-1.5 text-[13px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
