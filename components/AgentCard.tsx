import { AGENT_META, type AgentId, type AgentStatus, type SponsorCall } from "@/lib/types";
import { Dot } from "./ui/primitives";
import { SponsorBadge } from "./SponsorBadge";

export interface AgentCardProps {
  agentId: AgentId;
  status: AgentStatus;
  reasoning: string;
  sponsorCalls: SponsorCall[];
  stepIndex: number;
  message?: string;
}

const STATUS_LABEL: Record<AgentStatus, string> = {
  idle: "Idle",
  running: "Thinking",
  completed: "Done",
  error: "Error",
  awaiting_approval: "Awaiting review",
};

const STATUS_TONE: Record<AgentStatus, "neutral" | "accent" | "success" | "warn" | "danger"> = {
  idle: "neutral",
  running: "accent",
  completed: "success",
  error: "danger",
  awaiting_approval: "warn",
};

export function AgentCard({
  agentId,
  status,
  reasoning,
  sponsorCalls,
  stepIndex,
  message,
}: AgentCardProps) {
  const meta = AGENT_META[agentId];
  const isLive = status === "running" || status === "awaiting_approval";
  const callByVendor: Record<string, SponsorCall | undefined> = {};
  for (const c of sponsorCalls) callByVendor[c.sponsor] = c;

  return (
    <div
      className={`flex h-full flex-col rounded-xl border bg-white p-4 shadow-sm transition-colors ${
        isLive
          ? "border-indigo-200 ring-1 ring-indigo-100"
          : status === "completed"
            ? "border-zinc-200"
            : "border-zinc-200/80"
      }`}
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-100 text-[11px] font-semibold text-zinc-600">
            {stepIndex}
          </span>
          <h3 className="text-sm font-semibold text-zinc-900">{meta.title}</h3>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
            STATUS_TONE[status] === "accent"
              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
              : STATUS_TONE[status] === "success"
                ? "border-green-200 bg-green-50 text-green-700"
                : STATUS_TONE[status] === "warn"
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : STATUS_TONE[status] === "danger"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-zinc-200 bg-zinc-50 text-zinc-600"
          }`}
        >
          <Dot tone={STATUS_TONE[status]} live={isLive} />
          {STATUS_LABEL[status]}
        </span>
      </header>

      <p className="mt-2 text-xs text-zinc-500">{meta.summary}</p>

      {meta.sponsors.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {meta.sponsors.map((s) => (
            <SponsorBadge key={s} sponsor={s} call={callByVendor[s]} />
          ))}
        </div>
      )}

      <div className="mt-3 flex-1 overflow-hidden rounded-md border border-zinc-100 bg-zinc-50/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-zinc-700">
        {reasoning ? (
          <pre className="whitespace-pre-wrap break-words">{reasoning}</pre>
        ) : status === "idle" ? (
          <span className="text-zinc-400">Queued…</span>
        ) : (
          <div className="space-y-2">
            <div className="shimmer h-2 w-3/4 rounded" />
            <div className="shimmer h-2 w-1/2 rounded" />
            <div className="shimmer h-2 w-5/6 rounded" />
          </div>
        )}
      </div>

      {message && (
        <p className="mt-3 text-[11px] font-medium text-zinc-600">{message}</p>
      )}
    </div>
  );
}
