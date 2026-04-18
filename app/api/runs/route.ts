import { NextResponse } from "next/server";
import { createRun } from "@/lib/store";
import { orchestrateRun } from "@/lib/orchestrator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_OUTBOUND = 5;
const MAX_OUTBOUND = 15;

export async function POST(req: Request) {
  let body: { url?: string; outboundLimit?: number } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const url = (body.url ?? "").trim();
  if (!url) {
    return NextResponse.json({ error: "url required" }, { status: 400 });
  }

  let normalized = url;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  const requested = Number(body.outboundLimit);
  const outboundLimit = Number.isFinite(requested)
    ? Math.max(1, Math.min(MAX_OUTBOUND, Math.floor(requested)))
    : DEFAULT_OUTBOUND;

  const run = createRun(normalized, outboundLimit);
  void orchestrateRun(run.id, normalized, outboundLimit).catch((err) => {
    console.error("[runs POST] orchestrator threw", err);
  });

  return NextResponse.json({ runId: run.id, url: run.url, outboundLimit });
}
