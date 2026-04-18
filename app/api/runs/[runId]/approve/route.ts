import { NextResponse } from "next/server";
import { getRun, resolveApproval } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ runId: string }> }
) {
  const { runId } = await ctx.params;
  if (!getRun(runId)) {
    return NextResponse.json({ error: "run not found" }, { status: 404 });
  }
  let body: {
    approved?: boolean;
    agentId?: string;
    messages?: Array<{ prospectId: string; script: string }>;
  } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const agentId = body.agentId ?? "cloner";
  const edits: Record<string, string> = {};
  if (Array.isArray(body.messages)) {
    for (const m of body.messages) {
      if (
        m &&
        typeof m.prospectId === "string" &&
        typeof m.script === "string" &&
        m.script.trim().length > 0
      ) {
        edits[m.prospectId] = m.script.trim();
      }
    }
  }
  const ok = resolveApproval(
    runId,
    agentId,
    body.approved !== false,
    Object.keys(edits).length ? edits : undefined
  );
  if (!ok) {
    return NextResponse.json(
      { error: "no pending approval" },
      { status: 409 }
    );
  }
  return NextResponse.json({ ok: true });
}
