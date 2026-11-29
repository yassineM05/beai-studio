"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/tabs";
import { Reveal } from "@/components/motion/reveal";
import { cn } from "@/lib/utils";

type Billing = "monthly" | "annual";

const PLANS = [
  {
    name: "Starter",
    blurb: "Explore the studio and make your first videos.",
    monthly: 0,
    annual: 0,
    cta: "Start free",
    features: ["3 video minutes / month", "Library avatars and voices", "720p export with watermark", "1 interactive agent (test mode)"],
  },
  {
    name: "Pro",
    blurb: "For creators and teams publishing every week.",
    monthly: 49,
    annual: 39,
    cta: "Start 14-day trial",
    featured: true,
    features: ["10 video minutes / month", "Digital twin + voice cloning", "1080p and 4K export, no watermark", "Subtitles and dubbing in 120+ languages", "3 live agents with knowledge bases"],
  },
  {
    name: "Enterprise",
    blurb: "Governance, scale and dedicated support.",
    monthly: null,
    annual: null,
    cta: "Talk to us",
    features: ["Custom minutes and concurrent sessions", "SSO, SCIM and audit logs", "Custom LLM endpoints", "Regional data residency", "Dedicated success manager"],
  },
];

export function Pricing() {
  const [billing, setBilling] = React.useState<Billing>("annual");
  return (
    <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <Reveal className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-medium tracking-[0.14em] text-fg-subtle uppercase">Pricing</p>
        <h2 className="mt-3 text-[2.25rem] leading-[1.08] font-semibold tracking-[-0.03em] md:text-display-sm">
          Simple plans. <span className="font-serif font-normal text-fg-muted italic">Transparent credits.</span>
        </h2>
      </Reveal>
      <Reveal delay={0.08} className="mt-8 flex flex-col items-center gap-2">
        <SegmentedControl<Billing>
          aria-label="Billing period"
          value={billing}
          onChange={setBilling}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "annual", label: <>Annual <span className="text-success-fg">−20%</span></> },
          ]}
        />
      </Reveal>
      <div className="mt-12 grid gap-4 lg:grid-cols-3">
        {PLANS.map((p, i) => {
          const price = billing === "monthly" ? p.monthly : p.annual;
          return (
            <Reveal key={p.name} delay={i * 0.08}>
              <div
                className={cn(
                  "relative flex h-full flex-col rounded-2xl border p-7 transition-transform duration-300 hover:-translate-y-1",
                  p.featured ? "border-line-strong bg-surface shadow-xl" : "border-line bg-surface/60",
                )}
              >
                {p.featured && (
                  <span className="absolute -top-3 left-7 rounded-full bg-inverse px-2.5 py-1 text-[11px] font-medium text-inverse-fg">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-semibold">{p.name}</h3>
                <p className="mt-1 text-sm text-fg-muted">{p.blurb}</p>
                <div className="mt-6 flex h-14 items-end gap-1.5">
                  {price === null ? (
                    <span className="text-4xl font-semibold tracking-tight">Custom</span>
                  ) : (
                    <>
                      <span className="text-2xl font-medium text-fg-muted">$</span>
                      <span className="relative inline-flex overflow-hidden text-5xl font-semibold tracking-tight tabular">
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span
                            key={price}
                            initial={{ y: "100%", opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: "-100%", opacity: 0 }}
                            transition={{ type: "spring", stiffness: 380, damping: 30 }}
                          >
                            {price}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                      <span className="mb-1.5 text-sm text-fg-subtle">/ month{price > 0 && billing === "annual" ? ", billed yearly" : ""}</span>
                    </>
                  )}
                </div>
                <Button asChild variant={p.featured ? "primary" : "secondary"} size="lg" className="mt-6">
                  <Link href="/sign-up">{p.cta}</Link>
                </Button>
                <ul className="mt-7 flex flex-col gap-3 border-t border-line pt-6">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-sm text-fg-muted">
                      <Check className="mt-0.5 size-4 shrink-0 text-fg" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          );
        })}
      </div>
      <p className="mt-8 text-center text-xs text-fg-subtle">Indicative pricing for demonstration — final plans and credit rates will be confirmed at launch.</p>
    </section>
  );
}
