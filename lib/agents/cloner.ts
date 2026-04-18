import type {
  ICP,
  OutboundMessage,
  RunEvent,
  ScoredProspect,
} from "../types";
import { mindsGenerateClone } from "../sponsors/minds";
import {
  CLAUDE_MODEL,
  extractTaggedJSON,
  hasAnthropic,
  streamClaudeText,
} from "../anthropic";
import { kalibrFixtureCall, routeWithKalibr } from "../kalibr";
import { buildDraftEmailHtml, hasResend, sendDraftEmail } from "../outbound/resend";

export interface ClonerInput {
  runId: string;
  icp: ICP;
  scored: ScoredProspect[];
  url: string;
  outboundLimit: number;
  emit: (event: RunEvent) => void;
  requestApproval: () => Promise<{
    approved: boolean;
    edits?: Record<string, string>;
  }>;
}

export interface ClonerOutput {
  messages: OutboundMessage[];
  approved: boolean;
  clone: { videoUrl: string; audioUrl: string; durationSec: number };
}

const CLONER_SYSTEM = `You are Cloner on the Reverse ICP Engine.
Given an ICP and a list of top-ranked prospects, draft a personalized 2-3 sentence outbound script for each.

Voice: direct, curious, founder-to-operator. No corporate fluff, no hype words, no "I noticed"/"I came across" clichés. Each script MUST reference something specific to the prospect (their company, bio detail, or role nuance) — never reuse the same second sentence across prospects. End with a concrete, low-friction ask (e.g., "worth a 15-min intro next week?").

Output format:
1. For each prospect, stream ONE short rationale line: "[{prospectId}] hook: {what you'll lean on}". Do not stream the full script.
2. After all rationale lines, emit the complete JSON array wrapped in <messages>...</messages>:
[{"prospectId": string, "script": string}]

One object per prospect. Nothing after the closing tag.`;

function buildClonerPrompt(icp: ICP, top: ScoredProspect[]): string {
  return `ICP:\n${JSON.stringify(
    icp,
    null,
    2
  )}\n\nTop qualified prospects:\n${JSON.stringify(
    top.map((p) => ({
      prospectId: p.id,
      name: p.name,
      title: p.title,
      company: p.company,
      bio: p.bio,
      score: p.score,
    })),
    null,
    2
  )}\n\nDraft one script per prospect. Stream each draft, then emit <messages> JSON.`;
}

function fallbackScript(p: ScoredProspect, icp: ICP): string {
  const pain = icp.painPoints[0] ?? "outbound experiments ship too slowly";
  return `Hi ${p.name.split(" ")[0]} — saw you lead ${p.title.toLowerCase()} at ${p.company}. Teams at your stage tell us ${pain.toLowerCase()}. We help RevOps ship new outbound plays in hours, not weeks. Worth a 15-min intro?`;
}

interface RawScript {
  prospectId: string;
  script: string;
}

export async function runCloner(input: ClonerInput): Promise<ClonerOutput> {
  input.emit({
    type: "agent_status",
    agentId: "cloner",
    status: "running",
    ts: Date.now(),
  });

  // Always ship top-N by fit score, no hard threshold. Qualifier's score
  // ordering is the ranking; user picked the count on the landing page.
  const limit = Math.max(1, Math.min(15, input.outboundLimit));
  const top = input.scored.slice(0, limit);

  const messages: OutboundMessage[] = [];

  if (hasAnthropic() && top.length) {
    let claudeText = "";
    try {
      // ~400 tokens of output per prospect (rationale line + full script in
      // JSON), plus ~800 budget for preamble + closing tag. Claude truncates
      // if we undershoot, which caused the template-looking fallbacks earlier.
      const clonerMaxTokens = Math.min(8000, 800 + top.length * 500);
      const routed = await routeWithKalibr("draft_outbound", () =>
        streamClaudeText({
          system: CLONER_SYSTEM,
          prompt: buildClonerPrompt(input.icp, top),
          maxTokens: clonerMaxTokens,
          onDelta: (delta) =>
            input.emit({
              type: "agent_reasoning",
              agentId: "cloner",
              delta,
              ts: Date.now(),
            }),
          onUsage: (usage) =>
            input.emit({
              type: "claude_usage",
              agentId: "cloner",
              goal: "draft_outbound",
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
        agentId: "cloner",
        call: routed.call,
        ts: Date.now(),
      });
    } catch (err) {
      input.emit({
        type: "sponsor_call",
        agentId: "cloner",
        call: kalibrFixtureCall(
          "draft_outbound",
          Date.now(),
          "claude unreachable"
        ),
        ts: Date.now(),
      });
      input.emit({
        type: "agent_reasoning",
        agentId: "cloner",
        delta: `\n[Claude error — using fixture: ${
          err instanceof Error ? err.message : String(err)
        }]\n`,
        ts: Date.now(),
      });
    }
    const parsed = extractTaggedJSON<RawScript[]>(claudeText, "messages");
    const isValid = (m: unknown): m is RawScript =>
      typeof m === "object" &&
      m !== null &&
      typeof (m as RawScript).prospectId === "string" &&
      typeof (m as RawScript).script === "string" &&
      (m as RawScript).script.trim().length > 0;
    const validMsgs = Array.isArray(parsed) ? parsed.filter(isValid) : [];
    if (validMsgs.length) {
      const byId = new Map(validMsgs.map((m) => [m.prospectId, m]));
      for (const p of top) {
        const raw = byId.get(p.id);
        messages.push({
          prospectId: p.id,
          script: raw?.script ?? fallbackScript(p, input.icp),
        });
      }
    }
  }

  if (!messages.length) {
    if (!hasAnthropic() && top.length > 0) {
      input.emit({
        type: "sponsor_call",
        agentId: "cloner",
        call: kalibrFixtureCall(
          "draft_outbound",
          Date.now(),
          "no ANTHROPIC_API_KEY"
        ),
        ts: Date.now(),
      });
    }
    for (const p of top) {
      await new Promise((r) => setTimeout(r, 220));
      const script = fallbackScript(p, input.icp);
      messages.push({ prospectId: p.id, script });
      input.emit({
        type: "agent_reasoning",
        agentId: "cloner",
        delta: `Drafted outbound for ${p.id}: ${script.slice(0, 80)}…\n`,
        ts: Date.now(),
      });
    }
  }

  const cloneRes = await mindsGenerateClone(
    messages.map((m) => m.script).join("\n\n")
  );
  input.emit({
    type: "sponsor_call",
    agentId: "cloner",
    call: cloneRes.call,
    ts: Date.now(),
  });
  for (const m of messages) {
    m.videoUrl = cloneRes.data.videoUrl;
    m.audioUrl = cloneRes.data.audioUrl;
  }

  input.emit({
    type: "agent_status",
    agentId: "cloner",
    status: "awaiting_approval",
    ts: Date.now(),
    message: "Review outbound before it sends.",
  });
  input.emit({
    type: "approval_required",
    agentId: "cloner",
    payload: { messages, clone: cloneRes.data },
    ts: Date.now(),
  });

  const { approved, edits } = await input.requestApproval();
  if (edits) {
    for (const m of messages) {
      const updated = edits[m.prospectId];
      if (updated && updated.trim().length > 0) {
        m.script = updated.trim();
      }
    }
  }
  input.emit({
    type: "approval_result",
    agentId: "cloner",
    approved,
    ts: Date.now(),
  });

  if (approved) {
    const deliveryEmail = process.env.OUTBOUND_DELIVERY_EMAIL;
    let sentCount = messages.length;
    if (deliveryEmail && hasResend()) {
      sentCount = 0;
      for (const m of messages) {
        const prospect = input.scored.find((p) => p.id === m.prospectId);
        const name = prospect?.name ?? m.prospectId;
        const subject = `[Reverse ICP] Draft to ${name} @ ${prospect?.company ?? "prospect"}`;
        const html = buildDraftEmailHtml({
          script: m.script,
          prospectName: name,
          prospectTitle: prospect?.title ?? "",
          prospectCompany: prospect?.company ?? "",
          prospectLinkedin: prospect?.linkedinUrl,
          score: prospect?.score,
          sourceUrl: input.url,
          cloneVideoUrl: m.videoUrl,
          durationSec: cloneRes.data.durationSec,
        });
        const r = await sendDraftEmail({ to: deliveryEmail, subject, html });
        input.emit({
          type: "agent_reasoning",
          agentId: "cloner",
          delta: r.ok
            ? `→ Delivered to ${deliveryEmail} · ${name} · id ${r.id?.slice(0, 8) ?? "?"}\n`
            : `→ Delivery failed for ${name}: ${r.error}\n`,
          ts: Date.now(),
        });
        if (r.ok) {
          sentCount++;
          input.emit({
            type: "email_delivered",
            prospectId: m.prospectId,
            to: deliveryEmail,
            messageId: r.id ?? "",
            ts: Date.now(),
          });
        }
      }
    } else {
      input.emit({
        type: "agent_reasoning",
        agentId: "cloner",
        delta: deliveryEmail
          ? `→ Would deliver ${messages.length} emails to ${deliveryEmail} — RESEND_API_KEY not set, skipping real send.\n`
          : `→ No OUTBOUND_DELIVERY_EMAIL configured — outbound logged only.\n`,
        ts: Date.now(),
      });
    }
    input.emit({
      type: "funnel_update",
      metric: "sent",
      value: sentCount,
      ts: Date.now(),
    });
    input.emit({
      type: "agent_status",
      agentId: "cloner",
      status: "completed",
      ts: Date.now(),
      message:
        deliveryEmail && hasResend()
          ? `Sent ${sentCount}/${messages.length} to ${deliveryEmail}.`
          : `Drafted ${messages.length} outbound via Minds clone.`,
    });
  } else {
    input.emit({
      type: "agent_status",
      agentId: "cloner",
      status: "completed",
      ts: Date.now(),
      message: "Outbound held for review. Nothing sent.",
    });
  }

  const output: ClonerOutput = {
    messages,
    approved,
    clone: {
      videoUrl: cloneRes.data.videoUrl,
      audioUrl: cloneRes.data.audioUrl,
      durationSec: cloneRes.data.durationSec,
    },
  };
  input.emit({
    type: "agent_output",
    agentId: "cloner",
    output,
    ts: Date.now(),
  });
  return output;
}
