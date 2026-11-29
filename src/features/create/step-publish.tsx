"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, FileJson, Globe2, LayoutDashboard, Lock, Plus, Rocket, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/display";
import { RadioCard, RadioGroup, Switch } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { CodeBlock, CopyButton } from "@/components/ui/code-block";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { useAvatarMap } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { downloadTextFile } from "@/lib/utils";
import { useWizard } from "./store";
import { StepHeader } from "./step-source";

export function StepPublish({ onCreateAnother }: { onCreateAnother: () => void }) {
  const publishedAt = useWizard((s) => s.publish.publishedAt);
  return (
    <div className="mx-auto max-w-3xl">
      <AnimatePresence mode="wait">
        {publishedAt ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
            <Published onCreateAnother={onCreateAnother} />
          </motion.div>
        ) : (
          <motion.div key="config" exit={{ opacity: 0, y: -8 }}>
            <Configure />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Configure() {
  const draft = useWizard((s) => s.draft);
  const projectId = useWizard((s) => s.projectId);
  const publish = useWizard((s) => s.publish);
  const patchPublish = useWizard((s) => s.patchPublish);
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const [domain, setDomain] = React.useState("");
  const live = draft.deliveryMode === "live";

  const addDomain = () => {
    const d = domain.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
    if (!/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) return toast.error("Enter a domain like shop.example.com");
    if (!publish.allowedDomains.includes(d)) patchPublish({ allowedDomains: [...publish.allowedDomains, d] });
    setDomain("");
  };

  const go = async () => {
    setBusy(true);
    try {
      let agentId: string | undefined;
      if (live) {
        const agent = await services.agents.create(draft);
        agentId = agent.id;
        if (publish.allowedDomains.length) await services.agents.update(agent.id, { deployment: { ...agent.deployment, allowedDomains: publish.allowedDomains } });
      }
      if (projectId) await services.projects.update(projectId, { status: "published" });
      patchPublish({ publishedAt: new Date().toISOString(), agentId });
      await Promise.all([qc.invalidateQueries({ queryKey: ["projects"] }), qc.invalidateQueries({ queryKey: ["agents"] }), qc.invalidateQueries({ queryKey: ["activity"] })]);
    } catch {
      toast.error("Publishing failed", { description: "Nothing was made public. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <StepHeader title={live ? "Deploy your persona" : "Publish your video"} description="Choose who can see it. You can change these settings at any time." />
      <div className="flex flex-col gap-6">
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">Visibility</legend>
          <RadioGroup value={publish.visibility} onValueChange={(v) => patchPublish({ visibility: v as typeof publish.visibility })} className="sm:grid-cols-3">
            <RadioCard value="private" icon={<Lock className="size-4" />} title="Private" description="Only you." />
            <RadioCard value="team" icon={<Users className="size-4" />} title="Team" description="Your workspace." />
            <RadioCard value="public" icon={<Globe2 className="size-4" />} title="Public" description={live ? "Embeddable anywhere allowed." : "Anyone with the link."} />
          </RadioGroup>
        </fieldset>

        {live && (
          <div>
            <p className="mb-2 text-[13px] font-medium">Allowed domains</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addDomain();
              }}
              className="flex gap-2"
            >
              <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="shop.example.com" aria-label="Allowed domain" />
              <Button type="submit" variant="secondary" disabled={!domain.trim()}>
                <Plus /> Add
              </Button>
            </form>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {publish.allowedDomains.length === 0 ? (
                <p className="text-xs text-fg-subtle">No restrictions — the widget works on any site you paste it into.</p>
              ) : (
                publish.allowedDomains.map((d) => (
                  <span key={d} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pr-1 pl-2.5 font-mono text-xs">
                    {d}
                    <button type="button" aria-label={`Remove ${d}`} onClick={() => patchPublish({ allowedDomains: publish.allowedDomains.filter((x) => x !== d) })} className="rounded-full p-0.5 hover:bg-surface-3">
                      <X className="size-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          <label className="flex items-center justify-between gap-4 p-4">
            <span>
              <span className="block text-[13px] font-medium">“AI-generated” disclosure</span>
              <span className="text-xs text-fg-muted">Visible label plus C2PA-style provenance metadata. Recommended.</span>
            </span>
            <Switch checked={publish.disclosure} onCheckedChange={(v) => patchPublish({ disclosure: v })} aria-label="AI-generated disclosure" />
          </label>
          {!live && (
            <label className="flex items-center justify-between gap-4 p-4">
              <span>
                <span className="block text-[13px] font-medium">Allow downloads</span>
                <span className="text-xs text-fg-muted">Viewers with access can download the MP4.</span>
              </span>
              <Switch checked={publish.allowDownload} onCheckedChange={(v) => patchPublish({ allowDownload: v })} aria-label="Allow downloads" />
            </label>
          )}
        </div>

        <div className="flex justify-end">
          <Button size="lg" variant={draft.path === "clone" ? "ember" : "accent"} onClick={go} loading={busy} loadingText={live ? "Deploying…" : "Publishing…"}>
            <Rocket /> {live ? "Deploy persona" : "Publish video"}
          </Button>
        </div>
      </div>
    </>
  );
}

function Published({ onCreateAnother }: { onCreateAnother: () => void }) {
  const draft = useWizard((s) => s.draft);
  const projectId = useWizard((s) => s.projectId);
  const publish = useWizard((s) => s.publish);
  const avatars = useAvatarMap();
  const avatar = draft.avatarId ? avatars.get(draft.avatarId) : undefined;
  const live = draft.deliveryMode === "live";
  const id = live ? publish.agentId : projectId;
  const link = live ? `https://agents.beai.studio/a/${id}` : `https://share.beai.studio/v/${id}`;
  const embed = live
    ? `<script src="https://cdn.beai.studio/widget/v1.js"\n  data-agent="${id}"\n  data-position="bottom-right" async></script>`
    : `<iframe src="https://share.beai.studio/embed/${id}"\n  width="640" height="360" allow="fullscreen"\n  title="${draft.name}"></iframe>`;
  const api = live
    ? `curl https://api.beai.studio/v1/agents/${id}/sessions \\\n  -H "Authorization: Bearer $BEAI_API_KEY" \\\n  -d '{ "channel": "web" }'`
    : `curl https://api.beai.studio/v1/videos/${id} \\\n  -H "Authorization: Bearer $BEAI_API_KEY"`;

  return (
    <div>
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <motion.div
            className="absolute -inset-6 rounded-full bg-success/15"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: [0.6, 1.15, 1], opacity: [0, 1, 0.6] }}
            transition={{ duration: 0.9 }}
          />
          <div className="relative size-24 overflow-hidden rounded-full ring-4 ring-success/40">
            {avatar && <Portrait spec={avatar.portrait} style={avatar.style} framing="head" expression="happy" speaking className="size-full" />}
          </div>
        </div>
        <h1 className="mt-6 text-2xl font-semibold tracking-[-0.02em] md:text-[28px]">{live ? `${draft.name} is deployed` : `${draft.name} is published`}</h1>
        <p className="mt-1.5 text-sm text-fg-muted">
          {publish.visibility === "public" ? "Public" : publish.visibility === "team" ? "Visible to your team" : "Private to you"}
          {publish.disclosure ? " · AI disclosure on" : ""}
        </p>
        <Badge tone="warning" size="sm" className="mt-3">
          Demo — links and endpoints below are illustrative
        </Badge>
      </div>

      <Card className="mt-8 p-5">
        <Tabs
          variant="pill"
          listClassName="w-fit"
          items={[
            { value: "share", label: "Share" },
            { value: "embed", label: "Embed" },
            { value: "api", label: "API" },
          ]}
        >
          <TabsContent value="share" className="mt-4">
            <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 py-1 pr-1 pl-3">
              <span className="flex-1 truncate font-mono text-xs text-fg-muted">{link}</span>
              <CopyButton value={link} variant="secondary" size="sm" showLabel label="Copy link" />
            </div>
            {!live && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!publish.allowDownload}
                  onClick={() => toast.info("MP4 download is prepared by the rendering service", { description: "Demo mode — no video file exists for this project." })}
                >
                  <Download /> Download MP4
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    downloadTextFile(
                      `${(draft.name || "persona").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-manifest.json`,
                      JSON.stringify({ id, title: draft.name, path: draft.path, avatarId: draft.avatarId, voiceId: draft.voiceId, voiceSettings: draft.voiceSettings, language: draft.language, expression: draft.expression, script: draft.script, publish, note: "Generated by the BEAI Studio demo frontend. No media was rendered." }, null, 2),
                      "application/json",
                    )
                  }
                >
                  <FileJson /> Project manifest (.json)
                </Button>
              </div>
            )}
          </TabsContent>
          <TabsContent value="embed" className="mt-4">
            <CodeBlock code={embed} language="html" title={live ? "Agent widget" : "Video embed"} />
          </TabsContent>
          <TabsContent value="api" className="mt-4">
            <CodeBlock code={api} language="bash" title="REST" />
            <p className="mt-2 text-xs text-fg-subtle">
              Create API keys in <Link href="/settings/api" className="underline underline-offset-2 hover:text-fg">Settings → API</Link>.
            </p>
          </TabsContent>
        </Tabs>
      </Card>

      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button asChild variant="secondary">
          <Link href="/dashboard">
            <LayoutDashboard /> Dashboard
          </Link>
        </Button>
        <Button variant="secondary" onClick={onCreateAnother}>
          <Plus /> Create another
        </Button>
        <Button asChild>
          <Link href={live && publish.agentId ? `/agents/${publish.agentId}` : `/videos/${projectId}`}>
            {live ? "Manage agent" : "Open video"} <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
