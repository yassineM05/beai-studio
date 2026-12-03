"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format";

export interface DropzoneProps {
  accept: string[]; // mime types or extensions, e.g. ["image/jpeg", ".pdf"]
  maxBytes: number;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  onReject?: (reason: string) => void;
  title?: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  compact?: boolean;
  tone?: "cobalt" | "ember";
  disabled?: boolean;
}

function matches(file: File, accept: string[]) {
  const name = file.name.toLowerCase();
  return accept.some((a) =>
    a.startsWith(".") ? name.endsWith(a.toLowerCase()) : a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : file.type === a,
  );
}

/** Drag-and-drop + click-to-browse with client-side type and size validation. */
export function Dropzone({
  accept,
  maxBytes,
  multiple,
  onFiles,
  onReject,
  title = "Déposez un fichier ici ou parcourez",
  hint,
  icon,
  className,
  compact,
  tone = "cobalt",
  disabled,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const depth = React.useRef(0);

  const handle = (list: FileList | null) => {
    if (!list?.length) return;
    const files = Array.from(list).slice(0, multiple ? 20 : 1);
    const ok: File[] = [];
    for (const f of files) {
      if (!matches(f, accept)) {
        onReject?.(`« ${f.name} » : format non accepté.`);
        continue;
      }
      if (f.size > maxBytes) {
        onReject?.(`« ${f.name} » pèse ${formatBytes(f.size)} — maximum ${formatBytes(maxBytes)}.`);
        continue;
      }
      ok.push(f);
    }
    if (ok.length) onFiles(ok);
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={typeof title === "string" ? title : "Téléverser des fichiers"}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !disabled) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current--;
        if (depth.current <= 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        if (!disabled) handle(e.dataTransfer.files);
      }}
      className={cn(
        "group/drop relative flex flex-col items-center justify-center overflow-hidden rounded-xl border-[1.5px] border-dashed text-center transition-[border-color,background-color] duration-200 outline-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-12",
        dragging
          ? tone === "ember"
            ? "border-ember bg-ember-soft"
            : "border-cobalt bg-cobalt-soft"
          : "border-line-strong bg-surface-2/60 hover:border-fg-subtle hover:bg-surface-2",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={multiple}
        accept={accept.join(",")}
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
      <motion.div
        animate={dragging ? { y: -4, scale: 1.06 } : { y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 400, damping: 22 }}
        className={cn(
          "flex items-center justify-center rounded-xl border border-line bg-surface shadow-sm transition-colors [&_svg]:size-5",
          compact ? "size-10" : "size-12",
          dragging ? (tone === "ember" ? "text-ember" : "text-cobalt") : "text-fg-muted group-hover/drop:text-fg",
        )}
      >
        {icon ?? <UploadCloud />}
      </motion.div>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-fg">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={dragging ? "drop" : "idle"}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="inline-block"
            >
              {dragging ? "Relâchez pour téléverser" : title}
            </motion.span>
          </AnimatePresence>
        </p>
        {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
      </div>
    </div>
  );
}
