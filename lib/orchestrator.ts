import { runScout } from "./agents/scout";
import { runHunter } from "./agents/hunter";
import { runQualifier } from "./agents/qualifier";
import { runCloner } from "./agents/cloner";
import { runAmplifier } from "./agents/amplifier";
import { emit, persistRun, requestApproval } from "./store";
import type { RunEvent } from "./types";

export async function orchestrateRun(
  runId: string,
  url: string,
  outboundLimit = 5
): Promise<void> {
  const push = (event: RunEvent) => emit(runId, event);
  push({ type: "run_started", url, ts: Date.now() });

  try {
    const scout = await runScout({ runId, url, emit: push });
    const hunter = await runHunter({ runId, icp: scout.icp, url, emit: push });
    const qualifier = await runQualifier({
      runId,
      icp: scout.icp,
      prospects: hunter.prospects,
      emit: push,
    });
    await runCloner({
      runId,
      icp: scout.icp,
      scored: qualifier.scored,
      url,
      outboundLimit,
      emit: push,
      requestApproval: () => requestApproval(runId, "cloner"),
    });
    await runAmplifier({ runId, icp: scout.icp, emit: push });
    push({ type: "run_complete", ts: Date.now() });
  } catch (err) {
    console.error("[orchestrator] error", err);
    push({
      type: "run_error",
      message: err instanceof Error ? err.message : String(err),
      ts: Date.now(),
    });
  } finally {
    await persistRun(runId).catch(() => {});
  }
}
