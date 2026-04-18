import type { ICP, Prospect, RunEvent } from "../types";
import { apifyFindProspects } from "../sponsors/apify";

export interface HunterInput {
  runId: string;
  icp: ICP;
  url: string;
  emit: (event: RunEvent) => void;
}

export interface HunterOutput {
  prospects: Prospect[];
}

export async function runHunter(input: HunterInput): Promise<HunterOutput> {
  input.emit({
    type: "agent_status",
    agentId: "hunter",
    status: "running",
    ts: Date.now(),
  });

  input.emit({
    type: "agent_reasoning",
    agentId: "hunter",
    delta: `Query: ${input.icp.personas
      .map((p) => p.title)
      .join(", ")} · ${input.icp.companySize}\n`,
    ts: Date.now(),
  });

  const res = await apifyFindProspects(input.icp, {
    maxResults: 15,
    sourceUrl: input.url,
  });
  input.emit({
    type: "sponsor_call",
    agentId: "hunter",
    call: res.call,
    ts: Date.now(),
  });

  input.emit({
    type: "agent_reasoning",
    agentId: "hunter",
    delta: `LinkedIn actor returned ${res.data.length} profiles.\n`,
    ts: Date.now(),
  });
  input.emit({
    type: "funnel_update",
    metric: "prospects",
    value: res.data.length,
    ts: Date.now(),
  });

  const output: HunterOutput = { prospects: res.data };
  input.emit({
    type: "agent_output",
    agentId: "hunter",
    output,
    ts: Date.now(),
  });
  input.emit({
    type: "agent_status",
    agentId: "hunter",
    status: "completed",
    ts: Date.now(),
  });
  return output;
}
