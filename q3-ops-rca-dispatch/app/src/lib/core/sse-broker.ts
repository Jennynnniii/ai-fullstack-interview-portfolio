import type { Incident, RcaJobStatus } from "./schemas";

export interface IncidentSseEvent {
  type: "status" | "completed" | "degraded" | "failed" | "incident_updated";
  incident_id: string;
  rca_status: RcaJobStatus;
  incident?: Incident;
  message?: string;
  timestamp: string;
}

type Listener = (event: IncidentSseEvent) => void;

class SseBroker {
  private readonly channels = new Map<string, Set<Listener>>();

  subscribe(incidentId: string, listener: Listener): () => void {
    let set = this.channels.get(incidentId);
    if (!set) {
      set = new Set();
      this.channels.set(incidentId, set);
    }
    set.add(listener);
    return () => {
      const target = this.channels.get(incidentId);
      if (!target) return;
      target.delete(listener);
      if (target.size === 0) {
        this.channels.delete(incidentId);
      }
    };
  }

  publish(event: IncidentSseEvent): void {
    const set = this.channels.get(event.incident_id);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(event);
      } catch {
        // 忽略已断开连接的监听器错误
      }
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __OPS_RCA_SSE_BROKER__: SseBroker | undefined;
}

export const sseBroker =
  globalThis.__OPS_RCA_SSE_BROKER__ ??
  (globalThis.__OPS_RCA_SSE_BROKER__ = new SseBroker());
