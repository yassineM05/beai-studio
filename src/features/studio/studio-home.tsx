"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, FileText, GraduationCap, Megaphone, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/display";
import { SegmentedControl } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap, useProjects } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatRelative } from "@/lib/format";
import { getAvatar } from "@/mocks/catalog";
import type { VideoProjectDoc } from "@/types/domain";

export const TEMPLATES = [
  {
    id: "update",
    title: "Product update",
    body: "Announce what shipped, in under a minute.",
    icon: Megaphone,
    avatar: "av_nova",
    script: "Hi everyone — here's what shipped this week. [pause 1s] Exports are now twice as fast. You can share drafts with your team. And the new dashboard is live for everyone. Thanks for all the feedback!",
  },
  {
    id: "training",
    title: "Training module",
    body: "Structured lesson intro with clear outcomes.",
    icon: GraduationCap,
    avatar: "av_haruto",
    script: "Welcome to this training module. By the end, you'll know the three key safety procedures and exactly what to do if something goes wrong. [pause 1s] Let's start with the basics.",
  },
  {
    id: "explainer",
    title: "Explainer",
    body: "Walk through a concept step by step.",
    icon: FileText,
    avatar: "av_priya",
    script: "Ever wondered how your order gets from our warehouse to your door? It takes three steps. First, we pick and pack. Then, our carrier collects. Finally, you get live tracking right up to delivery.",
  },
] as const;

export function StudioHome() {
  const router = useRouter();
  const [aspect, setAspect] = React.useState<VideoProjectDoc["aspect"]>("16:9");
  const { data: drafts, isLoading } = useProjects({ status: "draft" });
  const avatars = useAvatarMap();
  const list = (drafts ?? []).filter((p) => p.kind !== "agent");

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-8">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-surface p-6 md:p-8 edge-highlight">
        <div className="absolute inset-0 bg-grid opacity-50 mask-radial" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-lg">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] md:text-3xl">
              Video <span className="font-serif font-normal italic">studio</span>
            </h1>
            <p className="mt-2 text-sm text-fg-muted">Multi-scene presenter videos with backgrounds, text and subtitles. Pick a format and start from scratch or a template.</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <SegmentedControl
                aria-label="Format"
                value={aspect}
                onChange={setAspect}
                options={[
                  { value: "16:9", label: "Landscape" },
                  { value: "9:16", label: "Vertical" },
                  { value: "1:1", label: "Square" },
                ]}
              />
              <Button onClick={() => router.push(`/studio/new?aspect=${encodeURIComponent(aspect)}`)}>
                <Plus /> Blank video
              </Button>
            </div>
          </div>
          <div className="hidden gap-2 md:flex" aria-hidden>
            {["av_nova", "av_kwame", "av_mei"].map((id, i) => {
              const a = getAvatar(id);
              return a ? (
                <motion.div key={id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: i === 1 ? -10 : 0 }} transition={{ delay: 0.1 + i * 0.08 }} className="h-32 w-24 overflow-hidden rounded-xl border border-line shadow-md">
                  <Portrait spec={a.portrait} style={a.style} framing="bust" className="size-full" />
                </motion.div>
              ) : null;
            })}
          </div>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="tpl-h">
        <h2 id="tpl-h" className="mb-4 text-base font-semibold tracking-tight">
          Start from a template
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {TEMPLATES.map((t, i) => {
            const a = getAvatar(t.avatar);
            return (
              <motion.div key={t.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
                <Link
                  href={`/studio/new?template=${t.id}&aspect=${encodeURIComponent(aspect)}`}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md"
                >
                  <div className="relative aspect-video overflow-hidden bg-surface-2">
                    {a && <Portrait spec={a.portrait} style={a.style} framing="bust" className="size-full transition-transform duration-500 group-hover:scale-[1.04]" />}
                    <span className="absolute top-2.5 left-2.5 flex size-8 items-center justify-center rounded-lg bg-surface/90 shadow-sm backdrop-blur">
                      <t.icon className="size-4" />
                    </span>
                  </div>
                  <div className="flex flex-1 items-start justify-between gap-2 p-4">
                    <div>
                      <p className="text-sm font-medium">{t.title}</p>
                      <p className="mt-0.5 text-xs text-fg-muted">{t.body}</p>
                    </div>
                    <ArrowRight className="mt-0.5 size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="drafts-h">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="drafts-h" className="text-base font-semibold tracking-tight">
            Drafts
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/videos">All videos</Link>
          </Button>
        </div>
        {isLoading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={<Sparkles />} title="No drafts" description="Videos you start in the studio stay here until you generate them." />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {list.map((p) => {
              const av = avatars.get(p.avatarId);
              return (
                <li key={p.id}>
                  <Link href={`/studio/${p.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60">
                    <span className="aspect-video w-20 shrink-0 overflow-hidden rounded-md bg-surface-2">{av && <Portrait spec={av.portrait} style={av.style} framing="bust" className="size-full" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{p.title}</span>
                      <span className="text-xs text-fg-subtle">Edited {formatRelative(p.updatedAt)}</span>
                    </span>
                    <span className="text-xs text-fg-muted">Continue editing</span>
                    <ArrowRight className="size-4 text-fg-subtle" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Creates a draft project then hands off to the editor. */
export function NewVideo() {
  const router = useRouter();
  const params = useSearchParams();
  const started = React.useRef(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    const tpl = TEMPLATES.find((t) => t.id === params.get("template"));
    const avatarId = params.get("avatar") ?? tpl?.avatar ?? "av_nova";
    const aspect = (params.get("aspect") as VideoProjectDoc["aspect"] | null) ?? "16:9";
    const avatar = getAvatar(avatarId);
    (async () => {
      try {
        const p = await services.projects.create({ title: tpl ? tpl.title : "Untitled video", kind: avatar?.kind === "twin" ? "twin" : "video", avatarId, voiceId: avatar?.defaultVoiceId, script: tpl?.script, scenes: tpl ? 2 : 1, status: "draft" });
        const doc = await services.studio.getDoc(p.id);
        if (aspect !== doc.aspect) await services.studio.saveDoc({ ...doc, aspect });
        router.replace(`/studio/${p.id}`);
      } catch {
        setFailed(true);
        toast.error("Couldn't create the project");
      }
    })();
  }, [params, router]);

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 text-center">
      {failed ? (
        <>
          <p className="font-medium">Something went wrong.</p>
          <Button asChild variant="secondary" size="sm">
            <Link href="/studio">Back to studio</Link>
          </Button>
        </>
      ) : (
        <>
          <Spinner className="size-6" />
          <p className="text-sm text-fg-muted">Setting up your canvas…</p>
        </>
      )}
    </div>
  );
}
