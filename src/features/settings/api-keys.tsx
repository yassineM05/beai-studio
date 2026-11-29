"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Skeleton } from "@/components/ui/display";
import { Checkbox } from "@/components/ui/controls";
import { Field, Input } from "@/components/ui/input";
import { ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { CodeBlock, CopyButton } from "@/components/ui/code-block";
import { qk, useApiKeys, useInvalidate } from "@/hooks/queries";
import { isDemoMode, services } from "@/services";
import { toast } from "@/stores/toast";
import { formatDate, formatRelative } from "@/lib/format";
import type { ApiKey, ApiScope } from "@/types/domain";
import { SettingsSection } from "./shell";

const SCOPES: { value: ApiScope; label: string; description: string }[] = [
  {
    value: "videos:read",
    label: "Read videos",
    description: "List projects and fetch render status.",
  },
  {
    value: "videos:write",
    label: "Create videos",
    description: "Start renders from scripts and templates.",
  },
  {
    value: "agents:read",
    label: "Read agents",
    description: "Fetch agent config and embed settings.",
  },
  {
    value: "agents:write",
    label: "Manage agents",
    description: "Update knowledge and go live or pause.",
  },
  {
    value: "analytics:read",
    label: "Read analytics",
    description: "Usage and conversation metrics.",
  },
];

const API_BASE = "https://api.beai.studio/v1";

export function ApiSettings() {
  const { data: keys, isLoading } = useApiKeys();
  const invalidate = useInvalidate();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createKey, setCreateKey] = React.useState(0);
  const [revoking, setRevoking] = React.useState<ApiKey | null>(null);
  const [busy, setBusy] = React.useState(false);

  const openCreate = () => {
    setCreateKey((k) => k + 1);
    setCreateOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      {isDemoMode && (
        <p className="border-warning/50 bg-warning-soft text-warning-fg flex items-start gap-2 rounded-xl border border-dashed px-4 py-3 text-[13px]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Demo keys — keys created here are illustrative, start with{" "}
            <code className="font-mono">beai_demo_</code> and don&apos;t authenticate against any
            API.
          </span>
        </p>
      )}

      <SettingsSection
        title="API keys"
        description="Server-side keys for the BEAI REST API. Keep them secret — never ship a key in browser code; use the embed snippet for widgets instead."
        aside={
          <Button size="sm" onClick={openCreate}>
            <Plus /> Create key
          </Button>
        }
      >
        {isLoading ? (
          <Skeleton className="h-28" />
        ) : !keys?.length ? (
          <EmptyState
            icon={<KeyRound />}
            title="No API keys"
            description="Create a key to render videos or manage agents from your own systems."
            action={
              <Button size="sm" onClick={openCreate}>
                Create key
              </Button>
            }
          />
        ) : (
          <ul className="divide-line divide-y">
            <AnimatePresence initial={false}>
              {keys.map((k) => (
                <motion.li
                  key={k.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0"
                >
                  <span className="bg-surface-2 text-fg-muted flex size-9 shrink-0 items-center justify-center rounded-lg">
                    <KeyRound className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{k.name}</span>
                    <span className="text-fg-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <code className="text-fg font-mono">
                        {k.prefix}••••{k.last4}
                      </code>
                      <span>
                        · Created {formatDate(k.createdAt, { month: "short", day: "numeric" })}
                      </span>
                      <span>
                        ·{" "}
                        {k.lastUsedAt ? `Last used ${formatRelative(k.lastUsedAt)}` : "Never used"}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {k.scopes.map((s) => (
                      <Badge key={s} size="sm">
                        {s}
                      </Badge>
                    ))}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Revoke ${k.name}`}
                    onClick={() => setRevoking(k)}
                  >
                    <Trash2 />
                  </Button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </SettingsSection>

      <SettingsSection
        title="Quickstart"
        description="Authenticate with a bearer token. Every request is scoped to this workspace."
      >
        <CodeBlock
          language="bash"
          title="Start a render"
          code={`curl ${API_BASE}/videos \\
  -H "Authorization: Bearer $BEAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "avatar_id": "av_nova",
    "voice_id": "vc_claire",
    "script": "Hi there — here is this week's update.",
    "aspect": "16:9"
  }'`}
        />
        <p className="text-fg-subtle mt-3 text-xs">
          Base URL <code className="font-mono">{API_BASE}</code>
          {isDemoMode && " · illustrative — the API gateway isn't connected in this build."}
        </p>
      </SettingsSection>

      <CreateKeyDialog
        key={createKey}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => invalidate(qk.apiKeys)}
      />

      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={revoking ? `Revoke “${revoking.name}”?` : ""}
        description="Requests using this key will start failing immediately. This can't be undone — you'd need to create a new key."
        confirmLabel="Revoke key"
        destructive
        loading={busy}
        onConfirm={async () => {
          if (!revoking) return;
          setBusy(true);
          try {
            await services.developer.revokeKey(revoking.id);
            await invalidate(qk.apiKeys);
            toast.success("Key revoked");
            setRevoking(null);
          } catch {
            toast.error("Couldn't revoke the key");
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}

function CreateKeyDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: () => void;
}) {
  const [name, setName] = React.useState("");
  const [scopes, setScopes] = React.useState<ApiScope[]>(["videos:read"]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError("Give the key a name you'll recognise later");
    if (!scopes.length) return setError("Choose at least one permission");
    setError(null);
    setBusy(true);
    try {
      const r = await services.developer.createKey({ name: name.trim(), scopes });
      setSecret(r.secret);
      onCreated();
    } catch {
      setError("Couldn't create the key. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && secret && !copied)
          toast.info("Key hidden", { description: "The full key can't be shown again." });
        onOpenChange(o);
      }}
      title={secret ? "Copy your new key" : "Create API key"}
      description={
        secret
          ? "This is the only time the full key is shown. Store it in your secrets manager."
          : "Grant only the permissions this integration needs."
      }
      footer={
        secret ? (
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-key" loading={busy} loadingText="Creating…">
              Create key
            </Button>
          </>
        )
      }
    >
      {secret ? (
        <div className="flex flex-col gap-3">
          <div className="border-line bg-surface-2 flex items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-3">
            <code
              className="min-w-0 flex-1 truncate font-mono text-[13px]"
              aria-label="New API key"
            >
              {secret}
            </code>
            <span onClickCapture={() => setCopied(true)}>
              <CopyButton value={secret} variant="secondary" size="sm" showLabel />
            </span>
          </div>
          {isDemoMode && (
            <p className="text-fg-subtle text-xs">
              Demo key — it won&apos;t authenticate against any API.
            </p>
          )}
        </div>
      ) : (
        <form id="create-key" onSubmit={submit} noValidate className="flex flex-col gap-5">
          <Field label="Name" hint="e.g. “LMS sync” or “Zapier”">
            {(a) => (
              <Input
                {...a}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                maxLength={60}
              />
            )}
          </Field>
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Permissions</legend>
            <div className="flex flex-col gap-2.5">
              {SCOPES.map((s) => (
                <label key={s.value} className="flex items-start gap-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={scopes.includes(s.value)}
                    onCheckedChange={(c) =>
                      setScopes((list) =>
                        c === true ? [...list, s.value] : list.filter((x) => x !== s.value),
                      )
                    }
                  />
                  <span>
                    <span className="block text-[13px] font-medium">
                      {s.label}{" "}
                      <code className="text-fg-subtle ml-1 font-mono text-[11px] font-normal">
                        {s.value}
                      </code>
                    </span>
                    <span className="text-fg-muted text-xs">{s.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-danger-fg text-xs">
              {error}
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}
