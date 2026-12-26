import type { AppState } from "./schemas";

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number((sorted[idx] ?? 0).toFixed(2));
}

export interface AggregatedMetrics {
  total_incidents: number;
  total_alerts: number;
  dispatch_p50_ms: number;
  dispatch_p95_ms: number;
  p0_normal_p95_ms: number;
  p0_slow_p95_ms: number;
  reassignment_count: number;
  reassignment_rate: number;
  helpful_count: number;
  not_helpful_count: number;
  helpful_rate: number;
  total_dropped_citations: number;
}

export function computeMetrics(state: AppState): AggregatedMetrics {
  const dispatchAll = state.incidents.map((i) => i.dispatch_ms);
  const p0Normal = state.incidents
    .filter((i) => i.severity === "P0" && i.dispatch_fault_mode === "normal")
    .map((i) => i.dispatch_ms);
  const p0Slow = state.incidents
    .filter((i) => i.severity === "P0" && i.dispatch_fault_mode !== "normal")
    .map((i) => i.dispatch_ms);

  const totalIncidents = state.incidents.length;
  const reassignmentCount = state.reassignments.length;
  const helpfulCount = state.feedbacks.filter((f) => f.vote === "helpful").length;
  const notHelpfulCount = state.feedbacks.filter((f) => f.vote === "not_helpful").length;
  const feedbackTotal = helpfulCount + notHelpfulCount;

  const totalDropped = state.incidents.reduce(
    (sum, inc) => sum + (inc.rca_output?.guard_summary.dropped_count ?? 0),
    0,
  );

  return {
    total_incidents: totalIncidents,
    total_alerts: state.alerts.length,
    dispatch_p50_ms: percentile(dispatchAll, 50),
    dispatch_p95_ms: percentile(dispatchAll, 95),
    p0_normal_p95_ms: percentile(p0Normal, 95),
    p0_slow_p95_ms: percentile(p0Slow, 95),
    reassignment_count: reassignmentCount,
    reassignment_rate:
      totalIncidents > 0 ? Number((reassignmentCount / totalIncidents).toFixed(3)) : 0,
    helpful_count: helpfulCount,
    not_helpful_count: notHelpfulCount,
    helpful_rate:
      feedbackTotal > 0 ? Number((helpfulCount / feedbackTotal).toFixed(3)) : 0,
    total_dropped_citations: totalDropped,
  };
}
