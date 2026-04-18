import type { NextRequest } from "next/server";
import { getRun, subscribe } from "@/lib/store";
import type { RunEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sseFormat(event: RunEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ runId: string }> }
) {
  const { runId } = await ctx.params;
  const run = getRun(runId);
  if (!run) {
    return new Response("run not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      safeEnqueue(`retry: 3000\n\n`);
      for (const ev of run.events) safeEnqueue(sseFormat(ev));

      const unsubscribe = subscribe(runId, (event) => {
        safeEnqueue(sseFormat(event));
        if (event.type === "run_complete" || event.type === "run_error") {
          heartbeat && clearInterval(heartbeat);
          try {
            if (!closed) controller.close();
          } catch {}
          closed = true;
        }
      });

      heartbeat = setInterval(() => {
        safeEnqueue(`: ping\n\n`);
      }, 15000);

      cleanup = () => {
        unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        closed = true;
      };

      req.signal.addEventListener("abort", () => {
        cleanup?.();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
