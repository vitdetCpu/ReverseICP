"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./ui/primitives";
import type { OutboundMessage } from "@/lib/types";

interface ApprovalPayload {
  messages: OutboundMessage[];
  clone: { videoUrl: string; audioUrl: string; durationSec: number };
}

export interface DraftEdit {
  prospectId: string;
  script: string;
}

export function GuardrailPanel({
  open,
  payload,
  pending = false,
  onApprove,
  onReject,
  prospectIndex,
}: {
  open: boolean;
  payload: ApprovalPayload | null;
  pending?: boolean;
  onApprove: (drafts: DraftEdit[]) => void;
  onReject: () => void;
  prospectIndex?: Record<string, { name: string; title: string; company: string }>;
}) {
  const approveRef = useRef<HTMLButtonElement>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const originalByProspectId = useMemo(() => {
    const m: Record<string, string> = {};
    if (payload) for (const msg of payload.messages) m[msg.prospectId] = msg.script;
    return m;
  }, [payload]);

  // Seed drafts whenever the modal opens with a new payload
  useEffect(() => {
    if (!open || !payload) return;
    setDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const m of payload.messages) {
        next[m.prospectId] = prev[m.prospectId] ?? m.script;
      }
      return next;
    });
  }, [open, payload]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => approveRef.current?.focus(), 0);
    const handler = (e: KeyboardEvent) => {
      if (pending) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onReject();
      } else if (
        (e.key === "Enter" || e.key === "Return") &&
        (e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault();
        submit();
      }
    };
    window.addEventListener("keydown", handler);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", handler);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pending, drafts, onReject]);

  function submit() {
    if (!payload) return;
    const out: DraftEdit[] = payload.messages.map((m) => ({
      prospectId: m.prospectId,
      script: (drafts[m.prospectId] ?? m.script).trim() || m.script,
    }));
    onApprove(out);
  }

  if (!open || !payload) return null;

  const editedCount = payload.messages.reduce(
    (n, m) =>
      (drafts[m.prospectId] ?? m.script).trim() !==
      originalByProspectId[m.prospectId]?.trim()
        ? n + 1
        : n,
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-sm slide-up"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guardrail-title"
    >
      <div className="flex w-full max-w-2xl max-h-[92vh] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-zinc-100 px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
              Human in the loop
            </p>
            <h2 id="guardrail-title" className="mt-1 text-lg font-semibold text-zinc-900">
              Review and edit outbound before sending
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              {payload.messages.length} personalized drafts · edit inline, then approve
              {editedCount > 0 && (
                <span className="ml-2 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                  {editedCount} edited
                </span>
              )}
            </p>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <ul className="space-y-3">
            {payload.messages.map((m) => {
              const p = prospectIndex?.[m.prospectId];
              const value = drafts[m.prospectId] ?? m.script;
              const edited = value.trim() !== originalByProspectId[m.prospectId]?.trim();
              return (
                <li
                  key={m.prospectId}
                  className={`rounded-lg border bg-white px-4 py-3 transition-colors ${
                    edited ? "border-indigo-200 ring-1 ring-indigo-100" : "border-zinc-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                        {m.prospectId}
                      </span>
                      {p && (
                        <span className="text-xs text-zinc-600">
                          <span className="font-medium text-zinc-900">{p.name}</span>
                          <span className="text-zinc-500">
                            {" · "}
                            {p.title} @ {p.company}
                          </span>
                        </span>
                      )}
                    </div>
                    {edited && (
                      <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-indigo-700">
                        edited
                      </span>
                    )}
                  </div>
                  <textarea
                    value={value}
                    onChange={(e) =>
                      setDrafts((d) => ({ ...d, [m.prospectId]: e.target.value }))
                    }
                    rows={Math.min(8, Math.max(3, value.split("\n").length + 1))}
                    className="mt-2 w-full resize-y rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm leading-relaxed text-zinc-800 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    spellCheck={true}
                  />
                  {edited && (
                    <button
                      type="button"
                      onClick={() =>
                        setDrafts((d) => ({
                          ...d,
                          [m.prospectId]: originalByProspectId[m.prospectId] ?? "",
                        }))
                      }
                      className="mt-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 cursor-pointer"
                    >
                      ↩ revert to original
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <footer className="flex items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/60 px-6 py-3">
          <span className="text-[11px] text-zinc-500">
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">esc</kbd>
            <span className="mx-1">hold</span>
            <span className="mx-1">·</span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">⌘↵</kbd>
            <span className="mx-1">approve</span>
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onReject} disabled={pending}>
              Hold for review
            </Button>
            <Button ref={approveRef} onClick={submit} disabled={pending}>
              {pending
                ? "Sending…"
                : editedCount > 0
                  ? `Send ${payload.messages.length} edited drafts`
                  : `Send ${payload.messages.length} drafts`}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
