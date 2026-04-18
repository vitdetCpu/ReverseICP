import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { RunEvent, RunState } from "./types";

type Listener = (event: RunEvent) => void;

export interface ApprovalResult {
  approved: boolean;
  edits?: Record<string, string>;
}
type ApprovalResolver = (result: ApprovalResult) => void;

interface StoreShape {
  runs: Map<string, RunState>;
  listeners: Map<string, Set<Listener>>;
  pendingApprovals: Map<string, ApprovalResolver>;
}

const globalKey = "__reverse_icp_store__" as const;

function getStore(): StoreShape {
  const g = globalThis as unknown as Record<string, StoreShape | undefined>;
  if (!g[globalKey]) {
    g[globalKey] = {
      runs: new Map(),
      listeners: new Map(),
      pendingApprovals: new Map(),
    };
  }
  const s = g[globalKey]!;
  if (!s.pendingApprovals) s.pendingApprovals = new Map();
  return s;
}

const RUNS_DIR = path.resolve(process.cwd(), ".runs");

async function ensureRunsDir() {
  await fs.mkdir(RUNS_DIR, { recursive: true }).catch(() => {});
}

export function createRun(url: string, outboundLimit = 5): RunState {
  const store = getStore();
  const id = randomUUID().slice(0, 8);
  const run: RunState = {
    id,
    url,
    outboundLimit,
    startedAt: Date.now(),
    status: "running",
    events: [],
    sponsorCalls: [],
  };
  store.runs.set(id, run);
  store.listeners.set(id, new Set());
  return run;
}

export function getRun(runId: string): RunState | undefined {
  return getStore().runs.get(runId);
}

export function subscribe(runId: string, listener: Listener): () => void {
  const store = getStore();
  if (!store.listeners.has(runId)) {
    store.listeners.set(runId, new Set());
  }
  store.listeners.get(runId)!.add(listener);
  return () => {
    store.listeners.get(runId)?.delete(listener);
  };
}

export function emit(runId: string, event: RunEvent): void {
  const store = getStore();
  const run = store.runs.get(runId);
  if (!run) return;
  run.events.push(event);
  applyEventToRun(run, event);
  const set = store.listeners.get(runId);
  if (set) {
    for (const l of set) {
      try {
        l(event);
      } catch (err) {
        console.error("[store] listener error", err);
      }
    }
  }
}

function applyEventToRun(run: RunState, event: RunEvent): void {
  switch (event.type) {
    case "agent_output": {
      const out = event.output as Record<string, unknown>;
      if (event.agentId === "scout") run.scout = out as RunState["scout"];
      if (event.agentId === "hunter") run.hunter = out as RunState["hunter"];
      if (event.agentId === "qualifier")
        run.qualifier = out as RunState["qualifier"];
      if (event.agentId === "cloner") run.cloner = out as RunState["cloner"];
      if (event.agentId === "amplifier")
        run.amplifier = out as RunState["amplifier"];
      break;
    }
    case "sponsor_call":
      run.sponsorCalls.push(event.call);
      break;
    case "run_complete":
      run.status = "completed";
      run.completedAt = event.ts;
      cleanupRunApprovals(run.id);
      break;
    case "run_error":
      run.status = "error";
      run.completedAt = event.ts;
      cleanupRunApprovals(run.id);
      break;
    case "agent_status":
      if (event.status === "awaiting_approval") run.status = "awaiting_approval";
      if (event.status === "running" && run.status === "awaiting_approval")
        run.status = "running";
      break;
    default:
      break;
  }
}

function cleanupRunApprovals(runId: string) {
  const pending = getStore().pendingApprovals;
  for (const key of Array.from(pending.keys())) {
    if (key.startsWith(`${runId}:`)) {
      const resolver = pending.get(key);
      pending.delete(key);
      resolver?.({ approved: false });
    }
  }
}

export async function persistRun(runId: string): Promise<void> {
  const run = getRun(runId);
  if (!run) return;
  await ensureRunsDir();
  const filePath = path.join(RUNS_DIR, `${runId}.json`);
  await fs.writeFile(filePath, JSON.stringify(run, null, 2), "utf8");
}

export function requestApproval(
  runId: string,
  agentId: string
): Promise<ApprovalResult> {
  const pending = getStore().pendingApprovals;
  return new Promise((resolve) => {
    pending.set(`${runId}:${agentId}`, resolve);
  });
}

export function resolveApproval(
  runId: string,
  agentId: string,
  approved: boolean,
  edits?: Record<string, string>
): boolean {
  const pending = getStore().pendingApprovals;
  const key = `${runId}:${agentId}`;
  const resolver = pending.get(key);
  if (!resolver) return false;
  pending.delete(key);
  resolver({ approved, edits });
  return true;
}
