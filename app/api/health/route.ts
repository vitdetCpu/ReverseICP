import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    apify: Boolean(process.env.APIFY_TOKEN),
    minds: Boolean(process.env.MINDS_API_KEY),
    kalibr: Boolean(process.env.KALIBR_API_KEY),
  });
}
