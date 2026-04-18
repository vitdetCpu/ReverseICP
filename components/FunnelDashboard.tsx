"use client";

import { useCountUp } from "@/hooks/useCountUp";
import { Dot } from "./ui/primitives";

export interface FunnelNumbers {
  prospects: number;
  qualified: number;
  sent: number;
  reach: number;
}

const COLS: {
  key: keyof FunnelNumbers;
  label: string;
  formatter?: (v: number) => string;
}[] = [
  { key: "prospects", label: "Prospects surfaced" },
  { key: "qualified", label: "Qualified leads" },
  { key: "sent", label: "Outbound sent" },
  {
    key: "reach",
    label: "Paid reach",
    formatter: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)),
  },
];

function StatCell({
  label,
  value,
  formatter,
}: {
  label: string;
  value: number;
  formatter?: (v: number) => string;
}) {
  const animated = useCountUp(value);
  return (
    <div className="px-5 py-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </p>
      <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-zinc-900">
        {formatter ? formatter(animated) : animated}
      </p>
    </div>
  );
}

export function FunnelDashboard({
  numbers,
  runId,
  url,
  status,
}: {
  numbers: FunnelNumbers;
  runId: string;
  url: string;
  status: "running" | "completed" | "error" | "awaiting_approval";
}) {
  const statusLabel =
    status === "running"
      ? "Live"
      : status === "awaiting_approval"
        ? "Awaiting review"
        : status === "completed"
          ? "Run complete"
          : "Error";
  const statusTone =
    status === "running"
      ? "accent"
      : status === "awaiting_approval"
        ? "warn"
        : status === "completed"
          ? "success"
          : "danger";

  return (
    <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              statusTone === "accent"
                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                : statusTone === "success"
                  ? "border-green-200 bg-green-50 text-green-700"
                  : statusTone === "warn"
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            <Dot
              tone={statusTone as "accent" | "success" | "warn" | "danger"}
              live={status === "running" || status === "awaiting_approval"}
            />
            {statusLabel}
          </span>
          <span className="font-mono text-xs text-zinc-500">run {runId}</span>
          <span className="truncate text-xs text-zinc-600">{url}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 divide-x divide-zinc-100 md:grid-cols-4">
        {COLS.map(({ key, label, formatter }) => (
          <StatCell
            key={key}
            label={label}
            value={numbers[key]}
            formatter={formatter}
          />
        ))}
      </div>
    </div>
  );
}
