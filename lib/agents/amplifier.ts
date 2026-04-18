import type { AdVariant, Campaign, ICP, RunEvent } from "../types";
import {
  CLAUDE_MODEL,
  extractTaggedJSON,
  hasAnthropic,
  streamClaudeText,
} from "../anthropic";
import { kalibrFixtureCall, routeWithKalibr } from "../kalibr";

export interface AmplifierInput {
  runId: string;
  icp: ICP;
  emit: (event: RunEvent) => void;
}

export interface AmplifierOutput {
  campaign: Campaign;
}

const CAMPAIGN_TEMPLATE: Omit<Campaign, "name" | "audienceSize"> = {
  id: "camp_8af2c1",
  platform: "meta",
  status: "draft",
  budgetDailyUsd: 50,
  creativeUrls: [
    "https://cdn.reverseicp.demo/creative/revops-hero-01.png",
    "https://cdn.reverseicp.demo/creative/revops-quote-02.png",
    "https://cdn.reverseicp.demo/creative/revops-bento-03.png",
  ],
};

const AMPLIFIER_SYSTEM = `You are Amplifier on the Reverse ICP Engine.
Given an ICP, draft 3 Meta ad creative variants that retarget the ICP's buying personas.

Each variant must have a distinct angle — do NOT repeat angles. Pick from: pain-point, proof, POV/contrarian, ROI, peer-validation, feature-first, urgency.

Constraints per variant:
- headline: ≤ 50 chars, specific, no hype words
- body: ≤ 120 chars, one tight value prop grounded in an ICP pain point
- cta: ≤ 22 chars, specific action (e.g. "See the 2-min walkthrough")
- angle: 1-3 word tag describing the approach (e.g. "Pain-first", "Peer proof")

Stream one line per variant like "[1] angle: Pain-first — hook on RevOps backlog". Then emit JSON:

<ads>
[{"headline": string, "body": string, "cta": string, "angle": string}, ...]
</ads>

Exactly 3 variants. Nothing after the closing tag.`;

function buildAmplifierPrompt(icp: ICP): string {
  return `ICP:\n${JSON.stringify(icp, null, 2)}\n\nDraft 3 distinct Meta ad variants for this ICP. Stream angle rationales, then emit <ads> JSON.`;
}

function isValidVariant(v: unknown): v is AdVariant {
  const o = v as AdVariant;
  return (
    typeof o === "object" &&
    o !== null &&
    typeof o.headline === "string" &&
    typeof o.body === "string" &&
    typeof o.cta === "string" &&
    typeof o.angle === "string" &&
    o.headline.trim().length > 0 &&
    o.body.trim().length > 0
  );
}

const FALLBACK_VARIANTS: AdVariant[] = [
  {
    angle: "Pain-first",
    headline: "Ship GTM plays in hours",
    body: "Your RevOps backlog is slowing every outbound test. Stop waiting on engineering.",
    cta: "See the 2-min walkthrough",
  },
  {
    angle: "Peer proof",
    headline: "How Ramp cut iteration 10x",
    body: "Three Series B RevOps teams compressed outbound cycles from weeks to hours.",
    cta: "Read the teardowns",
  },
  {
    angle: "POV",
    headline: "Stop buying more SDR tools",
    body: "The tool stack isn't the bottleneck — experimentation speed is. Prove it in a week.",
    cta: "Book the 15-min intro",
  },
];

export async function runAmplifier(
  input: AmplifierInput
): Promise<AmplifierOutput> {
  input.emit({
    type: "agent_status",
    agentId: "amplifier",
    status: "running",
    ts: Date.now(),
  });

  input.emit({
    type: "agent_reasoning",
    agentId: "amplifier",
    delta: `Composing Meta audience: ${input.icp.personas
      .map((p) => p.title)
      .join(" / ")} · ${input.icp.companySize}\n`,
    ts: Date.now(),
  });

  let variants: AdVariant[] = FALLBACK_VARIANTS;

  if (hasAnthropic()) {
    try {
      const routed = await routeWithKalibr("draft_ads", () =>
        streamClaudeText({
          system: AMPLIFIER_SYSTEM,
          prompt: buildAmplifierPrompt(input.icp),
          maxTokens: 1800,
          onDelta: (delta) =>
            input.emit({
              type: "agent_reasoning",
              agentId: "amplifier",
              delta,
              ts: Date.now(),
            }),
          onUsage: (usage) =>
            input.emit({
              type: "claude_usage",
              agentId: "amplifier",
              goal: "draft_ads",
              model: CLAUDE_MODEL,
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              ts: Date.now(),
            }),
        })
      );
      input.emit({
        type: "sponsor_call",
        agentId: "amplifier",
        call: routed.call,
        ts: Date.now(),
      });
      const parsed = extractTaggedJSON<AdVariant[]>(routed.result, "ads");
      const valid = Array.isArray(parsed) ? parsed.filter(isValidVariant) : [];
      if (valid.length >= 1) {
        variants = valid.slice(0, 3);
      }
    } catch (err) {
      input.emit({
        type: "sponsor_call",
        agentId: "amplifier",
        call: kalibrFixtureCall("draft_ads", Date.now(), "claude unreachable"),
        ts: Date.now(),
      });
      input.emit({
        type: "agent_reasoning",
        agentId: "amplifier",
        delta: `\n[Claude error — using fixture ad variants: ${
          err instanceof Error ? err.message : String(err)
        }]\n`,
        ts: Date.now(),
      });
    }
  } else {
    input.emit({
      type: "sponsor_call",
      agentId: "amplifier",
      call: kalibrFixtureCall("draft_ads", Date.now(), "no ANTHROPIC_API_KEY"),
      ts: Date.now(),
    });
  }

  const audienceSize = 42_300;
  const campaign: Campaign = {
    ...CAMPAIGN_TEMPLATE,
    name: `Reverse-ICP · ${input.icp.personas[0]?.title ?? "ICP"} · ${input.icp.companySize}`,
    audienceSize,
    adVariants: variants,
  };

  input.emit({
    type: "agent_reasoning",
    agentId: "amplifier",
    delta: `\nCampaign ${campaign.id} drafted · ${variants.length} ad variants · audience ${audienceSize.toLocaleString()} · $${campaign.budgetDailyUsd}/day cap\n`,
    ts: Date.now(),
  });
  input.emit({
    type: "funnel_update",
    metric: "reach",
    value: audienceSize,
    ts: Date.now(),
  });

  const output: AmplifierOutput = { campaign };
  input.emit({
    type: "agent_output",
    agentId: "amplifier",
    output,
    ts: Date.now(),
  });
  input.emit({
    type: "agent_status",
    agentId: "amplifier",
    status: "completed",
    ts: Date.now(),
  });
  return output;
}
