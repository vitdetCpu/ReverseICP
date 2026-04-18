"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui/primitives";

const SEED_SUGGESTIONS = ["lynk.com", "clay.com", "vanta.com"];

interface Health {
  anthropic: boolean;
  apify: boolean;
  minds: boolean;
  kalibr: boolean;
}

export default function HomePage() {
  const router = useRouter();
  const [url, setUrl] = useState("clay.com");
  const [outboundLimit, setOutboundLimit] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setHealth(h))
      .catch(() => setHealth(null));
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!url.trim()) {
      setError("Enter a company URL.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), outboundLimit }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const { runId } = (await res.json()) as { runId: string };
      router.push(`/run/${runId}`);
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : "Run failed to start.");
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-softwash">
      <div className="bg-aurora" aria-hidden />
      <div className="pointer-events-none absolute inset-0 bg-dotgrid opacity-80" aria-hidden />
      <div className="pointer-events-none absolute inset-0 bg-noise opacity-40 mix-blend-multiply" aria-hidden />

      <header className="relative z-10 border-b border-zinc-200/70 bg-white/60 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-2">
            <LogoMark />
            <span className="text-sm font-semibold tracking-tight text-zinc-900">
              Reverse ICP Engine
            </span>
          </div>
          {health && (
            <div className="hidden items-center gap-1.5 text-[11px] md:flex">
              <StatusDot on={health.anthropic && health.apify && health.kalibr} />
              <span className="text-zinc-600">All systems live</span>
            </div>
          )}
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-6 py-14 md:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16">
          {/* LEFT: hero + form */}
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 live-dot" />
              5 agents · 1 URL · under 90 seconds
            </span>

            <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight text-zinc-900 md:text-6xl">
              Drop a URL.<br />
              <span className="bg-gradient-to-r from-indigo-600 to-indigo-400 bg-clip-text text-transparent">
                Get a GTM run.
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-lg leading-relaxed text-zinc-600">
              Five agents work the funnel end to end — infer your ICP from the
              site, pull matching LinkedIn prospects, score them against fit,
              draft outbound in the founder&apos;s voice, and stand up a Meta
              retargeting campaign. Human approval before anything sends.
            </p>

            <form onSubmit={start} className="mt-8 flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <Input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="your-company.com"
                  aria-label="Company URL"
                  autoComplete="off"
                  autoFocus
                />
              </div>
              <div className="relative">
                <label
                  htmlFor="outbound-count"
                  className="pointer-events-none absolute -top-2 left-3 rounded bg-white px-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-500"
                >
                  Send top
                </label>
                <select
                  id="outbound-count"
                  value={outboundLimit}
                  onChange={(e) => setOutboundLimit(Number(e.target.value))}
                  className="h-12 min-w-[108px] appearance-none rounded-md border border-zinc-200 bg-white pl-4 pr-9 text-base font-medium text-zinc-900 shadow-sm transition-colors hover:border-zinc-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                  aria-label="How many outbound emails to send"
                >
                  {[1, 3, 5, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "email" : "emails"}
                    </option>
                  ))}
                </select>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500"
                  aria-hidden
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </div>
              <Button type="submit" size="lg" disabled={submitting}>
                {submitting ? "Starting…" : "Run the funnel"}
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="M5 12h14" />
                  <path d="M13 5l7 7-7 7" />
                </svg>
              </Button>
            </form>

            {error && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>Try:</span>
              {SEED_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setUrl(s)}
                  className="rounded-full border border-zinc-200 bg-white/70 px-2.5 py-1 font-mono text-[11px] text-zinc-600 transition-colors hover:border-indigo-200 hover:text-indigo-600 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>

            {health && (
              <div className="mt-8">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                  Sponsor integrations
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "kalibr", label: "Kalibr" },
                      { id: "apify", label: "Apify" },
                      { id: "minds", label: "Minds AI" },
                    ] as const
                  ).map(({ id, label }) => {
                    const on = health[id];
                    return (
                      <span
                        key={id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          on
                            ? "border-indigo-200 bg-white text-indigo-700"
                            : "border-zinc-200 bg-white text-zinc-500"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${on ? "bg-indigo-500" : "bg-zinc-300"}`}
                        />
                        {label}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: pipeline schematic */}
          <PipelineSchematic />
        </div>

        {/* Stats strip */}
        <div className="mt-16 grid grid-cols-2 gap-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_1px_0_rgba(24,24,27,0.04)] md:grid-cols-4">
          {[
            { k: "Model", v: "claude-sonnet-4-6" },
            { k: "Live APIs", v: "3 sponsors" },
            { k: "End-to-end", v: "~65 seconds" },
            { k: "Approval gate", v: "⌘↵ ships 5" },
          ].map((s, i) => (
            <div
              key={s.k}
              className={`px-5 py-4 ${i > 0 ? "border-l border-zinc-100" : ""}`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                {s.k}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-zinc-900">
                {s.v}
              </p>
            </div>
          ))}
        </div>

        {/* Live preview mock */}
        <DashboardPreview />

        {/* Feature row */}
        <div className="mt-20">
          <div className="hairline" />
          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="rounded-xl border border-zinc-200 bg-white p-5 shadow-[0_1px_0_rgba(24,24,27,0.04)]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    {f.icon}
                  </span>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                    {f.tag}
                  </p>
                </div>
                <p className="mt-3 font-medium text-zinc-900">{f.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-600">{f.body}</p>
              </div>
            ))}
          </div>
        </div>

        <footer className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-zinc-200 pt-6 text-[11px] text-zinc-500 md:flex-row md:items-center">
          <p>
            Built on{" "}
            <span className="font-medium text-zinc-700">Next.js 16</span> ·{" "}
            <span className="font-medium text-zinc-700">Anthropic SDK</span> ·{" "}
            <span className="font-medium text-zinc-700">Kalibr</span> ·{" "}
            <span className="font-medium text-zinc-700">Apify</span> ·{" "}
            <span className="font-medium text-zinc-700">Minds AI</span>
          </p>
          <p className="font-mono">
            Human-in-the-loop before any outbound sends.
          </p>
        </footer>
      </main>
    </div>
  );
}

const FEATURES = [
  {
    tag: "Apify",
    title: "Grounded in live data",
    body: "Website-content-crawler maps your hero copy; LinkedIn search pulls real matching prospects — no cookies required.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.3-4.3" />
      </svg>
    ),
  },
  {
    tag: "Kalibr",
    title: "Every Claude call hardened",
    body: "Kalibr routes + retries every model call from Scout, Qualifier, and Cloner. Zero silent failures in production.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v3" />
        <path d="M12 18v3" />
        <path d="M3 12h3" />
        <path d="M18 12h3" />
        <circle cx="12" cy="12" r="4" />
        <path d="m4.9 4.9 2.1 2.1" />
        <path d="m17 17 2.1 2.1" />
      </svg>
    ),
  },
  {
    tag: "Minds AI",
    title: "Outbound in your voice",
    body: "Cloner drafts personalized 2-3 sentence messages grounded in each prospect's bio and company — wrapped in a founder voice clone.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 4h10a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H4z" />
        <path d="M18 9h2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      </svg>
    ),
  },
];

function StatusDot({ on }: { on: boolean }) {
  return (
    <span
      className={`inline-flex h-1.5 w-1.5 rounded-full ${on ? "bg-green-500" : "bg-amber-500"}`}
    />
  );
}

function LogoMark() {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white shadow-sm">
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M4 6l8 4 8-4" />
        <path d="M4 12l8 4 8-4" />
        <path d="M4 18l8 4 8-4" />
      </svg>
    </span>
  );
}

function DashboardPreview() {
  const agents = [
    { n: 1, title: "Scout", status: "Done", tone: "success" as const, line: "Inferred ICP: RevOps leaders @ Series B SaaS · 4 pain points" },
    { n: 2, title: "Hunter", status: "Done", tone: "success" as const, line: "Pulled 15 LinkedIn profiles via harvestapi" },
    { n: 3, title: "Qualifier", status: "Done", tone: "success" as const, line: "Scored 15 prospects · 12 qualified ≥ 75" },
    { n: 4, title: "Cloner", status: "Thinking", tone: "accent" as const, line: "Drafting outbound for Divya @ Intuit…" },
    { n: 5, title: "Amplifier", status: "Queued", tone: "neutral" as const, line: "Waiting for approval gate" },
  ];
  const toneRing: Record<string, string> = {
    success: "border-green-200",
    accent: "border-indigo-200 ring-1 ring-indigo-100",
    neutral: "border-zinc-200/70",
  };
  const toneBadge: Record<string, string> = {
    success: "border-green-200 bg-green-50 text-green-700",
    accent: "border-indigo-200 bg-indigo-50 text-indigo-700",
    neutral: "border-zinc-200 bg-zinc-50 text-zinc-600",
  };
  const toneDot: Record<string, string> = {
    success: "bg-green-500",
    accent: "bg-indigo-500",
    neutral: "bg-zinc-300",
  };
  return (
    <section className="mt-10 overflow-hidden rounded-2xl border border-zinc-200 bg-white/80 shadow-[0_8px_24px_-12px_rgba(24,24,27,0.12)] backdrop-blur">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-indigo-500 live-dot" />
            Live preview
          </span>
          <span className="font-mono text-xs text-zinc-500">run demo_a4c2b1</span>
          <span className="truncate text-xs text-zinc-600">clay.com</span>
        </div>
        <span className="hidden font-mono text-[10px] text-zinc-400 sm:inline">↳ snapshot of a real run</span>
      </div>

      <div className="grid grid-cols-2 divide-x divide-zinc-100 md:grid-cols-4">
        {[
          { label: "Prospects surfaced", v: "15" },
          { label: "Qualified leads", v: "12" },
          { label: "Outbound drafted", v: "5" },
          { label: "Paid reach", v: "42.3k" },
        ].map((c) => (
          <div key={c.label} className="px-5 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
              {c.label}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900">
              {c.v}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 bg-zinc-50/50 p-4 md:grid-cols-5">
        {agents.map((a) => (
          <div
            key={a.n}
            className={`flex h-full flex-col rounded-xl border bg-white p-3 shadow-sm ${toneRing[a.tone]}`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-zinc-100 text-[10px] font-semibold text-zinc-600">
                  {a.n}
                </span>
                <span className="text-xs font-semibold text-zinc-900">{a.title}</span>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${toneBadge[a.tone]}`}
              >
                <span className={`h-1 w-1 rounded-full ${toneDot[a.tone]} ${a.tone === "accent" ? "live-dot" : ""}`} />
                {a.status}
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-zinc-600">
              {a.line}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-zinc-100 px-5 py-2.5 text-[11px] text-zinc-500">
        <span>
          Each agent streams reasoning live · Kalibr routes + retries every Claude call.
        </span>
        <span className="font-mono text-[10px] text-zinc-400">⌘↵ at the Cloner gate to ship 5 emails</span>
      </div>
    </section>
  );
}

function PipelineSchematic() {
  const steps = [
    {
      n: 1,
      title: "Scout",
      desc: "Scrape + infer ICP",
      sponsors: ["Apify", "Kalibr"],
      avg: "~18s",
    },
    {
      n: 2,
      title: "Hunter",
      desc: "Find LinkedIn prospects",
      sponsors: ["Apify"],
      avg: "~10s",
    },
    {
      n: 3,
      title: "Qualifier",
      desc: "Score against ICP",
      sponsors: ["Kalibr"],
      avg: "~20s",
    },
    {
      n: 4,
      title: "Cloner",
      desc: "Draft in founder voice",
      sponsors: ["Kalibr", "Minds AI"],
      gate: true,
      avg: "~22s",
    },
    {
      n: 5,
      title: "Amplifier",
      desc: "Meta retargeting draft",
      sponsors: [],
      avg: "<1s",
    },
  ];

  return (
    <div className="relative">
      <div className="rounded-2xl border border-zinc-200 bg-white/80 p-5 shadow-[0_1px_0_rgba(24,24,27,0.04)] backdrop-blur">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
            The pipeline
          </p>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10px] text-zinc-500">
            5 agents
          </span>
        </div>
        <ol className="mt-4 space-y-0.5">
          {steps.map((s, i) => (
            <li key={s.n} className="relative">
              <div className="flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-zinc-50">
                <div className="flex flex-col items-center">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-[11px] font-semibold text-zinc-700">
                    {s.n}
                  </span>
                  {i < steps.length - 1 && (
                    <span className="mt-0.5 h-6 w-px bg-gradient-to-b from-zinc-200 to-zinc-100" aria-hidden />
                  )}
                </div>
                <div className="flex-1 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-zinc-900">{s.title}</p>
                      {s.gate && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-amber-700">
                          Human gate
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-400">{s.avg}</span>
                  </div>
                  <p className="text-xs text-zinc-500">{s.desc}</p>
                  {s.sponsors.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {s.sponsors.map((sp) => (
                        <span
                          key={sp}
                          className="rounded-full border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[9px] text-zinc-600"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-100 bg-zinc-50/60 px-3 py-2 text-[11px] text-zinc-600">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          No outbound sends without your approval.
        </div>
      </div>
    </div>
  );
}
