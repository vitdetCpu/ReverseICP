"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AgentCard } from "@/components/AgentCard";
import { FunnelDashboard, type FunnelNumbers } from "@/components/FunnelDashboard";
import { ProspectTable } from "@/components/ProspectTable";
import { GuardrailPanel } from "@/components/GuardrailPanel";
import { Badge, Button, Dot } from "@/components/ui/primitives";
import {
  AGENT_ORDER,
  type AgentId,
  type AgentStatus,
  type Campaign,
  type OutboundMessage,
  type RunEvent,
  type ScoredProspect,
  type SponsorCall,
} from "@/lib/types";

interface AgentStateEntry {
  status: AgentStatus;
  reasoning: string;
  message?: string;
}

interface ClaudeUsageEntry {
  agentId: AgentId;
  goal: string;
  inputTokens: number;
  outputTokens: number;
  ts: number;
}

interface DashboardState {
  url: string | null;
  status: "running" | "completed" | "error" | "awaiting_approval";
  agents: Record<AgentId, AgentStateEntry>;
  sponsorCalls: SponsorCall[];
  numbers: FunnelNumbers;
  scored: ScoredProspect[];
  clone: { videoUrl: string; audioUrl: string; durationSec: number } | null;
  outbound: OutboundMessage[];
  campaign: Campaign | null;
  approval: {
    agentId: AgentId;
    messages: OutboundMessage[];
    clone: { videoUrl: string; audioUrl: string; durationSec: number };
  } | null;
  approvalHistory: { approved: boolean; ts: number }[];
  claudeUsage: ClaudeUsageEntry[];
  emailsDelivered: number;
  deliveredIds: string[];
  startedAt: number | null;
  completedAt: number | null;
  error: string | null;
}

function emptyState(): DashboardState {
  return {
    url: null,
    status: "running",
    agents: Object.fromEntries(
      AGENT_ORDER.map((id) => [id, { status: "idle", reasoning: "" }])
    ) as Record<AgentId, AgentStateEntry>,
    sponsorCalls: [],
    numbers: { prospects: 0, qualified: 0, sent: 0, reach: 0 },
    scored: [],
    clone: null,
    outbound: [],
    campaign: null,
    approval: null,
    approvalHistory: [],
    claudeUsage: [],
    emailsDelivered: 0,
    deliveredIds: [],
    startedAt: null,
    completedAt: null,
    error: null,
  };
}

function reduce(state: DashboardState, ev: RunEvent): DashboardState {
  switch (ev.type) {
    case "run_started":
      return {
        ...emptyState(),
        url: ev.url,
        status: "running",
        startedAt: ev.ts,
      };
    case "agent_status": {
      const next = { ...state, agents: { ...state.agents } };
      next.agents[ev.agentId] = {
        ...state.agents[ev.agentId],
        status: ev.status,
        message: ev.message ?? state.agents[ev.agentId].message,
      };
      if (ev.status === "awaiting_approval") next.status = "awaiting_approval";
      if (ev.status === "running" && state.status === "awaiting_approval")
        next.status = "running";
      return next;
    }
    case "agent_reasoning": {
      const cur = state.agents[ev.agentId];
      const next = { ...state, agents: { ...state.agents } };
      next.agents[ev.agentId] = {
        ...cur,
        reasoning: (cur.reasoning ?? "") + ev.delta,
      };
      return next;
    }
    case "agent_output": {
      const next = { ...state };
      const out = ev.output as Record<string, unknown>;
      if (ev.agentId === "qualifier" && Array.isArray(out.scored)) {
        next.scored = out.scored as ScoredProspect[];
      }
      if (ev.agentId === "cloner") {
        if (Array.isArray(out.messages))
          next.outbound = out.messages as OutboundMessage[];
        if (out.clone) next.clone = out.clone as DashboardState["clone"];
      }
      if (ev.agentId === "amplifier" && out.campaign) {
        next.campaign = out.campaign as Campaign;
      }
      return next;
    }
    case "funnel_update":
      return {
        ...state,
        numbers: { ...state.numbers, [ev.metric]: ev.value },
      };
    case "sponsor_call":
      return { ...state, sponsorCalls: [...state.sponsorCalls, ev.call] };
    case "approval_required":
      return {
        ...state,
        approval: {
          agentId: ev.agentId,
          ...(ev.payload as {
            messages: OutboundMessage[];
            clone: { videoUrl: string; audioUrl: string; durationSec: number };
          }),
        },
      };
    case "approval_result":
      return {
        ...state,
        approval: null,
        approvalHistory: [
          ...state.approvalHistory,
          { approved: ev.approved, ts: ev.ts },
        ],
      };
    case "claude_usage":
      return {
        ...state,
        claudeUsage: [
          ...state.claudeUsage,
          {
            agentId: ev.agentId,
            goal: ev.goal,
            inputTokens: ev.inputTokens,
            outputTokens: ev.outputTokens,
            ts: ev.ts,
          },
        ],
      };
    case "email_delivered":
      return {
        ...state,
        emailsDelivered: state.emailsDelivered + 1,
        deliveredIds: state.deliveredIds.includes(ev.prospectId)
          ? state.deliveredIds
          : [...state.deliveredIds, ev.prospectId],
      };
    case "run_complete":
      return {
        ...state,
        status: "completed",
        approval: null,
        completedAt: ev.ts,
      };
    case "run_error":
      return {
        ...state,
        status: "error",
        error: ev.message,
        approval: null,
        completedAt: ev.ts,
      };
    default:
      return state;
  }
}

export function RunDashboard({ runId }: { runId: string }) {
  const [state, setState] = useState<DashboardState>(emptyState);
  const esRef = useRef<EventSource | null>(null);
  const [approving, setApproving] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    const es = new EventSource(`/api/runs/${runId}/stream`);
    esRef.current = es;

    es.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data) as RunEvent;
        setState((s) => reduce(s, ev));
        if (ev.type === "run_complete" || ev.type === "run_error") {
          es.close();
        }
      } catch (err) {
        console.error("[run dashboard] bad event", err);
      }
    };

    es.onerror = () => {
      // browser will auto-retry until we close
    };

    return () => {
      es.close();
    };
  }, [runId]);

  const sponsorCallsByAgent = useMemo(() => {
    const perAgent: Record<AgentId, SponsorCall[]> = {
      scout: [],
      hunter: [],
      qualifier: [],
      cloner: [],
      amplifier: [],
    };
    const agentsBySponsor: Record<string, AgentId[]> = {
      apify: ["scout", "hunter"],
      minds: ["cloner"],
      kalibr: ["scout", "qualifier", "cloner", "amplifier"],
    };
    for (const call of state.sponsorCalls) {
      for (const agentId of agentsBySponsor[call.sponsor] ?? []) {
        perAgent[agentId].push(call);
      }
    }
    return perAgent;
  }, [state.sponsorCalls]);

  async function submitApproval(
    approved: boolean,
    drafts?: { prospectId: string; script: string }[]
  ) {
    if (approving || !state.approval) return;
    setApproving(true);
    try {
      await fetch(`/api/runs/${runId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved,
          agentId: state.approval.agentId,
          ...(drafts ? { messages: drafts } : {}),
        }),
      });
    } finally {
      setApproving(false);
    }
  }

  const liveCount = Object.values(state.agents).filter(
    (a) => a.status === "running" || a.status === "awaiting_approval"
  ).length;

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-900 hover:text-indigo-600 transition-colors"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-900 text-white">
              <svg
                width="12"
                height="12"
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
            Reverse ICP Engine
          </Link>
          <div className="flex items-center gap-3">
            <Badge tone={liveCount > 0 ? "accent" : "neutral"}>
              <Dot tone={liveCount > 0 ? "accent" : "neutral"} live={liveCount > 0} />
              {liveCount > 0 ? `${liveCount} agent live` : "Idle"}
            </Badge>
            <Link
              href="/"
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
            >
              New run
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <FunnelDashboard
          numbers={state.numbers}
          runId={runId}
          url={state.url ?? "…"}
          status={state.status}
        />

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Agent pipeline</h2>
            <span className="text-xs text-zinc-500">
              {state.sponsorCalls.length} sponsor call
              {state.sponsorCalls.length === 1 ? "" : "s"} observed
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
            {AGENT_ORDER.map((id, idx) => (
              <AgentCard
                key={id}
                agentId={id}
                status={state.agents[id].status}
                reasoning={state.agents[id].reasoning}
                sponsorCalls={sponsorCallsByAgent[id]}
                stepIndex={idx + 1}
                message={state.agents[id].message}
              />
            ))}
          </div>
        </section>

        {state.scored.length > 0 && (
          <section className="slide-up">
            <ProspectTable rows={state.scored} />
          </section>
        )}

        {state.campaign && (
          <section className="slide-up">
            {state.campaign && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
                  <h3 className="text-sm font-semibold text-zinc-900">
                    Meta retargeting · draft
                  </h3>
                  <Badge tone="success">${state.campaign.budgetDailyUsd}/day cap</Badge>
                </div>
                <div className="grid grid-cols-1 gap-2 bg-zinc-50 p-3">
                  {(state.campaign.adVariants && state.campaign.adVariants.length > 0
                    ? state.campaign.adVariants
                    : []
                  ).map((v, i) => (
                    <div
                      key={`${v.angle}-${i}`}
                      className="flex flex-col gap-1.5 rounded-md border border-zinc-200 bg-white p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-indigo-100 text-[9px] font-semibold text-indigo-700">
                          {i + 1}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wide text-indigo-700">
                          {v.angle}
                        </span>
                      </div>
                      <p className="text-sm font-semibold leading-snug text-zinc-900">
                        {v.headline}
                      </p>
                      <p className="text-xs leading-relaxed text-zinc-600">
                        {v.body}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="px-5 py-3 text-xs text-zinc-600">
                  {state.campaign.name}
                  <p className="mt-1 font-mono text-zinc-500">
                    {state.campaign.id} · audience {state.campaign.audienceSize.toLocaleString()}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {state.outbound.length > 0 && state.approvalHistory.length > 0 && (
          <HeldOrDeliveredPanel
            runId={runId}
            outbound={state.outbound}
            scored={state.scored}
            approved={state.approvalHistory[0].approved}
            approvedAt={state.approvalHistory[0].ts}
            deliveredIds={state.deliveredIds}
          />
        )}

        <RunStatsPanel
          usage={state.claudeUsage}
          sponsorCalls={state.sponsorCalls}
          emailsDelivered={state.emailsDelivered}
          startedAt={state.startedAt}
          completedAt={state.completedAt}
          status={state.status}
        />

        <section className="rounded-xl border border-zinc-200 bg-white shadow-sm">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="flex w-full items-center justify-between border-b border-zinc-100 px-5 py-3 text-left transition-colors hover:bg-zinc-50 cursor-pointer"
            aria-expanded={logOpen}
          >
            <div className="flex items-center gap-2">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`text-zinc-500 transition-transform ${logOpen ? "rotate-90" : ""}`}
                aria-hidden
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
              <h3 className="text-sm font-semibold text-zinc-900">Sponsor call log</h3>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600">
                {state.sponsorCalls.length}
              </span>
            </div>
          </button>
          <div className={`divide-y divide-zinc-100 ${logOpen ? "" : "hidden"}`}>
            {state.sponsorCalls.length === 0 && (
              <p className="px-5 py-4 text-xs text-zinc-500">No sponsor calls yet.</p>
            )}
            {state.sponsorCalls.map((c, i) => (
              <div key={i} className="flex items-start justify-between gap-3 px-5 py-2.5 text-xs">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium capitalize text-zinc-900">{c.sponsor}</span>
                      <span className="font-mono text-zinc-500">{c.actor}</span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-zinc-500">{c.ms}ms</span>
              </div>
            ))}
          </div>
        </section>

        {state.error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">
            Run errored: {state.error}
          </div>
        )}

        {state.status === "completed" && (
          <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-5 py-3">
            <div className="flex items-center gap-2">
              <Dot tone="success" />
              <span className="text-sm font-medium text-green-800">
                Run complete. Dashboard is final.
              </span>
            </div>
            <Link
              href="/"
              className="text-sm font-medium text-green-800 hover:text-green-900 cursor-pointer"
            >
              Start a new run →
            </Link>
          </div>
        )}
      </main>

      <GuardrailPanel
        open={!!state.approval}
        payload={state.approval}
        pending={approving}
        prospectIndex={Object.fromEntries(
          state.scored.map((p) => [
            p.id,
            { name: p.name, title: p.title, company: p.company },
          ])
        )}
        onApprove={(drafts) => submitApproval(true, drafts)}
        onReject={() => submitApproval(false)}
      />
    </div>
  );
}

function HeldOrDeliveredPanel({
  runId,
  outbound,
  scored,
  approved,
  approvedAt,
  deliveredIds,
}: {
  runId: string;
  outbound: OutboundMessage[];
  scored: ScoredProspect[];
  approved: boolean;
  approvedAt: number;
  deliveredIds: string[];
}) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<Set<string>>(new Set());
  const [locallyDelivered, setLocallyDelivered] = useState<Set<string>>(
    new Set()
  );
  const [errorById, setErrorById] = useState<Record<string, string>>({});

  useEffect(() => {
    // seed local edit buffer from incoming drafts; preserve existing edits
    setEdits((prev) => {
      const next: Record<string, string> = {};
      for (const m of outbound) next[m.prospectId] = prev[m.prospectId] ?? m.script;
      return next;
    });
  }, [outbound]);

  // Union SSE-driven deliveries with locally confirmed ones so post-run
  // sends flip the UI even after the SSE stream has closed.
  const delivered = new Set<string>([...deliveredIds, ...locallyDelivered]);
  const heldMessages = outbound.filter((m) => !delivered.has(m.prospectId));
  const allDelivered = outbound.length > 0 && heldMessages.length === 0;
  const bulkSending =
    heldMessages.length > 0 &&
    heldMessages.every((m) => sending.has(m.prospectId));

  async function send(ids: string[]) {
    const payload = ids
      .map((id) => ({
        prospectId: id,
        script: (edits[id] ?? outbound.find((m) => m.prospectId === id)?.script ?? "").trim(),
      }))
      .filter((m) => m.script.length > 0 && !sending.has(m.prospectId));
    if (payload.length === 0) return;
    const sendIds = payload.map((p) => p.prospectId);
    setSending((s) => {
      const next = new Set(s);
      for (const id of sendIds) next.add(id);
      return next;
    });
    setErrorById((e) => {
      const c = { ...e };
      for (const id of sendIds) delete c[id];
      return c;
    });
    try {
      const res = await fetch(`/api/runs/${runId}/send-held`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payload }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        results?: Array<{ prospectId: string; ok: boolean; error?: string }>;
        error?: string;
      };
      if (!res.ok) {
        for (const id of sendIds) {
          setErrorById((e) => ({ ...e, [id]: body.error ?? `HTTP ${res.status}` }));
        }
      } else if (body.results) {
        const newlyDelivered: string[] = [];
        for (const r of body.results) {
          if (r.ok) newlyDelivered.push(r.prospectId);
          else if (r.error) setErrorById((e) => ({ ...e, [r.prospectId]: r.error! }));
        }
        if (newlyDelivered.length > 0) {
          setLocallyDelivered((prev) => {
            const next = new Set(prev);
            for (const id of newlyDelivered) next.add(id);
            return next;
          });
        }
      }
    } catch (err) {
      for (const id of sendIds) {
        setErrorById((e) => ({
          ...e,
          [id]: err instanceof Error ? err.message : String(err),
        }));
      }
    } finally {
      setSending((s) => {
        const next = new Set(s);
        for (const id of sendIds) next.delete(id);
        return next;
      });
    }
  }

  function sendAll() {
    void send(heldMessages.map((m) => m.prospectId));
  }

  const panelTitle = approved
    ? allDelivered
      ? "Outbound delivered"
      : "Outbound · partial"
    : allDelivered
      ? "Outbound sent from hold"
      : "Outbound held";

  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm slide-up">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">{panelTitle}</h3>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600">
            {deliveredIds.length} / {outbound.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!approved && !allDelivered && (
            <span className="text-[11px] text-zinc-500">
              Edit any draft, then send
            </span>
          )}
          {allDelivered ? (
            <Badge tone="success">
              {approved
                ? `approved ${new Date(approvedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : "all sent from hold"}
            </Badge>
          ) : (
            <Badge tone={approved ? "warn" : "neutral"}>
              {approved ? "pending delivery" : "held for review"}
            </Badge>
          )}
        </div>
      </div>

      <ul className="divide-y divide-zinc-100">
        {outbound.map((m) => {
          const prospect = scored.find((p) => p.id === m.prospectId);
          const isDelivered = delivered.has(m.prospectId);
          const isSending = sending.has(m.prospectId);
          const editable = !isDelivered;
          const value = edits[m.prospectId] ?? m.script;
          const err = errorById[m.prospectId];
          return (
            <li key={m.prospectId} className="px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-900">
                    {prospect?.name ?? m.prospectId}
                    {prospect && (
                      <span className="ml-2 text-xs font-normal text-zinc-500">
                        {prospect.title} · {prospect.company}
                      </span>
                    )}
                  </p>
                  {editable ? (
                    <textarea
                      value={value}
                      onChange={(e) =>
                        setEdits((d) => ({ ...d, [m.prospectId]: e.target.value }))
                      }
                      rows={Math.min(8, Math.max(3, value.split("\n").length + 1))}
                      className="mt-2 w-full resize-y rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm leading-relaxed text-zinc-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      disabled={isSending}
                      spellCheck
                    />
                  ) : (
                    <p className="mt-2 text-sm leading-relaxed text-zinc-700">
                      {value}
                    </p>
                  )}
                  {err && (
                    <p className="mt-1 text-[11px] text-red-600">Send failed: {err}</p>
                  )}
                  <p className="mt-2 font-mono text-[10px] text-zinc-400">
                    drafted by claude-sonnet-4-6
                    {isDelivered && " · delivered via Resend"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      isDelivered
                        ? "border-green-200 bg-green-50 text-green-700"
                        : "border-zinc-200 bg-zinc-50 text-zinc-600"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isDelivered ? "bg-green-500" : "bg-zinc-400"
                      }`}
                    />
                    {isDelivered ? "Delivered" : "Held"}
                  </span>
                  {!isDelivered && (
                    <Button
                      size="sm"
                      onClick={() => send([m.prospectId])}
                      disabled={isSending || !value.trim()}
                    >
                      {isSending ? "Sending…" : "Send"}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/60 px-5 py-3 text-[11px] text-zinc-500">
        <span>
          {allDelivered
            ? "Each draft delivered to OUTBOUND_DELIVERY_EMAIL via Resend."
            : "Edit inline and send individually, or use Send all to blast everything held."}
        </span>
        {!allDelivered && (
          <Button
            size="sm"
            variant="outline"
            onClick={sendAll}
            disabled={bulkSending || heldMessages.length === 0}
          >
            {bulkSending
              ? "Sending…"
              : `Send all ${heldMessages.length}`}
          </Button>
        )}
      </div>
    </section>
  );
}

// Sonnet 4.6 public pricing: $3 / Mtok input, $15 / Mtok output.
const CLAUDE_INPUT_COST_PER_MTOK = 3;
const CLAUDE_OUTPUT_COST_PER_MTOK = 15;
// Rough Apify estimates (per-run): website-content-crawler + harvestapi calls.
const APIFY_EST_COST_PER_CALL: Record<string, number> = {
  "apify/website-content-crawler": 0.2,
  "harvestapi/linkedin-profile-search": 0.05,
};

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return `${m}m ${r}s`;
}

function RunStatsPanel({
  usage,
  sponsorCalls,
  emailsDelivered,
  startedAt,
  completedAt,
  status,
}: {
  usage: ClaudeUsageEntry[];
  sponsorCalls: SponsorCall[];
  emailsDelivered: number;
  startedAt: number | null;
  completedAt: number | null;
  status: "running" | "completed" | "error" | "awaiting_approval";
}) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (status === "completed" || status === "error" || !startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [status, startedAt]);

  const totalInput = usage.reduce((a, u) => a + u.inputTokens, 0);
  const totalOutput = usage.reduce((a, u) => a + u.outputTokens, 0);
  const claudeCost =
    (totalInput / 1_000_000) * CLAUDE_INPUT_COST_PER_MTOK +
    (totalOutput / 1_000_000) * CLAUDE_OUTPUT_COST_PER_MTOK;
  const realApifyCalls = sponsorCalls.filter(
    (c) => c.sponsor === "apify" && c.mode === "real"
  );
  const apifyCost = realApifyCalls.reduce(
    (a, c) => a + (APIFY_EST_COST_PER_CALL[c.actor] ?? 0.05),
    0
  );
  const totalCost = claudeCost + apifyCost;
  const elapsed = startedAt
    ? (completedAt ?? (status === "completed" ? completedAt : now)) !== null
      ? (completedAt ?? now) - startedAt
      : now - startedAt
    : 0;

  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-b border-zinc-100 px-5 py-3 text-left transition-colors hover:bg-zinc-50 cursor-pointer"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`text-zinc-500 transition-transform ${open ? "rotate-90" : ""}`}
            aria-hidden
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
          <h3 className="text-sm font-semibold text-zinc-900">Run stats</h3>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600">
            {formatMs(elapsed)}
          </span>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          est. ${totalCost.toFixed(3)}
        </span>
      </button>
      {open && (
        <div>
          <div className="grid grid-cols-2 divide-x divide-y divide-zinc-100 md:grid-cols-4 md:divide-y-0">
            <StatCellBig
              label="Wall clock"
              value={formatMs(elapsed)}
              sub={
                status === "completed"
                  ? "run complete"
                  : status === "error"
                    ? "run errored"
                    : "live"
              }
            />
            <StatCellBig
              label="Claude tokens"
              value={(totalInput + totalOutput).toLocaleString()}
              sub={`${totalInput.toLocaleString()} in · ${totalOutput.toLocaleString()} out`}
            />
            <StatCellBig
              label="Sponsor calls"
              value={String(sponsorCalls.length)}
              sub={`${realApifyCalls.length} real Apify · ${usage.length} Kalibr`}
            />
            <StatCellBig
              label="Emails delivered"
              value={String(emailsDelivered)}
              sub="via Resend"
            />
          </div>
          {usage.length > 0 && (
            <div className="border-t border-zinc-100 px-5 py-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                Claude calls
              </p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wide text-zinc-500">
                    <th className="py-1 pr-3 font-medium">Agent</th>
                    <th className="py-1 pr-3 font-medium">Goal</th>
                    <th className="py-1 pr-3 text-right font-medium">In</th>
                    <th className="py-1 pr-3 text-right font-medium">Out</th>
                    <th className="py-1 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono text-zinc-700">
                  {usage.map((u, i) => {
                    const cost =
                      (u.inputTokens / 1_000_000) * CLAUDE_INPUT_COST_PER_MTOK +
                      (u.outputTokens / 1_000_000) * CLAUDE_OUTPUT_COST_PER_MTOK;
                    return (
                      <tr key={`${u.agentId}-${u.ts}-${i}`}>
                        <td className="py-1.5 pr-3 capitalize">{u.agentId}</td>
                        <td className="py-1.5 pr-3 text-zinc-500">{u.goal}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">
                          {u.inputTokens.toLocaleString()}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">
                          {u.outputTokens.toLocaleString()}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          ${cost.toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-zinc-100 bg-zinc-50/60 px-5 py-2.5 text-[11px] text-zinc-500">
            Estimated. Sonnet 4.6 at $3/Mtok in · $15/Mtok out. Apify estimated
            per actor call. Resend on free tier (100/day).
          </p>
        </div>
      )}
    </section>
  );
}

function StatCellBig({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="px-5 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
        {label}
      </p>
      <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-zinc-500">{sub}</p>
    </div>
  );
}
