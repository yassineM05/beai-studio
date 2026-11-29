"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Clapperboard,
  MoreHorizontal,
  Pencil,
  ScanFace,
  ShieldCheck,
  Trash2,
  Upload,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Progress, Skeleton } from "@/components/ui/display";
import { Chip } from "@/components/ui/controls";
import { Input, SearchInput } from "@/components/ui/input";
import {
  ConfirmDialog,
  Dialog,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Select,
  Sheet,
} from "@/components/ui/overlay";
import { Tabs } from "@/components/ui/tabs";
import { Portrait } from "@/components/media/portrait";
import { useAvatars, useVoiceMap } from "@/hooks/queries";
import { services } from "@/services";
import { toast } from "@/stores/toast";
import { formatDate, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Avatar } from "@/types/domain";
import { useWizard } from "@/features/create/store";
import { UploadAvatarForm } from "./upload-avatar";

type Scope = "all" | "stock" | "custom" | "twin";
type Sort = "recent" | "name" | "used";

export function AvatarLibrary() {
  const { data, isLoading } = useAvatars();
  const params = useSearchParams();
  const router = useRouter();
  const [scope, setScope] = React.useState<Scope>("all");
  const [style, setStyle] = React.useState<"all" | Avatar["style"]>("all");
  const [gender, setGender] = React.useState<"all" | Avatar["gender"]>("all");
  const [sort, setSort] = React.useState<Sort>("recent");
  const [q, setQ] = React.useState("");
  const [uploadOpen, setUploadOpen] = React.useState(params.get("upload") === "1");
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const all = data ?? [];
  const count = (s: Scope) => all.filter((a) => s === "all" || a.kind === s).length;
  const list = all
    .filter(
      (a) =>
        (scope === "all" || a.kind === scope) &&
        (style === "all" || a.style === style) &&
        (gender === "all" || a.gender === gender),
    )
    .filter((a) => !q || `${a.name} ${a.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "used"
          ? b.usedInProjects - a.usedInProjects
          : b.createdAt.localeCompare(a.createdAt),
    );
  const detail = all.find((a) => a.id === detailId);
  const filtered = !!q || style !== "all" || gender !== "all";

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Avatars</h1>
          <p className="text-fg-muted mt-1 text-sm">
            Stock presenters, your custom uploads and your digital twins.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="secondary">
            <Link href="/create?path=clone">
              <ScanFace /> Create my twin
            </Link>
          </Button>
          <Button onClick={() => setUploadOpen(true)}>
            <Upload /> Upload avatar
          </Button>
        </div>
      </div>

      <Tabs
        value={scope}
        onValueChange={(v) => setScope(v as Scope)}
        items={[
          { value: "all", label: "All", count: data ? count("all") : undefined },
          { value: "stock", label: "Stock", count: data ? count("stock") : undefined },
          { value: "custom", label: "Custom", count: data ? count("custom") : undefined },
          { value: "twin", label: "Digital twins", count: data ? count("twin") : undefined },
        ]}
      />

      <div className="mt-4 mb-5 flex flex-wrap items-center gap-2">
        <SearchInput
          value={q}
          onChange={setQ}
          placeholder="Search name or tag"
          className="w-full sm:w-64"
        />
        <div className="flex gap-1.5">
          {(["all", "photoreal", "illustrated"] as const).map((s) => (
            <Chip key={s} selected={style === s} onClick={() => setStyle(s)}>
              {s === "all" ? "Any style" : s[0].toUpperCase() + s.slice(1)}
            </Chip>
          ))}
        </div>
        <div className="w-full sm:w-36">
          <Select
            aria-label="Gender"
            size="sm"
            value={gender}
            onValueChange={(v) => setGender(v as typeof gender)}
            options={[
              { value: "all", label: "Any gender" },
              { value: "female", label: "Female" },
              { value: "male", label: "Male" },
              { value: "neutral", label: "Neutral" },
            ]}
          />
        </div>
        <div className="w-full sm:ml-auto sm:w-40">
          <Select
            aria-label="Sort"
            size="sm"
            value={sort}
            onValueChange={(v) => setSort(v as Sort)}
            options={[
              { value: "recent", label: "Newest first" },
              { value: "used", label: "Most used" },
              { value: "name", label: "Name A–Z" },
            ]}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={scope === "twin" ? <ScanFace /> : <UsersRound />}
          title={
            filtered
              ? "No avatars match your filters"
              : scope === "twin"
                ? "No digital twins yet"
                : scope === "custom"
                  ? "No custom avatars yet"
                  : "No avatars"
          }
          description={
            filtered
              ? "Try clearing a filter."
              : scope === "twin"
                ? "Create a consent-verified twin of yourself in about eight minutes."
                : "Upload a photo or short video to create one."
          }
          action={
            filtered ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setQ("");
                  setStyle("all");
                  setGender("all");
                }}
              >
                Clear filters
              </Button>
            ) : scope === "twin" ? (
              <Button asChild size="sm" variant="ember">
                <Link href="/create?path=clone">Create my twin</Link>
              </Button>
            ) : (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Upload /> Upload avatar
              </Button>
            )
          }
        />
      ) : (
        <motion.ul
          layout
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
        >
          <AnimatePresence mode="popLayout">
            {list.map((a, i) => (
              <AvatarCard key={a.id} avatar={a} index={i} onOpen={() => setDetailId(a.id)} />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      <Dialog
        open={uploadOpen}
        onOpenChange={(v) => {
          setUploadOpen(v);
          if (!v && params.get("upload")) router.replace("/avatars");
        }}
        title="Upload an avatar"
        description="A front-facing photo or a 30–60 second video works best."
        size="lg"
      >
        <UploadAvatarForm
          onUploaded={(a) => {
            setUploadOpen(false);
            setScope("custom");
            setDetailId(a.id);
            if (params.get("upload")) router.replace("/avatars");
          }}
        />
      </Dialog>

      <AvatarSheet avatar={detail} onOpenChange={(v) => !v && setDetailId(null)} />
    </div>
  );
}

function useAvatarActions(a: Avatar) {
  const router = useRouter();
  const qc = useQueryClient();
  const patchDraft = useWizard((s) => s.patchDraft);
  const setPath = useWizard((s) => s.setPath);
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [name, setName] = React.useState(a.name);
  const [busy, setBusy] = React.useState(false);
  const owned = a.kind !== "stock";

  const startPersona = () => {
    setPath(a.kind === "twin" ? "clone" : "agent");
    patchDraft({ avatarId: a.id, ...(a.defaultVoiceId ? { voiceId: a.defaultVoiceId } : {}) });
    if (a.kind === "twin")
      useWizard
        .getState()
        .patchCapture({
          method: "upload",
          avatarId: a.id,
          ownership: true,
          consent: true,
          liveness: "passed",
          fileName: a.name,
        });
    router.push(`/create?path=${a.kind === "twin" ? "clone" : "agent"}&step=voice`);
  };

  const rename = async () => {
    if (name.trim().length < 2) return;
    setBusy(true);
    await services.avatars.rename(a.id, name.trim());
    await qc.invalidateQueries({ queryKey: ["avatars"] });
    setBusy(false);
    setRenameOpen(false);
    toast.success("Avatar renamed");
  };

  const items = (
    <>
      <MenuItem
        icon={<Clapperboard />}
        disabled={a.status !== "ready"}
        onSelect={() => router.push(`/studio/new?avatar=${a.id}`)}
      >
        Use in a video
      </MenuItem>
      <MenuItem
        icon={a.kind === "twin" ? <ScanFace /> : <Bot />}
        disabled={a.status !== "ready"}
        onSelect={startPersona}
      >
        {a.kind === "twin" ? "Build persona from twin" : "Create agent with avatar"}
      </MenuItem>
      {owned && (
        <>
          <MenuSeparator />
          <MenuItem
            icon={<Pencil />}
            onSelect={() => {
              setName(a.name);
              setRenameOpen(true);
            }}
          >
            Rename
          </MenuItem>
          <MenuItem icon={<Trash2 />} destructive onSelect={() => setDeleteOpen(true)}>
            {a.kind === "twin" ? "Revoke & delete" : "Delete"}
          </MenuItem>
        </>
      )}
    </>
  );

  const dialogs = (
    <>
      <Dialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Rename avatar"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button onClick={rename} loading={busy} disabled={name.trim().length < 2}>
              Save
            </Button>
          </>
        }
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Avatar name"
          autoFocus
          onKeyDown={(e) => e.key === "Enter" && void rename()}
        />
      </Dialog>
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={a.kind === "twin" ? `Revoke consent and delete “${a.name}”?` : `Delete “${a.name}”?`}
        description={
          a.kind === "twin"
            ? "Your twin is disabled immediately. Source media and derived models are scheduled for erasure. Published videos keep playing until you unpublish them."
            : `It's used in ${pluralize(a.usedInProjects, "project")}. Existing renders keep working; you can't create new ones with it.`
        }
        confirmLabel={a.kind === "twin" ? "Revoke & delete" : "Delete avatar"}
        destructive
        loading={busy}
        onConfirm={async () => {
          setBusy(true);
          await services.avatars.remove(a.id);
          await qc.invalidateQueries({ queryKey: ["avatars"] });
          setBusy(false);
          setDeleteOpen(false);
          toast.success(a.kind === "twin" ? "Twin revoked and deleted" : "Avatar deleted");
        }}
      />
    </>
  );

  return { items, dialogs, startPersona };
}

function AvatarCard({
  avatar: a,
  index,
  onOpen,
}: {
  avatar: Avatar;
  index: number;
  onOpen: () => void;
}) {
  const { items, dialogs } = useAvatarActions(a);
  const processing = a.status === "processing";
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.35, delay: Math.min(index, 10) * 0.03 }}
      className="group border-line bg-surface hover:border-line-strong relative overflow-hidden rounded-xl border transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <button
        type="button"
        onClick={onOpen}
        className="focus-visible:outline-cobalt block w-full text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
        aria-label={`View ${a.name}`}
      >
        <div className="relative aspect-[4/5] overflow-hidden">
          <Portrait
            spec={a.portrait}
            style={a.style}
            processing={processing}
            className="size-full transition-transform duration-500 group-hover:scale-[1.04]"
          />
          <div className="absolute top-2.5 left-2.5 flex gap-1">
            {a.kind === "twin" && (
              <Badge tone="ember" size="sm" onMedia>
                <ScanFace className="size-3" /> Twin
              </Badge>
            )}
            {a.kind === "custom" && (
              <Badge tone="cobalt" size="sm" onMedia>
                Custom
              </Badge>
            )}
          </div>
          {processing && (
            <div className="absolute inset-x-2.5 bottom-2.5 rounded-lg bg-black/55 p-2 text-white backdrop-blur">
              <p className="mb-1.5 text-[11px]">
                Preparing · {Math.round((a.progress ?? 0) * 100)}%
              </p>
              <Progress
                value={a.progress ?? 0}
                size="xs"
                className="bg-white/25 [&>div]:bg-white"
                label={`${a.name} processing`}
              />
            </div>
          )}
        </div>
        <div className="p-3 pr-10">
          <p className="truncate text-[13.5px] font-medium">{a.name}</p>
          <p className="text-fg-subtle truncate text-xs capitalize">
            {a.style} · {a.quality}
          </p>
        </div>
      </button>
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Actions for ${a.name}`}
            className="absolute right-2 bottom-3"
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>{items}</MenuContent>
      </Menu>
      {dialogs}
    </motion.li>
  );
}

function AvatarSheet({
  avatar,
  onOpenChange,
}: {
  avatar?: Avatar;
  onOpenChange: (v: boolean) => void;
}) {
  // Keep the last avatar rendered while the sheet animates closed.
  const [shown, setShown] = React.useState(avatar);
  if (avatar && avatar !== shown) setShown(avatar);
  const a = avatar ?? shown;
  return (
    <Sheet
      open={!!avatar}
      onOpenChange={onOpenChange}
      title={a?.name ?? "Avatar"}
      description={
        a
          ? `${a.kind === "stock" ? "Stock" : a.kind === "twin" ? "Digital twin" : "Custom"} avatar`
          : undefined
      }
    >
      {a && <AvatarDetail avatar={a} />}
    </Sheet>
  );
}

function AvatarDetail({ avatar: a }: { avatar: Avatar }) {
  const voices = useVoiceMap();
  const { items, dialogs, startPersona } = useAvatarActions(a);
  const voice = a.defaultVoiceId ? voices.get(a.defaultVoiceId) : undefined;
  const ready = a.status === "ready";
  return (
    <div className="flex flex-col gap-5">
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl">
        <Portrait
          spec={a.portrait}
          style={a.style}
          processing={!ready}
          speaking={ready}
          className="size-full"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          asChild
          disabled={!ready}
          className={cn(!ready && "pointer-events-none opacity-50")}
        >
          <Link href={`/studio/new?avatar=${a.id}`}>
            <Clapperboard /> Use in video
          </Link>
        </Button>
        <Button
          variant={a.kind === "twin" ? "ember" : "accent"}
          disabled={!ready}
          onClick={startPersona}
        >
          {a.kind === "twin" ? <ScanFace /> : <Bot />}{" "}
          {a.kind === "twin" ? "Build persona" : "Create agent"}
        </Button>
      </div>
      <dl className="border-line grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border p-4 text-[13px]">
        {[
          ["Style", a.style],
          ["Quality", a.quality],
          ["Gender", a.gender],
          ["Used in", pluralize(a.usedInProjects, "project")],
          ["Default voice", voice ? `${voice.name} · ${voice.accent}` : "—"],
          ["Added", formatDate(a.createdAt)],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-fg-subtle text-xs">{k}</dt>
            <dd className="truncate capitalize">{v}</dd>
          </div>
        ))}
      </dl>
      {a.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {a.tags.map((t) => (
            <Badge key={t} size="sm">
              {t}
            </Badge>
          ))}
        </div>
      )}
      {a.kind === "twin" && (
        <div className="border-ember/35 bg-ember-soft/40 rounded-xl border p-4">
          <p className="flex items-center gap-1.5 text-[13px] font-medium">
            <ShieldCheck className="text-ember size-4" /> Consent on file
          </p>
          <p className="text-fg-muted mt-1 text-xs">
            Ownership confirmed, consent recorded and liveness verified on {formatDate(a.createdAt)}
            . Only you can use this twin.
          </p>
        </div>
      )}
      {a.kind !== "stock" && (
        <div className="flex justify-end">
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="sm">
                <MoreHorizontal /> More
              </Button>
            </MenuTrigger>
            <MenuContent>{items}</MenuContent>
          </Menu>
        </div>
      )}
      {dialogs}
    </div>
  );
}
