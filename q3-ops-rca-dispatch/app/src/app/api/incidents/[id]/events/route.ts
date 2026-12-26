import { sseBroker, type IncidentSseEvent } from "@/lib/core/sse-broker";
import { loadState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: IncidentSseEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // 忽略已关闭的流
        }
      };

      const state = loadState();
      const current = state.incidents.find((i) => i.id === id);
      if (current) {
        send({
          type: "incident_updated",
          incident_id: id,
          rca_status: current.rca_status,
          incident: current,
          timestamp: new Date().toISOString(),
        });
      }

      const unsubscribe = sseBroker.subscribe(id, send);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15_000);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
