import { NextResponse } from "next/server";
import { emit, getRun } from "@/lib/store";
import { buildDraftEmailHtml, hasResend, sendDraftEmail } from "@/lib/outbound/resend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ runId: string }> }
) {
  const { runId } = await ctx.params;
  const run = getRun(runId);
  if (!run) {
    return NextResponse.json({ error: "run not found" }, { status: 404 });
  }

  let body: { messages?: Array<{ prospectId: string; script: string }> } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "messages required" },
      { status: 400 }
    );
  }

  const deliveryEmail = process.env.OUTBOUND_DELIVERY_EMAIL;
  if (!deliveryEmail) {
    return NextResponse.json(
      { error: "OUTBOUND_DELIVERY_EMAIL not configured" },
      { status: 500 }
    );
  }
  if (!hasResend()) {
    return NextResponse.json(
      { error: "RESEND_API_KEY not configured" },
      { status: 500 }
    );
  }

  const scored = run.qualifier?.scored ?? [];
  const byId = new Map(scored.map((p) => [p.id, p]));
  const results: Array<{
    prospectId: string;
    ok: boolean;
    id?: string;
    error?: string;
  }> = [];

  for (const m of body.messages) {
    if (!m?.prospectId || typeof m.script !== "string" || !m.script.trim()) {
      results.push({
        prospectId: m?.prospectId ?? "?",
        ok: false,
        error: "empty script",
      });
      continue;
    }
    const prospect = byId.get(m.prospectId);
    const name = prospect?.name ?? m.prospectId;
    const subject = `[Reverse ICP] Draft to ${name} @ ${prospect?.company ?? "prospect"}`;
    const html = buildDraftEmailHtml({
      script: m.script.trim(),
      prospectName: name,
      prospectTitle: prospect?.title ?? "",
      prospectCompany: prospect?.company ?? "",
      prospectLinkedin: prospect?.linkedinUrl,
      score: prospect?.score,
      sourceUrl: run.url,
    });
    const r = await sendDraftEmail({ to: deliveryEmail, subject, html });
    if (r.ok) {
      results.push({ prospectId: m.prospectId, ok: true, id: r.id });
      emit(runId, {
        type: "agent_reasoning",
        agentId: "cloner",
        delta: `→ Delivered (post-hold) to ${deliveryEmail} · ${name} · id ${r.id?.slice(0, 8) ?? "?"}\n`,
        ts: Date.now(),
      });
      emit(runId, {
        type: "email_delivered",
        prospectId: m.prospectId,
        to: deliveryEmail,
        messageId: r.id ?? "",
        ts: Date.now(),
      });
    } else {
      results.push({ prospectId: m.prospectId, ok: false, error: r.error });
      emit(runId, {
        type: "agent_reasoning",
        agentId: "cloner",
        delta: `→ Delivery failed (post-hold) for ${name}: ${r.error}\n`,
        ts: Date.now(),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    results,
    delivered: results.filter((r) => r.ok).length,
  });
}
