"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import {
  ArrowRight,
  AudioLines,
  BarChart3,
  Code2,
  Eye,
  FileCheck2,
  Fingerprint,
  Globe2,
  KeyRound,
  Lock,
  MessagesSquare,
  Mic,
  ScanFace,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion } from "@/components/ui/accordion";
import { AnimatedNumber } from "@/components/ui/display";
import { CodeBlock } from "@/components/ui/code-block";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Waveform } from "@/components/media/waveform";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";
import { NAV_LINKS } from "./nav";

function SectionHeading({ eyebrow, title, accent, body, center }: { eyebrow: string; title: string; accent?: string; body?: string; center?: boolean }) {
  return (
    <Reveal className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <p className="text-xs font-medium tracking-[0.14em] text-fg-subtle uppercase">{eyebrow}</p>
      <h2 className="mt-3 text-[2.25rem] leading-[1.08] font-semibold tracking-[-0.03em] text-balance md:text-display-sm">
        {title} {accent && <span className="font-serif font-normal text-fg-muted italic">{accent}</span>}
      </h2>
      {body && <p className="mt-4 text-[16px] leading-relaxed text-fg-muted text-pretty">{body}</p>}
    </Reveal>
  );
}

/* ------------------------------ How it works ------------------------------ */

const STEPS = [
  { icon: Wand2, title: "Choose your path", body: "Build a synthetic AI agent, or clone yourself into a digital twin. The choice sets the right consent and identity checks from step one." },
  { icon: ScanFace, title: "Capture and consent", body: "Upload a photo, a short video, or record live. Confirm you own the likeness, then pass a quick liveness check before anything is generated." },
  { icon: AudioLines, title: "Voice, script and knowledge", body: "Choose from a multilingual voice library or clone your own. Write the script — or, for live agents, connect the documents they should answer from." },
  { icon: Globe2, title: "Generate, review, publish", body: "Watch generation progress in real time, refine line by line, add subtitles or dub, then download, embed, or connect through the API." },
];

export function HowItWorks() {
  const ref = React.useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.75", "end 0.55"] });
  const scaleY = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section id="how" className="scroll-mt-20 border-y border-line bg-surface/40">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-24 md:grid-cols-[0.9fr_1.1fr] md:px-8 md:py-32">
        <div className="md:sticky md:top-28 md:self-start">
          <SectionHeading
            eyebrow="How it works"
            title="From idea to a published persona"
            accent="in four steps."
            body="A guided flow that keeps advanced settings out of the way until you need them — and lets you go back to any step without losing your work."
          />
          <Reveal delay={0.15}>
            <Button asChild className="mt-8" variant="secondary">
              <Link href="/sign-up">
                Try the guided flow <ArrowRight />
              </Link>
            </Button>
          </Reveal>
        </div>
        <div ref={ref} className="relative pl-12">
          <div className="absolute top-2 bottom-2 left-[15px] w-px bg-line" aria-hidden />
          <motion.div style={{ scaleY }} className="absolute top-2 bottom-2 left-[15px] w-px origin-top bg-fg" aria-hidden />
          <ol className="flex flex-col gap-14">
            {STEPS.map((s, i) => (
              <Reveal as="li" key={s.title} className="relative">
                <span className="absolute top-0 -left-12 flex size-[31px] items-center justify-center rounded-full border border-line bg-canvas font-mono text-xs text-fg">
                  {i + 1}
                </span>
                <div className="flex items-center gap-2.5 text-fg-muted">
                  <s.icon className="size-4" />
                  <span className="text-xs font-medium tracking-wider uppercase">Step {i + 1}</span>
                </div>
                <h3 className="mt-2 text-xl font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-fg-muted">{s.body}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Capabilities ------------------------------ */

const LANG_CHIPS = ["English", "Español", "Français", "Deutsch", "日本語", "العربية", "हिन्दी", "Português", "한국어", "Italiano", "Türkçe", "Kiswahili", "中文", "Polski", "Bahasa", "Tiếng Việt"];

export function Capabilities() {
  return (
    <section id="capabilities" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <SectionHeading eyebrow="Capabilities" title="Everything a digital human needs" accent="to do real work." center />
      <Stagger className="mt-14 grid gap-4 md:grid-cols-6">
        <StaggerItem className="md:col-span-4">
          <div className="group relative h-full overflow-hidden rounded-2xl border border-line bg-surface p-7 edge-highlight">
            <Globe2 className="size-5 text-fg-muted" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">120+ languages, one script</h3>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-fg-muted">
              Translate and dub any video, add subtitles, or let live agents switch languages mid-conversation.
            </p>
            <div className="mask-fade-x mt-7 flex flex-col gap-2 overflow-hidden">
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="flex w-max animate-marquee gap-2"
                  style={{ animationDuration: row ? "48s" : "36s", animationDirection: row ? "reverse" : "normal" }}
                >
                  {[...LANG_CHIPS, ...LANG_CHIPS].map((l, i) => (
                    <span key={i} className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[13px] whitespace-nowrap text-fg-muted">
                      {l}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="md:col-span-2">
          <div className="flex h-full flex-col rounded-2xl border border-line bg-surface p-7 edge-highlight">
            <Mic className="size-5 text-fg-muted" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">Voice cloning with consent</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">A 30–60 second sample, a recorded consent statement, and your voice is yours to use.</p>
            <div className="mt-auto pt-6">
              <Waveform seed={11} bars={32} playing className="h-10" barClassName="bg-ember/60" />
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="md:col-span-2">
          <div className="h-full rounded-2xl border border-line bg-surface p-7 edge-highlight">
            <FileCheck2 className="size-5 text-fg-muted" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">Grounded answers</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">Agents answer from your PDFs, docs and sites — and say “I’m not sure” instead of guessing.</p>
          </div>
        </StaggerItem>
        <StaggerItem className="md:col-span-2">
          <div className="h-full rounded-2xl border border-line bg-surface p-7 edge-highlight">
            <Code2 className="size-5 text-fg-muted" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">Embed anywhere</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">Drop a live agent onto any site with one snippet, or drive everything through REST and WebSocket APIs.</p>
          </div>
        </StaggerItem>
        <StaggerItem className="md:col-span-2">
          <div className="h-full rounded-2xl border border-line bg-surface p-7 edge-highlight">
            <BarChart3 className="size-5 text-fg-muted" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">Analytics built in</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">Views, watch time, conversations, satisfaction and credit usage — per video and per agent.</p>
          </div>
        </StaggerItem>
        <StaggerItem className="md:col-span-6">
          <div className="grid gap-6 rounded-2xl border border-line bg-surface p-7 edge-highlight md:grid-cols-[1fr_2fr] md:items-center">
            <div>
              <Lock className="size-5 text-fg-muted" />
              <h3 className="mt-4 text-lg font-semibold tracking-tight">Enterprise-grade by default</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">Security and governance controls for teams deploying digital humans at scale.</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                [KeyRound, "SSO & SCIM"],
                [Lock, "Encrypted secrets vault"],
                [Eye, "Audit logs"],
                [Globe2, "Regional data residency"],
              ].map(([Icon, label]) => {
                const I = Icon as typeof Lock;
                return (
                  <div key={label as string} className="rounded-xl border border-line bg-surface-2/60 p-3.5">
                    <I className="size-4 text-fg-muted" />
                    <p className="mt-2 text-[13px] font-medium">{label as string}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </StaggerItem>
      </Stagger>
    </section>
  );
}

/* ---------------------------------- Trust --------------------------------- */

export function Trust() {
  const principles = [
    { icon: UserCheck, title: "Verified consent", body: "Every custom likeness and cloned voice requires an explicit, recorded consent from the person shown." },
    { icon: Fingerprint, title: "Liveness checks", body: "Blink-and-turn detection confirms a real, present subject before a digital twin is created." },
    { icon: ShieldCheck, title: "Disclosure by default", body: "Published media carries an “AI-generated” disclosure and provenance metadata unless your policy says otherwise." },
    { icon: Trash2, title: "Revocable, deletable", body: "Withdraw consent at any time. Likeness, voice and derived models are deleted — not just hidden." },
  ];
  return (
    <section id="trust" className="scroll-mt-20 px-3 md:px-6">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl border border-line bg-surface">
        <div className="grid gap-12 p-8 md:p-14 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <SectionHeading eyebrow="Building Ethical AI" title="Consent is a feature," accent="not a footnote." body="BEAI was designed around the concerns people actually raise about likeness cloning. Safeguards sit in the product flow, where they can't be skipped." />
            <Stagger className="mt-10 grid gap-6 sm:grid-cols-2">
              {principles.map((p) => (
                <StaggerItem key={p.title}>
                  <p.icon className="size-5 text-ember" />
                  <h3 className="mt-3 text-[15px] font-semibold">{p.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-fg-muted">{p.body}</p>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
          <Reveal delay={0.15} className="flex items-center">
            <div className="w-full rounded-2xl border border-line bg-canvas p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium tracking-wider text-fg-subtle uppercase">Consent receipt</p>
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-fg">Valid</span>
              </div>
              <dl className="mt-4 flex flex-col divide-y divide-line text-[13px]">
                {[
                  ["Subject", "Alex Morgan (self)"],
                  ["Likeness source", "Live capture · 42 s"],
                  ["Liveness", "Passed — blink, turn left, turn right"],
                  ["Voice sample", "48 s · consent statement recorded"],
                  ["Permitted use", "Internal training & onboarding"],
                  ["Disclosure", "“AI-generated” label on"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-fg-subtle">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 font-mono text-[11px] text-fg-muted">
                <Fingerprint className="size-3.5" /> receipt · 7f3a-91c2-e4d0
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- Developers ------------------------------- */

const EMBED = `<script src="https://cdn.beai.studio/agents.js" defer></script>
<beai-agent
  agent-id="ag_nova"
  position="bottom-right"
  theme="auto">
</beai-agent>`;

const REST = `curl https://api.beai.studio/v1/generations \\
  -H "Authorization: Bearer $BEAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "avatar_id": "av_nova",
    "voice_id": "vc_claire",
    "script": "Welcome back — here is your weekly briefing.",
    "subtitles": true,
    "languages": ["en", "es", "ja"]
  }'`;

const WEBHOOK = `{
  "event": "generation.completed",
  "generation_id": "gen_8f2c1a",
  "project_id": "pr_weekly",
  "duration_sec": 96,
  "outputs": { "mp4": "…/weekly.mp4", "srt": "…/weekly.en.srt" }
}`;

export function Developers() {
  return (
    <section id="developers" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <div className="grid items-start gap-12 lg:grid-cols-[0.85fr_1.15fr]">
        <div>
          <SectionHeading eyebrow="Developers" title="A studio for creators." accent="An API for everyone else." body="Everything in the studio is available programmatically: generate videos, manage avatars, stream real-time agents and receive webhooks." />
          <Stagger className="mt-8 flex flex-col gap-4">
            {[
              [MessagesSquare, "Agents Embed SDK", "Real-time digital humans on any website."],
              [Code2, "REST + WebSocket API", "Sub-second responses through the API gateway."],
              [KeyRound, "Scoped API keys", "OAuth and per-project keys, stored in an encrypted vault."],
            ].map(([Icon, t, d]) => {
              const I = Icon as typeof Code2;
              return (
                <StaggerItem key={t as string} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface">
                    <I className="size-4 text-fg-muted" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">{t as string}</p>
                    <p className="text-sm text-fg-muted">{d as string}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>
        </div>
        <Reveal delay={0.1}>
          <Tabs
            variant="pill"
            items={[
              { value: "embed", label: "Embed" },
              { value: "rest", label: "REST" },
              { value: "webhook", label: "Webhook" },
            ]}
            listClassName="w-fit"
          >
            <div className="mt-4">
              <TabsContent value="embed">
                <CodeBlock code={EMBED} title="index.html" />
              </TabsContent>
              <TabsContent value="rest">
                <CodeBlock code={REST} title="Create a video" />
              </TabsContent>
              <TabsContent value="webhook">
                <CodeBlock code={WEBHOOK} title="POST /your-webhook" />
              </TabsContent>
            </div>
          </Tabs>
          <p className="mt-3 text-xs text-fg-subtle">Illustrative examples — endpoint names are finalised with the platform API release.</p>
        </Reveal>
      </div>
    </section>
  );
}

/* --------------------------------- Metrics -------------------------------- */

export function Metrics() {
  const m = [
    { value: 500, prefix: "<", suffix: " ms", label: "End-to-end conversational latency" },
    { value: 30, prefix: "≤", suffix: " ms", label: "Lip-sync alignment to speech" },
    { value: 200, prefix: "", suffix: "+ FPS", label: "Rendering pipeline throughput" },
    { value: 120, prefix: "", suffix: "+", label: "Languages for voice and dubbing" },
  ];
  return (
    <section className="border-y border-line">
      <div className="mx-auto max-w-6xl px-5 py-16 md:px-8">
        <p className="mb-10 text-center text-xs font-medium tracking-[0.14em] text-fg-subtle uppercase">Real-time by design · platform performance targets</p>
        <div className="grid grid-cols-2 gap-y-10 md:grid-cols-4">
          {m.map((x, i) => (
            <Reveal key={x.label} delay={i * 0.06} className="text-center">
              <p className="text-4xl font-semibold tracking-tight md:text-5xl">
                <span className="text-fg-subtle">{x.prefix}</span>
                <AnimatedNumber value={x.value} />
                <span className="text-2xl text-fg-muted md:text-3xl">{x.suffix}</span>
              </p>
              <p className="mx-auto mt-2 max-w-[12rem] text-[13px] text-fg-muted">{x.label}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------- FAQ ---------------------------------- */

const FAQ = [
  { q: "What's the difference between an AI agent and a digital twin?", a: "An AI agent is a synthetic persona built from a library avatar and voice — no real person is cloned. A digital twin is created from your own face and voice, so it requires your recorded consent and a liveness check before anything is generated." },
  { q: "Can I clone someone else's likeness?", a: "Only with their documented consent. Custom avatars require the person shown to confirm ownership and consent, and digital twins are restricted to the account holder after a liveness check." },
  { q: "How long does generation take?", a: "Most videos render in a few minutes depending on length. Express avatars are ready in under 30 minutes. You can leave the page — you'll get an in-app and email notification when it's done." },
  { q: "Where do agents get their answers?", a: "From the knowledge sources you connect: PDFs, documents and web pages. Retrieval settings let you control how much context is used and what the agent says when it can't find an answer." },
  { q: "Which languages are supported?", a: "Voices, subtitles and dubbing cover 120+ languages and regional accents. Live agents can respond in the language a visitor speaks." },
  { q: "Can I use my own language model?", a: "Yes — interactive agents can connect to a custom LLM through an OpenAI-compatible endpoint, configured per agent." },
  { q: "How is my data protected?", a: "API keys and OAuth credentials live in an encrypted secrets vault, media is delivered through a secured CDN, and you can delete likeness and voice data at any time." },
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <SectionHeading eyebrow="FAQ" title="Questions," accent="answered." body="Can't find what you need? Our team is happy to walk you through BEAI Studio." />
        <Reveal delay={0.1}>
          <Accordion items={FAQ} />
        </Reveal>
      </div>
    </section>
  );
}

/* ----------------------------------- CTA ---------------------------------- */

export function FinalCta() {
  return (
    <section className="px-3 pb-24 md:px-6">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-line bg-surface px-6 py-20 text-center md:py-28">
        <div className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-40" aria-hidden />
        <div className="relative">
          <h2 className="mx-auto max-w-2xl text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.035em] text-balance md:text-display-md">
            Your first digital human <span className="font-serif font-normal text-fg-muted italic">is minutes away.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-md text-[16px] text-fg-muted">Start free. Upgrade when your team is ready to publish at scale.</p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="xl">
              <Link href="/sign-up">
                Start creating <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="xl" variant="secondary">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* --------------------------------- Footer --------------------------------- */

export function Footer() {
  const cols = [
    { title: "Product", links: NAV_LINKS.slice(0, 2).concat([{ href: "#capabilities", label: "Capabilities" }, { href: "#pricing", label: "Pricing" }]) },
    { title: "Platform", links: [{ href: "/sign-in", label: "Digital humans" }, { href: "/sign-in", label: "AI video studio" }, { href: "/sign-in", label: "Interactive agents" }, { href: "/sign-in", label: "Analytics" }] },
    { title: "Developers", links: [{ href: "#developers", label: "API overview" }, { href: "#developers", label: "Embed SDK" }, { href: "#developers", label: "Webhooks" }] },
    { title: "Trust", links: [{ href: "#trust", label: "Responsible AI" }, { href: "#trust", label: "Consent & likeness" }, { href: "#capabilities", label: "Security" }, { href: "#faq", label: "Help center" }] },
  ];
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(4,1fr)] md:px-8">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-fg-muted">Agent and digital-twin creation, built on Building Ethical AI principles.</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-[13px] font-medium">{c.title}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[13px] text-fg-muted transition-colors hover:text-fg">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 border-t border-line px-5 py-6 text-xs text-fg-subtle sm:flex-row sm:items-center md:px-8">
        <p>© 2026 BEAI Studio. All rights reserved.</p>
        <p>Media on this page is illustrative. Avatars shown are placeholder renders.</p>
      </div>
    </footer>
  );
}
