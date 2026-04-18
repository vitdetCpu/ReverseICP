import type { ICP, RunEvent } from "../types";
import scoutIcp from "../fixtures/scout-icp.json";
import { apifyScrapeSite } from "../sponsors/apify";
import {
  CLAUDE_MODEL,
  extractTaggedJSON,
  hasAnthropic,
  streamClaudeText,
} from "../anthropic";
import { kalibrFixtureCall, routeWithKalibr } from "../kalibr";

export interface ScoutInput {
  runId: string;
  url: string;
  emit: (event: RunEvent) => void;
}

export interface ScoutOutput {
  icp: ICP;
  summary: string;
  scrape: { url: string; title: string; description: string };
}

const SCOUT_SYSTEM = `You are Scout, an ICP analyst on the Reverse ICP Engine.
Given a company's URL and scraped site content, infer the ICP of their ideal customer.

Stream your reasoning conversationally as short numbered steps (1 line each, <15 words).
Think about: who the site is marketing to, what pain they relieve, buying triggers, 2 personas.
Be concrete (cite copy from the scrape). Keep total prose under 180 words.

At the VERY END, emit a JSON object wrapped in <icp>...</icp> tags matching:
{"industry": string, "companySize": string, "painPoints": string[], "buyingTriggers": string[], "personas": [{"title": string, "goals": string[]}]}
Nothing after the closing tag.`;

function buildScoutPrompt(url: string, scrape: unknown): string {
  return `Company URL: ${url}\n\nScraped site content (JSON):\n${JSON.stringify(
    scrape,
    null,
    2
  )}\n\nInfer the ICP of this company's ideal customer. Stream reasoning, then emit the <icp> JSON block.`;
}

export async function runScout(input: ScoutInput): Promise<ScoutOutput> {
  input.emit({
    type: "agent_status",
    agentId: "scout",
    status: "running",
    ts: Date.now(),
  });

  const scrape = await apifyScrapeSite(input.url);
  input.emit({
    type: "sponsor_call",
    agentId: "scout",
    call: scrape.call,
    ts: Date.now(),
  });

  let icp: ICP = scoutIcp as ICP;
  let summary =
    "Series B+ SaaS revenue ops teams bottlenecked by slow outbound iteration.";

  if (hasAnthropic()) {
    try {
      const { call: kalibrCall, result: text } = await routeWithKalibr(
        "infer_icp",
        () =>
          streamClaudeText({
            system: SCOUT_SYSTEM,
            prompt: buildScoutPrompt(input.url, scrape.data),
            maxTokens: 1200,
            onDelta: (delta) =>
              input.emit({
                type: "agent_reasoning",
                agentId: "scout",
                delta,
                ts: Date.now(),
              }),
            onUsage: (usage) =>
              input.emit({
                type: "claude_usage",
                agentId: "scout",
                goal: "infer_icp",
                model: CLAUDE_MODEL,
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
                ts: Date.now(),
              }),
          })
      );
      input.emit({
        type: "sponsor_call",
        agentId: "scout",
        call: kalibrCall,
        ts: Date.now(),
      });
      const parsed = extractTaggedJSON<ICP>(text, "icp");
      if (
        parsed &&
        typeof parsed.industry === "string" &&
        typeof parsed.companySize === "string" &&
        Array.isArray(parsed.painPoints) &&
        parsed.painPoints.length > 0 &&
        Array.isArray(parsed.buyingTriggers) &&
        Array.isArray(parsed.personas) &&
        parsed.personas.length > 0
      ) {
        icp = parsed;
        summary =
          parsed.personas[0]?.goals?.[0] ??
          `${parsed.industry} · ${parsed.companySize}`;
      } else {
        input.emit({
          type: "agent_reasoning",
          agentId: "scout",
          delta: "\n[ICP parse fallback — using fixture]\n",
          ts: Date.now(),
        });
      }
    } catch (err) {
      input.emit({
        type: "sponsor_call",
        agentId: "scout",
        call: kalibrFixtureCall("infer_icp", Date.now(), "claude unreachable"),
        ts: Date.now(),
      });
      input.emit({
        type: "agent_reasoning",
        agentId: "scout",
        delta: `\n[Claude error — using fixture: ${
          err instanceof Error ? err.message : String(err)
        }]\n`,
        ts: Date.now(),
      });
    }
  } else {
    input.emit({
      type: "sponsor_call",
      agentId: "scout",
      call: kalibrFixtureCall("infer_icp", Date.now(), "no ANTHROPIC_API_KEY"),
      ts: Date.now(),
    });
    for (const line of [
      "Fetching site with Apify website-content-crawler…",
      "Parsing hero headline and customer proof snippets…",
      "Cross-referencing integration badges and hiring titles…",
      "Synthesizing ICP: RevOps leaders at Series B+ SaaS.",
    ]) {
      await new Promise((r) => setTimeout(r, 380));
      input.emit({
        type: "agent_reasoning",
        agentId: "scout",
        delta: line + "\n",
        ts: Date.now(),
      });
    }
  }

  const output: ScoutOutput = {
    icp,
    summary,
    scrape: {
      url: scrape.data.url,
      title: scrape.data.title,
      description: scrape.data.meta.description,
    },
  };

  input.emit({
    type: "agent_output",
    agentId: "scout",
    output,
    ts: Date.now(),
  });
  input.emit({
    type: "agent_status",
    agentId: "scout",
    status: "completed",
    ts: Date.now(),
  });
  return output;
}
