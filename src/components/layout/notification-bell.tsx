"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/overlay";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationDto } from "@/server/notifications";

type Feed = { unread: number; items: NotificationDto[] };

const TONE_DOT: Record<string, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  neutral: "bg-fg-subtle",
};

async function fetchFeed(): Promise<Feed> {
  const response = await fetch("/api/notifications", { cache: "no-store" });
  if (!response.ok) throw new Error("notifications");
  return (await response.json()) as Feed;
}

/** Bell with unread count; opening it marks everything as read. */
export function NotificationBell({ className, side = "right" }: { className?: string; side?: "right" | "bottom" }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: fetchFeed, refetchInterval: 30_000 });
  const unread = data?.unread ?? 0;

  const onOpenChange = async (open: boolean) => {
    if (!open || !unread) return;
    await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    await client.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={unread ? `Notifications (${unread} non lue${unread > 1 ? "s" : ""})` : "Notifications"}
          className={cn("relative", className)}
        >
          <Bell />
          {unread > 0 && (
            <span className="bg-ember text-inverse-fg absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent side={side} align="start" className="w-80">
        <div className="border-line border-b px-4 py-2.5 text-[13px] font-semibold">Notifications</div>
        {!data?.items.length ? (
          <p className="text-fg-muted px-4 py-6 text-center text-[13px]">Rien de nouveau.</p>
        ) : (
          <ul className="divide-line max-h-96 divide-y overflow-y-auto">
            {data.items.map((n) => {
              const body = (
                <div className="flex gap-2.5 px-4 py-3">
                  <span
                    aria-hidden
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE_DOT[n.tone] ?? TONE_DOT.neutral)}
                  />
                  <div className="min-w-0">
                    <div className={cn("text-[13px]", n.read ? "text-fg-muted" : "text-fg font-medium")}>{n.title}</div>
                    {n.body && <p className="text-fg-muted mt-0.5 line-clamp-3 text-xs whitespace-pre-line">{n.body}</p>}
                    <div className="text-fg-subtle mt-1 text-[11px]">{formatRelative(n.createdAt)}</div>
                  </div>
                </div>
              );
              return (
                <li key={n.id}>
                  {n.href ? (
                    <Link href={n.href} className="hover:bg-surface-2 block">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
