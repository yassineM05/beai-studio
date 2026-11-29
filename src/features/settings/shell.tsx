"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { SETTINGS_TABS } from "./config";

export function SettingsNav() {
  const pathname = usePathname();
  const active = pathname.split("/")[2] ?? "profile";
  return (
    <nav
      aria-label="Settings"
      className="-mx-4 scrollbar-none overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0"
    >
      <ul className="flex gap-1 md:flex-col">
        {SETTINGS_TABS.map((t) => {
          const on = t.id === active;
          return (
            <li key={t.id} className="shrink-0">
              <Link
                ref={
                  on
                    ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" })
                    : undefined
                }
                href={`/settings/${t.id}`}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13.5px] font-medium transition-colors",
                  on ? "text-fg" : "text-fg-muted hover:bg-surface-2/70 hover:text-fg",
                  "focus-visible:outline-cobalt focus-visible:outline-2 focus-visible:outline-offset-[-2px]",
                )}
              >
                {on && (
                  <motion.span
                    layoutId="settings-nav"
                    transition={spring.snappy}
                    className="border-line bg-surface absolute inset-0 rounded-lg border shadow-xs"
                  />
                )}
                <t.icon className="relative size-4" />
                <span className="relative whitespace-nowrap">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** A settings card: title + description, body, and an optional footer action row. */
export function SettingsSection({
  title,
  description,
  children,
  footer,
  className,
  aside,
  tone,
}: {
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  aside?: React.ReactNode;
  tone?: "danger";
}) {
  const id = React.useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "bg-surface overflow-hidden rounded-xl border",
        tone === "danger" ? "border-danger/30" : "border-line",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-0 md:p-6 md:pb-0">
        <div className="min-w-0">
          <h2 id={id} className="text-[15px] font-semibold tracking-tight">
            {title}
          </h2>
          {description && (
            <p className="text-fg-muted mt-1 max-w-xl text-[13px] leading-relaxed">{description}</p>
          )}
        </div>
        {aside}
      </div>
      <div className="p-5 md:p-6">{children}</div>
      {footer && (
        <div className="border-line bg-surface-2/50 flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3 md:px-6">
          {footer}
        </div>
      )}
    </section>
  );
}
