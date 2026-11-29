"use client";

import * as React from "react";
import { Checkbox as CheckboxPrimitive, Switch as SwitchPrimitive, Slider as SliderPrimitive, RadioGroup as RadioPrimitive } from "radix-ui";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/motion";

/* -------------------------------- Checkbox -------------------------------- */

export function Checkbox({
  className,
  tone = "cobalt",
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root> & { tone?: "cobalt" | "ember" }) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "peer group/check relative flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border border-line-strong bg-surface shadow-xs transition-colors duration-150",
        "hover:border-fg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        tone === "cobalt"
          ? "data-[state=checked]:border-cobalt data-[state=checked]:bg-cobalt"
          : "data-[state=checked]:border-ember data-[state=checked]:bg-ember",
        "disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator forceMount className="data-[state=unchecked]:opacity-0">
        <svg viewBox="0 0 12 12" className="size-3 text-white" fill="none" aria-hidden>
          <path
            d="M2.5 6.2 4.9 8.6 9.5 3.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="[stroke-dasharray:12] [stroke-dashoffset:12] transition-[stroke-dashoffset] duration-200 ease-out group-data-[state=checked]/check:[stroke-dashoffset:0]"
          />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/* --------------------------------- Switch --------------------------------- */

export function Switch({
  className,
  size = "md",
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & { size?: "sm" | "md" }) {
  const [checked, setChecked] = React.useState(props.defaultChecked ?? false);
  const isChecked = props.checked ?? checked;
  return (
    <SwitchPrimitive.Root
      {...props}
      onCheckedChange={(v) => {
        setChecked(v);
        props.onCheckedChange?.(v);
      }}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-colors duration-200",
        "bg-surface-3 data-[state=checked]:bg-cobalt",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50",
        size === "md" ? "h-[22px] w-[38px] p-[2px]" : "h-[18px] w-[30px] p-[2px]",
        className,
      )}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          layout
          transition={spring.snappy}
          className={cn(
            "block rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)]",
            size === "md" ? "size-4" : "size-3",
            isChecked ? "ml-auto" : "ml-0",
          )}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}

/* --------------------------------- Slider --------------------------------- */

export function Slider({
  className,
  tone = "cobalt",
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & { tone?: "cobalt" | "ember" | "fg" }) {
  return (
    <SliderPrimitive.Root
      className={cn("relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-50", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-surface-3">
        <SliderPrimitive.Range
          className={cn(
            "absolute h-full rounded-full",
            tone === "cobalt" ? "bg-cobalt" : tone === "ember" ? "bg-ember" : "bg-fg",
          )}
        />
      </SliderPrimitive.Track>
      {(props.value ?? props.defaultValue ?? [0]).map((_, i) => (
        <SliderPrimitive.Thumb
          key={i}
          className="block size-4 rounded-full border border-line-strong bg-white shadow-[0_1px_4px_rgb(0_0_0/0.22)] transition-[transform,box-shadow] duration-150 hover:scale-110 focus-visible:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cobalt/25 active:scale-95"
          aria-label={props["aria-label"]}
        />
      ))}
    </SliderPrimitive.Root>
  );
}

/* ------------------------------- Radio cards ------------------------------ */

export function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioPrimitive.Root>) {
  return <RadioPrimitive.Root className={cn("grid gap-2", className)} {...props} />;
}

export function RadioCard({
  value,
  title,
  description,
  icon,
  className,
}: {
  value: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <RadioPrimitive.Item
      value={value}
      className={cn(
        "group/radio flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150",
        "hover:border-line-strong data-[state=checked]:border-cobalt data-[state=checked]:bg-cobalt-soft/50 data-[state=checked]:shadow-[0_0_0_3px_var(--cobalt-soft)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt",
        className,
      )}
    >
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong transition-colors group-data-[state=checked]/radio:border-cobalt">
        <RadioPrimitive.Indicator asChild>
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={spring.snappy}
            className="size-2 rounded-full bg-cobalt"
          />
        </RadioPrimitive.Indicator>
      </span>
      {icon && <span className="mt-px text-fg-muted">{icon}</span>}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-fg">{title}</span>
        {description && <span className="text-xs leading-relaxed text-fg-muted">{description}</span>}
      </span>
    </RadioPrimitive.Item>
  );
}

/* ---------------------------------- Chips --------------------------------- */

export function Chip({
  selected,
  onClick,
  children,
  className,
  tone = "cobalt",
  icon,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  tone?: "cobalt" | "ember" | "fg";
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-all duration-150 active:scale-[0.97]",
        selected
          ? tone === "ember"
            ? "border-ember bg-ember-soft text-ember-fg"
            : tone === "fg"
              ? "border-inverse bg-inverse text-inverse-fg"
              : "border-cobalt bg-cobalt-soft text-cobalt-fg"
          : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt [&_svg]:size-3.5",
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}
