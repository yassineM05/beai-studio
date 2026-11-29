"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { cn, copyToClipboard } from "@/lib/utils";
import { toast } from "@/stores/toast";
import { Button } from "./button";

export function CopyButton({
  value,
  label = "Copy",
  className,
  size = "icon-sm",
  variant = "ghost",
  showLabel,
}: {
  value: string;
  label?: string;
  className?: string;
  size?: "icon-sm" | "icon-xs" | "sm" | "xs";
  variant?: "ghost" | "secondary";
  showLabel?: boolean;
}) {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      aria-label={copied ? "Copied" : label}
      onClick={async (e) => {
        e.stopPropagation();
        const ok = await copyToClipboard(value);
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } else toast.error("Couldn't access the clipboard", { description: "Select the text and copy it manually." });
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? "ok" : "copy"}
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.5, opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="inline-flex items-center gap-1.5"
        >
          {copied ? <Check className="text-success" /> : <Copy />}
          {showLabel && (copied ? "Copied" : label)}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

export function CodeBlock({
  code,
  language,
  className,
  title,
}: {
  code: string;
  language?: string;
  className?: string;
  title?: string;
}) {
  return (
    <div className={cn("group/code overflow-hidden rounded-xl border border-line bg-[#0E1014] text-[#D7DAE0]", className)}>
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2">
        <span className="font-mono text-[11px] text-white/45">{title ?? language}</span>
        <CopyButton value={code} className="text-white/60 hover:bg-white/10 hover:text-white" size="icon-xs" />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
