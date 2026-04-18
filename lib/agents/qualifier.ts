import type { ICP, Prospect, RunEvent, ScoredProspect } from "../types";
import {
  CLAUDE_MODEL,
  extractTaggedJSON,
  hasAnthropic,
  streamClaudeText,
} from "../anthropic";
import { kalibrFixtureCall, routeWithKalibr } from "../kalibr";

export interface QualifierInput {
  runId: string;
  icp: ICP;
  prospects: Prospect[];
  emit: (event: RunEvent) => void;
}

export interface QualifierOutput {
  scored: ScoredProspect[];
}

const QUALIFY_THRESHOLD = 75;

const QUALIFIER_SYSTEM = `You are Qualifier on the Reverse ICP Engine.
Given an ICP and a list of prospects, score each prospect 0-100 against ICP fit with a tight 1-sentence reason.

Scoring guidance:
- 90-100: textbook ICP (title, company stage, pain match)
- 75-89: strong fit, minor gaps
- 60-74: partial fit (title matches but stage/industry off)
- <60: weak fit

Stream reasoning as you go, one prospect per line in this format:
"{name} · {company} → {score}/100 · {reason}"

After scoring every prospect, emit a JSON array wrapped in <scores>...</scores>:
[{"id": string, "score": number, "reasoning": string}]
Nothing after the closing tag.`;

function buildQualifierPrompt(icp: ICP, prospects: Prospect[]): string {
  return `ICP:\n${JSON.stringify(
    icp,
    null,
    2
  )}\n\nProspects (${prospects.length}):\n${JSON.stringify(
    prospects.map((p) => ({
      id: p.id,
      name: p.name,
      title: p.title,
      company: p.company,
      bio: p.bio,
    })),
    null,
    2
  )}\n\nScore each prospect. Stream one line per prospect, then emit <scores> JSON.`;
}

interface RawScore {
  id: string;
  score: number;
  reasoning: string;
}

const FIXTURE_SCORES: Record<string, { score: number; reasoning: string }> = {
  p1: { score: 94, reasoning: "VP RevOps at Ramp — textbook ICP, strong integrations match." },
  p2: { score: 91, reasoning: "Growth eng lead at Clay — buys experimentation tooling." },
  p3: { score: 88, reasoning: "Head of Outbound at Vanta — Tier-1 reply rate pain matches." },
  p4: { score: 85, reasoning: "Rev strategy at Apollo — owns outbound tooling budget." },
  p5: { score: 83, reasoning: "VP GTM Eng at Harvey — hiring growth engineers now." },
  p6: { score: 77, reasoning: "Marketing ops @ Jasper — Segment+dbt+Census stack aligns." },
  p7: { score: 75, reasoning: "Head of SDRs @ Writer — ramp-time and playbook obsessed." },
  p8: { score: 72, reasoning: "VP RevOps Runway — right title, earlier-stage budget risk." },
  p9: { score: 70, reasoning: "CoS Revenue @ Notion — influencer, not direct buyer." },
  p10: { score: 68, reasoning: "Growth lead @ Retool — PLG-heavy, outbound is secondary." },
  p11: { score: 87, reasoning: "RevOps lead @ Linear — building GTM OS, craft-aligned." },
  p12: { score: 65, reasoning: "VP Growth Vercel — mostly PLG, outbound motion nascent." },
  p13: { score: 74, reasoning: "Rev strategy Rippling — enterprise outbound mandate." },
  p14: { score: 71, reasoning: "Staff eng Stripe — builder persona, long sales cycle." },
  p15: { score: 69, reasoning: "Demand gen Pilot — paid+outbound interface owner." },
};

export async function runQualifier(
  input: QualifierInput
): Promise<QualifierOutput> {
  input.emit({
    type: "agent_status",
    agentId: "qualifier",
    status: "running",
    ts: Date.now(),
  });

  const scored: ScoredProspect[] = [];

  if (hasAnthropic()) {
    let claudeText = "";
    try {
      // ~250 tokens per prospect (streamed scoring line + JSON entry), plus
      // budget for framing. Scales safely from 5 to 15 prospects.
      const qualifierMaxTokens = Math.min(8000, 600 + input.prospects.length * 300);
      const routed = await routeWithKalibr("score_prospects", () =>
        streamClaudeText({
          system: QUALIFIER_SYSTEM,
          prompt: buildQualifierPrompt(input.icp, input.prospects),
          maxTokens: qualifierMaxTokens,
          onDelta: (delta) =>
            input.emit({
              type: "agent_reasoning",
              agentId: "qualifier",
              delta,
              ts: Date.now(),
            }),
          onUsage: (usage) =>
            input.emit({
              type: "claude_usage",
              agentId: "qualifier",
              goal: "score_prospects",
              model: CLAUDE_MODEL,
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              ts: Date.now(),
            }),
        })
      );
      claudeText = routed.result;
      input.emit({
        type: "sponsor_call",
        agentId: "qualifier",
        call: routed.call,
        ts: Date.now(),
      });
    } catch (err) {
      input.emit({
        type: "sponsor_call",
        agentId: "qualifier",
        call: kalibrFixtureCall(
          "score_prospects",
          Date.now(),
          "claude unreachable"
        ),
        ts: Date.now(),
      });
      input.emit({
        type: "agent_reasoning",
        agentId: "qualifier",
        delta: `\n[Claude error — using fixture: ${
          err instanceof Error ? err.message : String(err)
        }]\n`,
        ts: Date.now(),
      });
    }

    const parsed = extractTaggedJSON<RawScore[]>(claudeText, "scores");
    const isValidScore = (s: unknown): s is RawScore =>
      typeof s === "object" &&
      s !== null &&
      typeof (s as RawScore).id === "string" &&
      typeof (s as RawScore).score === "number" &&
      typeof (s as RawScore).reasoning === "string";
    const validScores = Array.isArray(parsed)
      ? parsed.filter(isValidScore)
      : [];
    if (validScores.length) {
      const byId = new Map(validScores.map((s) => [s.id, s]));
      for (const p of input.prospects) {
        const entry = byId.get(p.id);
        if (entry) {
          scored.push({
            ...p,
            score: Math.max(0, Math.min(100, Math.round(entry.score))),
            reasoning: entry.reasoning,
          });
        } else {
          const fb = FIXTURE_SCORES[p.id] ?? {
            score: 65,
            reasoning: "Partial ICP match on title and company stage.",
          };
          scored.push({ ...p, ...fb });
        }
      }
    }
  }

  if (!scored.length) {
    if (hasAnthropic()) {
      input.emit({
        type: "agent_reasoning",
        agentId: "qualifier",
        delta: "\n[Falling back to fixture scores — Claude output invalid]\n",
        ts: Date.now(),
      });
    } else {
      input.emit({
        type: "sponsor_call",
        agentId: "qualifier",
        call: kalibrFixtureCall(
          "score_prospects",
          Date.now(),
          "no ANTHROPIC_API_KEY"
        ),
        ts: Date.now(),
      });
    }
    for (const p of input.prospects) {
      await new Promise((r) => setTimeout(r, 140));
      const entry =
        FIXTURE_SCORES[p.id] ?? {
          score: 60 + Math.floor(Math.random() * 20),
          reasoning: "Partial ICP match on title and company stage.",
        };
      scored.push({ ...p, ...entry });
      input.emit({
        type: "agent_reasoning",
        agentId: "qualifier",
        delta: `${p.name} · ${p.company} → ${entry.score}/100 · ${entry.reasoning}\n`,
        ts: Date.now(),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const qualified = scored.filter((s) => s.score >= QUALIFY_THRESHOLD).length;
  input.emit({
    type: "funnel_update",
    metric: "qualified",
    value: qualified,
    ts: Date.now(),
  });

  const output: QualifierOutput = { scored };
  input.emit({
    type: "agent_output",
    agentId: "qualifier",
    output,
    ts: Date.now(),
  });
  input.emit({
    type: "agent_status",
    agentId: "qualifier",
    status: "completed",
    ts: Date.now(),
  });
  return output;
}
