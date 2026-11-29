"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CheckCircle2, FileText, Globe2, Link2, Plus, RotateCw, Trash2 } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/display";
import { RadioCard, RadioGroup, Slider, Switch } from "@/components/ui/controls";
import { Dropzone } from "@/components/ui/dropzone";
import { Input } from "@/components/ui/input";
import { Select, Tooltip } from "@/components/ui/overlay";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatBytes, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { KnowledgeSource, RetrievalSettings } from "@/types/domain";

const urlSchema = z.string().trim().url("Enter a full URL, including https://").refine((u) => /^https?:\/\//.test(u), "Only http(s) links are supported");

/**
 * Upload / URL ingestion with live indexing status. `sources` is owned by the
 * caller (wizard store or agent detail page) so it survives navigation.
 */
export function KnowledgeSources({
  sources,
  onChange,
}: {
  sources: KnowledgeSource[];
  onChange: (updater: (prev: KnowledgeSource[]) => KnowledgeSource[]) => void;
}) {
  const [url, setUrl] = React.useState("");
  const [urlError, setUrlError] = React.useState<string>();
  const [adding, setAdding] = React.useState(false);
  const watchers = React.useRef(new Map<string, () => void>());

  const update = React.useCallback((s: KnowledgeSource) => onChange((prev) => prev.map((x) => (x.id === s.id ? s : x))), [onChange]);

  const watch = React.useCallback(
    (s: KnowledgeSource) => {
      watchers.current.get(s.id)?.();
      const stop = services.knowledge.watch(s, (next) => {
        update(next);
        if (next.status === "ready" || next.status === "failed") {
          watchers.current.delete(s.id);
          if (next.status === "failed") toast.error(`Couldn't index “${next.name}”`, { description: "Check the file isn't password-protected, then retry." });
        }
      });
      watchers.current.set(s.id, stop);
    },
    [update],
  );

  // Resume indexing for anything left mid-flight (e.g. after navigating back).
  React.useEffect(() => {
    sources.filter((s) => s.status === "queued" || s.status === "indexing").forEach((s) => !watchers.current.has(s.id) && watch(s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    const w = watchers.current;
    return () => w.forEach((stop) => stop());
  }, []);

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      const s = await services.knowledge.addFile(f);
      onChange((prev) => [s, ...prev]);
      watch(s);
    }
  };

  const addUrl = async () => {
    const r = urlSchema.safeParse(url);
    if (!r.success) return setUrlError(r.error.issues[0]?.message);
    if (sources.some((s) => s.name === r.data)) return setUrlError("That URL is already in the knowledge base.");
    setUrlError(undefined);
    setAdding(true);
    try {
      const s = await services.knowledge.addUrl(r.data);
      onChange((prev) => [s, ...prev]);
      watch(s);
      setUrl("");
    } finally {
      setAdding(false);
    }
  };

  const remove = (id: string) => {
    watchers.current.get(id)?.();
    watchers.current.delete(id);
    onChange((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="flex flex-col gap-4">
      <Dropzone
        compact
        multiple
        accept={["application/pdf", ".pdf", ".doc", ".docx", ".txt", ".md", ".csv", "text/plain", "text/markdown", "text/csv"]}
        maxBytes={25 * 1024 * 1024}
        onFiles={addFiles}
        onReject={(r) => toast.error("File not added", { description: r })}
        title="Drop documents or browse"
        hint="PDF, DOCX, TXT, MD or CSV · up to 25 MB each"
        icon={<FileText />}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void addUrl();
        }}
        className="flex flex-col gap-1.5"
      >
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <Input
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setUrlError(undefined);
              }}
              placeholder="https://help.yoursite.com/returns"
              aria-label="Add a URL"
              aria-invalid={!!urlError}
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary" loading={adding} disabled={!url.trim()}>
            <Plus /> Add URL
          </Button>
        </div>
        {urlError && (
          <p role="alert" className="text-xs text-danger-fg">
            {urlError}
          </p>
        )}
      </form>

      {sources.length > 0 && (
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <AnimatePresence initial={false}>
            {sources.map((s) => (
              <motion.li
                key={s.id}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22 }}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", s.type === "url" ? "bg-cobalt-soft text-cobalt-fg" : "bg-surface-2 text-fg-muted")}>
                    {s.type === "url" ? <Globe2 className="size-4" /> : <FileText className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{s.name}</p>
                    {s.status === "indexing" || s.status === "queued" ? (
                      <div className="mt-1.5 flex items-center gap-2">
                        <Progress value={s.progress ?? 0} size="xs" className="max-w-40" label={`Indexing ${s.name}`} />
                        <span className="text-[11px] text-fg-subtle tabular">{s.status === "queued" ? "Queued" : `Indexing ${Math.round((s.progress ?? 0) * 100)}%`}</span>
                      </div>
                    ) : (
                      <p className="text-[11.5px] text-fg-subtle">
                        {[s.sizeBytes ? formatBytes(s.sizeBytes) : null, s.pages ? `${s.pages} pages` : null, `added ${formatRelative(s.addedAt)}`].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  {s.status === "ready" && (
                    <span className="inline-flex items-center gap-1 text-xs text-success-fg">
                      <CheckCircle2 className="size-3.5" /> Ready
                    </span>
                  )}
                  {s.status === "failed" && (
                    <>
                      <span className="inline-flex items-center gap-1 text-xs text-danger-fg">
                        <AlertTriangle className="size-3.5" /> Failed
                      </span>
                      <Tooltip content="Retry indexing">
                        <Button variant="ghost" size="icon-xs" aria-label={`Retry ${s.name}`} onClick={() => watch({ ...s, status: "queued", progress: 0 })}>
                          <RotateCw />
                        </Button>
                      </Tooltip>
                    </>
                  )}
                  <Tooltip content="Remove">
                    <Button variant="ghost" size="icon-xs" aria-label={`Remove ${s.name}`} onClick={() => remove(s.id)}>
                      <Trash2 />
                    </Button>
                  </Tooltip>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

export function RetrievalSettingsForm({ value, onChange }: { value: RetrievalSettings; onChange: (v: RetrievalSettings) => void }) {
  const set = (patch: Partial<RetrievalSettings>) => onChange({ ...value, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[13px] font-medium">Chunk size</p>
          <Select
            aria-label="Chunk size"
            value={String(value.chunkSize)}
            onValueChange={(v) => set({ chunkSize: Number(v) })}
            options={[
              { value: "256", label: "256 tokens", description: "Precise, short facts" },
              { value: "512", label: "512 tokens", description: "Balanced (recommended)" },
              { value: "1024", label: "1,024 tokens", description: "Long-form context" },
            ]}
          />
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between text-[13px]">
            <span className="font-medium">Passages per answer</span>
            <span className="font-mono text-xs text-fg-muted">{value.topK}</span>
          </div>
          <Slider aria-label="Passages per answer" min={1} max={10} step={1} value={[value.topK]} onValueChange={([v]) => set({ topK: v })} className="mt-3" />
        </div>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">When the answer isn&apos;t in your sources</legend>
        <RadioGroup value={value.fallback} onValueChange={(v) => set({ fallback: v as RetrievalSettings["fallback"] })} className="sm:grid-cols-3">
          <RadioCard value="not-sure" title="Say it's not sure" description="Safest for policy content." />
          <RadioCard value="handoff" title="Offer a human" description="Collects contact details." />
          <RadioCard value="general" title="Answer generally" description="Clearly flagged as general." />
        </RadioGroup>
      </fieldset>
      <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
        <label className="flex items-center justify-between gap-4 p-3.5">
          <span>
            <span className="block text-[13px] font-medium">Strict grounding</span>
            <span className="text-xs text-fg-muted">Only answer from indexed sources.</span>
          </span>
          <Switch checked={value.strictGrounding} onCheckedChange={(v) => set({ strictGrounding: v })} aria-label="Strict grounding" />
        </label>
        <label className="flex items-center justify-between gap-4 p-3.5">
          <span>
            <span className="block text-[13px] font-medium">Show citations</span>
            <span className="text-xs text-fg-muted">Visitors see which document an answer came from.</span>
          </span>
          <Switch checked={value.showCitations} onCheckedChange={(v) => set({ showCitations: v })} aria-label="Show citations" />
        </label>
      </div>
    </div>
  );
}
