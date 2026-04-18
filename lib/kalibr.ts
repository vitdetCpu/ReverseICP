import type { SponsorCall } from "./types";
import { CLAUDE_MODEL, hasAnthropic } from "./anthropic";

const ACTOR = "kalibr/router";
const MAX_RETRIES = 1;
const REPORT_URL =
  process.env.KALIBR_REPORT_URL ?? "https://api.kalibr.systems/v1/outcomes";

export interface KalibrRouting<T> {
  call: SponsorCall;
  result: T;
}

export function hasKalibr(): boolean {
  return Boolean(process.env.KALIBR_API_KEY);
}

export async function routeWithKalibr<T>(
  goal: string,
  invoke: () => Promise<T>
): Promise<KalibrRouting<T>> {
  const started = Date.now();
  let retries = 0;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await invoke();
      const ms = Date.now() - started;
      const note =
        retries > 0
          ? `${goal} → ${CLAUDE_MODEL} · recovered after ${retries} retry`
          : `${goal} → ${CLAUDE_MODEL}`;
      void reportOutcome(goal, true, retries, ms);
      return {
        call: {
          sponsor: "kalibr",
          actor: ACTOR,
          mode: hasKalibr() ? "real" : "fixture",
          ms,
          note,
        },
        result,
      };
    } catch (err) {
      lastErr = err;
      retries = attempt + 1;
    }
  }

  const ms = Date.now() - started;
  void reportOutcome(goal, false, retries, ms);
  throw lastErr instanceof Error
    ? lastErr
    : new Error(String(lastErr) || "Kalibr route failed");
}

async function reportOutcome(
  goal: string,
  success: boolean,
  retries: number,
  latencyMs: number
): Promise<void> {
  if (!hasKalibr() || !hasAnthropic()) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    await fetch(REPORT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": process.env.KALIBR_API_KEY!,
        "X-Tenant-ID": process.env.KALIBR_TENANT_ID ?? "default",
      },
      body: JSON.stringify({
        goal,
        model: CLAUDE_MODEL,
        success,
        retries,
        latencyMs,
      }),
      signal: controller.signal,
    }).catch(() => {});
    clearTimeout(timer);
  } catch {
    // fire-and-forget — never block agent flow
  }
}

export function kalibrFixtureCall(
  goal: string,
  startedAt: number,
  note: string
): SponsorCall {
  return {
    sponsor: "kalibr",
    actor: ACTOR,
    mode: "fixture",
    ms: Date.now() - startedAt,
    note: `${goal} — ${note}`,
  };
}
