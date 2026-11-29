"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/motion";

export interface TabItem {
  value: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
  disabled?: boolean;
}

/**
 * Tabs with a shared-layout indicator that glides between triggers.
 * `underline` for page-level navigation, `pill` for in-card switching.
 */
export function Tabs({
  value,
  defaultValue,
  onValueChange,
  items,
  variant = "underline",
  className,
  listClassName,
  children,
  size = "md",
  fullWidth,
}: {
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  items: TabItem[];
  variant?: "underline" | "pill";
  className?: string;
  listClassName?: string;
  children?: React.ReactNode;
  size?: "sm" | "md";
  fullWidth?: boolean;
}) {
  const [internal, setInternal] = React.useState(defaultValue ?? items[0]?.value);
  const active = value ?? internal;
  const layoutId = React.useId();

  return (
    <TabsPrimitive.Root
      value={active}
      onValueChange={(v) => {
        setInternal(v);
        onValueChange?.(v);
      }}
      className={className}
    >
      <TabsPrimitive.List
        className={cn(
          "relative flex items-center",
          variant === "underline" && "gap-1 overflow-x-auto border-b border-line scrollbar-none",
          variant === "pill" && "gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5",
          fullWidth && "w-full",
          listClassName,
        )}
      >
        {items.map((item) => {
          const isActive = item.value === active;
          return (
            <TabsPrimitive.Trigger
              key={item.value}
              value={item.value}
              disabled={item.disabled}
              className={cn(
                "relative inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap outline-none transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt disabled:opacity-40 [&_svg]:size-4",
                variant === "underline" && cn("px-2.5 pb-2.5 pt-1", size === "sm" ? "text-[13px]" : "text-sm"),
                variant === "pill" && cn("rounded-md px-3", size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]"),
                fullWidth && "flex-1",
                isActive ? "text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              {isActive && variant === "pill" && (
                <motion.span
                  layoutId={`pill-${layoutId}`}
                  transition={spring.snappy}
                  className="absolute inset-0 rounded-md border border-line bg-surface shadow-xs"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {item.icon}
                {item.label}
                {item.count !== undefined && (
                  <span
                    className={cn(
                      "tabular rounded-full px-1.5 text-[11px] leading-[18px] transition-colors",
                      isActive ? "bg-inverse text-inverse-fg" : "bg-surface-3 text-fg-muted",
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </span>
              {isActive && variant === "underline" && (
                <motion.span
                  layoutId={`ul-${layoutId}`}
                  transition={spring.snappy}
                  className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-fg"
                />
              )}
            </TabsPrimitive.Trigger>
          );
        })}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}

export function TabsContent({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TabsPrimitive.Content value={value} className={cn("outline-none", className)} asChild>
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </TabsPrimitive.Content>
  );
}

/** Compact single-choice control (e.g. Grid / List, 7d / 30d / 90d). */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
  "aria-label": ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode; title?: string }[];
  className?: string;
  size?: "sm" | "md";
  "aria-label"?: string;
}) {
  const layoutId = React.useId();
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors duration-150 [&_svg]:size-4",
              size === "md" ? "h-8 px-3 text-[13px]" : "h-7 px-2.5 text-xs",
              active ? "text-fg" : "text-fg-muted hover:text-fg",
              "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${layoutId}`}
                transition={spring.snappy}
                className="absolute inset-0 rounded-md border border-line bg-surface shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
