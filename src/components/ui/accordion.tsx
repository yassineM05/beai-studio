"use client";

import { Accordion as AccordionPrimitive } from "radix-ui";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function Accordion({
  items,
  className,
}: {
  items: { q: string; a: React.ReactNode }[];
  className?: string;
}) {
  return (
    <AccordionPrimitive.Root type="single" collapsible className={cn("divide-y divide-line border-y border-line", className)}>
      {items.map((item, i) => (
        <AccordionPrimitive.Item key={i} value={String(i)} className="group/acc">
          <AccordionPrimitive.Header>
            <AccordionPrimitive.Trigger className="flex w-full items-center justify-between gap-6 py-5 text-left text-[15px] font-medium text-fg transition-colors hover:text-fg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt">
              {item.q}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line transition-[transform,background-color] duration-300 ease-out group-data-[state=open]/acc:rotate-45 group-data-[state=open]/acc:bg-surface-2">
                <Plus className="size-3.5" />
              </span>
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
            <div className="max-w-2xl pb-5 text-sm leading-relaxed text-fg-muted">{item.a}</div>
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}
