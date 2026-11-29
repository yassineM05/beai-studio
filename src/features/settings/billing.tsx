"use client";

import * as React from "react";
import { Check, Coins, Info, Receipt, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Progress, Skeleton } from "@/components/ui/display";
import { RadioCard, RadioGroup } from "@/components/ui/controls";
import { ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { useInvalidate, useInvoices, useUsage, qk } from "@/hooks/queries";
import { PLANS } from "@/mocks/seed";
import { isDemoMode, services, ServiceError } from "@/services";
import { useSessionStore } from "@/stores/session";
import { toast } from "@/stores/toast";
import { daysUntil, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PlanTier } from "@/types/domain";
import { SettingsSection } from "./shell";

const PACKS = [
  { credits: 500, price: 15 },
  { credits: 1500, price: 39, note: "Best for a training series" },
  { credits: 5000, price: 119, note: "Lowest price per credit" },
];

const PLAN_FEATURES: Record<PlanTier, string[]> = {
  starter: ["Stock avatars & voices", "720p renders", "1 live agent"],
  pro: [
    "Custom avatars & voice cloning",
    "1080p renders, no watermark",
    "5 live agents with knowledge bases",
  ],
  enterprise: [
    "Digital twins with consent workflow",
    "4K renders & priority queue",
    "Unlimited agents, SSO & audit log",
  ],
};

const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0 })}`;

export function BillingSettings() {
  const user = useSessionStore((s) => s.session?.user);
  const setSession = useSessionStore((s) => s.setSession);
  const { data: usage } = useUsage();
  const { data: invoices, isLoading: invoicesLoading } = useInvoices();
  const invalidate = useInvalidate();
  const [topUpOpen, setTopUpOpen] = React.useState(false);
  const [pack, setPack] = React.useState("1500");
  const [buying, setBuying] = React.useState(false);
  const [planTarget, setPlanTarget] = React.useState<PlanTier | null>(null);
  const [switching, setSwitching] = React.useState(false);
  const plan = user?.plan ?? "pro";
  const current = PLANS[plan];
  const tiers = Object.keys(PLANS) as PlanTier[];

  const buy = async () => {
    setBuying(true);
    try {
      const credits = Number(pack);
      await services.account.purchaseCredits(credits);
      await invalidate(qk.usage);
      setTopUpOpen(false);
      toast.success(`${formatNumber(credits)} credits added`, {
        description: isDemoMode ? "Demo — no payment was processed." : undefined,
      });
    } catch (e) {
      toast.error(e instanceof ServiceError ? e.message : "Purchase didn't complete");
    } finally {
      setBuying(false);
    }
  };

  const switchPlan = async () => {
    if (!planTarget) return;
    setSwitching(true);
    try {
      const r = await services.account.changePlan(planTarget);
      const s = useSessionStore.getState().session;
      if (s) setSession({ ...s, user: r.user });
      await invalidate(qk.usage, ["activity"]);
      toast.success(`You're on ${PLANS[planTarget].name}`, {
        description: isDemoMode ? "Demo — no payment was processed." : undefined,
      });
      setPlanTarget(null);
    } catch (e) {
      toast.error(e instanceof ServiceError ? e.message : "Plan change didn't complete");
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {isDemoMode && (
        <p className="border-warning/50 bg-warning-soft text-warning-fg flex items-start gap-2 rounded-xl border border-dashed px-4 py-3 text-[13px]">
          <Info className="mt-0.5 size-4 shrink-0" />
          Demo workspace — plan changes and credit purchases update this sample account only. No
          payment details are collected and nothing is charged.
        </p>
      )}

      <SettingsSection
        title="Current plan"
        description={`${current.blurb}`}
        aside={
          <Badge tone="cobalt">
            <Sparkles className="size-3" /> {current.name}
          </Badge>
        }
        footer={
          <Button size="sm" onClick={() => setTopUpOpen(true)}>
            <Coins /> Buy credits
          </Button>
        }
      >
        {usage ? (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-fg-muted">Credits</span>
                <span className="tabular">
                  <span className="font-semibold">{formatNumber(usage.creditsUsed)}</span>
                  <span className="text-fg-muted"> / {formatNumber(usage.creditsTotal)}</span>
                </span>
              </div>
              <Progress
                value={usage.creditsUsed / usage.creditsTotal}
                className="mt-2"
                label="Credits used"
                tone={usage.creditsUsed / usage.creditsTotal > 0.9 ? "warning" : "cobalt"}
              />
              <p className="text-fg-muted mt-2 text-xs">
                {formatNumber(Math.max(0, usage.creditsTotal - usage.creditsUsed))} left · renews{" "}
                {formatDate(usage.renewsAt, { month: "short", day: "numeric" })} (in{" "}
                {daysUntil(usage.renewsAt)} days)
              </p>
            </div>
            <div>
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-fg-muted">Premium render minutes</span>
                <span className="tabular">
                  <span className="font-semibold">{usage.minutesUsed}</span>
                  <span className="text-fg-muted"> / {usage.minutesTotal} min</span>
                </span>
              </div>
              <Progress
                value={usage.minutesUsed / usage.minutesTotal}
                className="mt-2"
                label="Premium minutes used"
                tone="ember"
              />
              <p className="text-fg-muted mt-2 text-xs">
                Studio-quality avatars draw from this allowance.
              </p>
            </div>
          </div>
        ) : (
          <Skeleton className="h-16" />
        )}
      </SettingsSection>

      <section aria-labelledby="plans-h">
        <h2 id="plans-h" className="mb-3 text-[15px] font-semibold tracking-tight">
          Plans
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {tiers.map((t) => {
            const p = PLANS[t];
            const on = t === plan;
            const upgrade = tiers.indexOf(t) > tiers.indexOf(plan);
            return (
              <div
                key={t}
                className={cn(
                  "bg-surface flex flex-col rounded-xl border p-5",
                  on ? "border-cobalt shadow-[0_0_0_3px_var(--cobalt-soft)]" : "border-line",
                )}
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold">{p.name}</p>
                  {on && (
                    <Badge tone="cobalt" size="sm">
                      Current
                    </Badge>
                  )}
                </div>
                <p className="mt-2">
                  <span className="tabular text-2xl font-semibold tracking-tight">
                    {money(p.price)}
                  </span>
                  <span className="text-fg-muted text-xs"> / month</span>
                </p>
                <p className="text-fg-muted mt-1 text-xs">
                  {formatNumber(p.credits)} credits · {p.minutes} premium min
                </p>
                <ul className="mt-4 flex flex-1 flex-col gap-2 text-[13px]">
                  {PLAN_FEATURES[t].map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="text-success mt-0.5 size-3.5 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-5"
                  variant={on ? "secondary" : upgrade ? "primary" : "secondary"}
                  size="sm"
                  disabled={on}
                  onClick={() => setPlanTarget(t)}
                >
                  {on ? "Your plan" : upgrade ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <SettingsSection
        title="Invoices"
        description="Receipts for your workspace subscription and credit packs."
      >
        {invoicesLoading ? (
          <Skeleton className="h-32" />
        ) : !invoices?.length ? (
          <p className="text-fg-muted text-[13px]">No invoices yet.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto md:-mx-6">
            <table className="w-full min-w-[520px] text-[13px]">
              <thead className="text-fg-muted text-xs">
                <tr className="border-line border-b">
                  <th scope="col" className="px-5 pb-2 text-left font-medium md:px-6">
                    Date
                  </th>
                  <th scope="col" className="px-3 pb-2 text-left font-medium">
                    Description
                  </th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-3 pb-2 text-left font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 pb-2 md:px-6">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-5 py-2.5 md:px-6">
                      {formatDate(inv.date, { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                    <td className="text-fg-muted px-3 py-2.5">{inv.description}</td>
                    <td className="tabular px-3 py-2.5 text-right">{money(inv.amount / 100)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={inv.status === "paid" ? "success" : "warning"} size="sm" dot>
                        {inv.status === "paid" ? "Paid" : "Open"}
                      </Badge>
                    </td>
                    <td className="px-5 py-2.5 text-right md:px-6">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          toast.info("Demo mode — no invoice file exists", {
                            description:
                              "Invoices are issued by the billing provider once it's connected.",
                          })
                        }
                      >
                        <Receipt /> PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsSection>

      <Dialog
        open={topUpOpen}
        onOpenChange={setTopUpOpen}
        title="Buy credits"
        description="Credits never expire while your plan is active. Renders cost 1 credit per 2 seconds; a live agent costs 25 to provision."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTopUpOpen(false)}>
              Cancel
            </Button>
            <Button onClick={buy} loading={buying} loadingText="Processing…">
              Add {formatNumber(Number(pack))} credits ·{" "}
              {money(PACKS.find((p) => String(p.credits) === pack)?.price ?? 0)}
            </Button>
          </>
        }
      >
        <RadioGroup value={pack} onValueChange={setPack} aria-label="Credit pack">
          {PACKS.map((p) => (
            <RadioCard
              key={p.credits}
              value={String(p.credits)}
              title={
                <span className="flex w-full items-center justify-between gap-4">
                  <span>{formatNumber(p.credits)} credits</span>
                  <span className="tabular">{money(p.price)}</span>
                </span>
              }
              description={p.note ?? `${money(p.price / (p.credits / 100))} per 100 credits`}
              className="[&>span:last-child]:flex-1"
            />
          ))}
        </RadioGroup>
        {isDemoMode && (
          <p className="text-fg-subtle mt-3 text-xs">
            Demo — no payment is processed and no card is charged.
          </p>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!planTarget}
        onOpenChange={(o) => !o && setPlanTarget(null)}
        title={planTarget ? `Switch to ${PLANS[planTarget].name}?` : ""}
        description={
          planTarget
            ? `Your monthly allowance becomes ${formatNumber(PLANS[planTarget].credits)} credits and ${PLANS[planTarget].minutes} premium minutes, starting today. ${isDemoMode ? "Demo — nothing is charged." : ""}`
            : undefined
        }
        confirmLabel={planTarget ? `Switch to ${PLANS[planTarget].name}` : "Confirm"}
        loading={switching}
        onConfirm={switchPlan}
      />
    </div>
  );
}
