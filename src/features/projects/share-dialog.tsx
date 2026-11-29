"use client";

import * as React from "react";
import { Code2, Globe2, Link2, Lock, Users } from "lucide-react";
import { Dialog } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Switch, RadioGroup, RadioCard } from "@/components/ui/controls";
import { CodeBlock, CopyButton } from "@/components/ui/code-block";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { toast } from "@/stores/toast";
import type { Project } from "@/types/domain";

export function ShareDialog({ open, onOpenChange, project }: { open: boolean; onOpenChange: (v: boolean) => void; project: Project }) {
  const [visibility, setVisibility] = React.useState<"private" | "team" | "public">("team");
  const [disclosure, setDisclosure] = React.useState(true);
  const link = `https://share.beai.studio/v/${project.id}`;
  const embed = `<iframe src="https://share.beai.studio/embed/${project.id}" width="640" height="360" allow="fullscreen" title="${project.title}"></iframe>`;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Share"
      description={project.title}
      size="md"
      footer={
        <Button
          onClick={() => {
            onOpenChange(false);
            toast.success("Sharing settings saved", { description: `Visibility: ${visibility}` });
          }}
        >
          Done
        </Button>
      }
    >
      <Tabs
        variant="pill"
        items={[
          { value: "link", label: "Link", icon: <Link2 /> },
          { value: "embed", label: "Embed", icon: <Code2 /> },
        ]}
        listClassName="w-fit"
      >
        <TabsContent value="link" className="mt-4 flex flex-col gap-4">
          <RadioGroup value={visibility} onValueChange={(v) => setVisibility(v as typeof visibility)}>
            <RadioCard value="private" icon={<Lock className="size-4" />} title="Private" description="Only you can view." />
            <RadioCard value="team" icon={<Users className="size-4" />} title="Team" description="Anyone in Northlake Studio with the link." />
            <RadioCard value="public" icon={<Globe2 className="size-4" />} title="Public link" description="Anyone with the link — no sign-in needed." />
          </RadioGroup>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 py-1 pr-1 pl-3">
            <span className="flex-1 truncate font-mono text-xs text-fg-muted">{visibility === "private" ? "Link sharing is off" : link}</span>
            <CopyButton value={link} variant="secondary" size="sm" showLabel label="Copy link" />
          </div>
        </TabsContent>
        <TabsContent value="embed" className="mt-4">
          <CodeBlock code={embed} title="Embed code" />
        </TabsContent>
      </Tabs>
      <label className="mt-5 flex items-center justify-between gap-4 rounded-lg border border-line p-3">
        <span>
          <span className="block text-[13px] font-medium">Show “AI-generated” disclosure</span>
          <span className="text-xs text-fg-muted">Recommended. Adds a visible label and provenance metadata.</span>
        </span>
        <Switch checked={disclosure} onCheckedChange={setDisclosure} aria-label="AI-generated disclosure" />
      </label>
    </Dialog>
  );
}
