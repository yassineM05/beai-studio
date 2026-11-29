"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Dropzone } from "@/components/ui/dropzone";
import { Field, Input } from "@/components/ui/input";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatBytes } from "@/lib/format";
import type { Avatar } from "@/types/domain";

/** Upload a photo/video as a custom avatar. Used by the creator and the avatar library. */
export function UploadAvatarForm({ onUploaded, kind = "custom" }: { onUploaded: (a: Avatar) => void; kind?: Avatar["kind"] }) {
  const qc = useQueryClient();
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string>();
  const [name, setName] = React.useState("");
  const [rights, setRights] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();

  React.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const a = await services.avatars.upload({ name: name.trim() || file.name.replace(/\.[^.]+$/, ""), file, kind });
      await qc.invalidateQueries({ queryKey: ["avatars"] });
      toast.success("Avatar uploaded", { description: "It's being prepared — you can keep building meanwhile." });
      onUploaded(a);
    } catch {
      toast.error("Upload failed", { description: "Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!file ? (
        <Dropzone
          accept={["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"]}
          maxBytes={200 * 1024 * 1024}
          onFiles={([f]) => {
            setError(undefined);
            setFile(f);
            setPreview(URL.createObjectURL(f));
            setName(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
          }}
          onReject={setError}
          title="Drop a photo or short video"
          hint="JPG, PNG, WebP, MP4, MOV or WebM · up to 200 MB · front-facing, evenly lit"
        />
      ) : (
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:flex-row">
          <div className="relative aspect-[4/5] w-full shrink-0 overflow-hidden rounded-lg bg-surface-2 sm:w-40">
            {file.type.startsWith("video") ? (
              <video src={preview} className="size-full object-cover" muted loop autoPlay playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Upload preview" className="size-full object-cover" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-fg-subtle">{formatBytes(file.size)}</p>
              </div>
              <Button variant="ghost" size="icon-xs" aria-label="Remove file" onClick={() => { setFile(null); setPreview(undefined); setRights(false); }}>
                <X />
              </Button>
            </div>
            <Field label="Avatar name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Brand host" />}</Field>
            <label className="flex items-start gap-2.5 text-[13px]">
              <Checkbox checked={rights} onCheckedChange={(v) => setRights(v === true)} className="mt-0.5" />
              <span>I have the rights and the depicted person&apos;s permission to use this likeness.</span>
            </label>
            <div className="mt-auto flex justify-end">
              <Button onClick={submit} loading={busy} loadingText="Uploading…" disabled={!rights || name.trim().length < 2}>
                <Upload /> Upload avatar
              </Button>
            </div>
          </div>
        </div>
      )}
      <AnimatePresence>{error && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[13px] text-danger-fg" role="alert">{error}</motion.p>}</AnimatePresence>
    </div>
  );
}
