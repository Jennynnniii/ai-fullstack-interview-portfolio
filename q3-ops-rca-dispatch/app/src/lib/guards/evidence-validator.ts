import crypto from "node:crypto";
import type {
  LogEntry,
  RcaHypothesisValidated,
  RcaRawOutput,
  RcaValidatedOutput,
} from "../core/schemas";

export interface ValidateEvidenceOptions {
  raw: RcaRawOutput;
  windowLogs: LogEntry[];
  now?: string;
}

/**
 * 确定性证据白名单校验器（硬约束 1 的代码层强制点）：
 * 1. 仅以本次降噪日志窗口中的 log_id 集合作为合法白名单；
 * 2. 剔除所有不在白名单内的 log_id，并记录到 dropped_log_ids；
 * 3. 若某条假设剔除后无有效 log_id，强制标记为 insufficient_evidence 且置信度硬锁为 low；
 * 4. 若全部假设均无有效证据，整单 RCA 降级为 degraded / insufficient_evidence。
 * 严禁按用例 ID 或评测专属词硬编码。
 */
export function validateEvidence(options: ValidateEvidenceOptions): RcaValidatedOutput {
  const { raw, windowLogs, now = new Date().toISOString() } = options;
  const whitelist = new Set(windowLogs.map((entry) => entry.log_id));

  let totalCited = 0;
  let verifiedCount = 0;
  const allDropped = new Set<string>();
  let downgradedHypotheses = 0;

  const hypotheses: RcaHypothesisValidated[] = raw.hypotheses.map((hyp, index) => {
    const uniqueCited = Array.from(new Set(hyp.evidence_log_ids));
    const verified: string[] = [];
    const dropped: string[] = [];

    for (const logId of uniqueCited) {
      totalCited += 1;
      if (whitelist.has(logId)) {
        verified.push(logId);
        verifiedCount += 1;
      } else {
        dropped.push(logId);
        allDropped.add(logId);
      }
    }

    const originalConfidence = hyp.confidence;
    let confidence = originalConfidence;
    let evidenceStatus: RcaHypothesisValidated["evidence_status"];
    let title = hyp.title;
    let summary = hyp.summary;
    let downgradedReason: string | undefined;

    if (verified.length === 0) {
      evidenceStatus = "insufficient_evidence";
      confidence = "low";
      downgradedHypotheses += 1;
      downgradedReason =
        dropped.length > 0
          ? `引用的 ${dropped.length} 条日志 ID 不存在于本次降噪窗口，已全部剔除并降级`
          : "未附带任何有效日志行作为证据，已强制降级为证据不足";
      if (!title.includes("证据不足")) {
        title = `证据不足，需人工排查（原假设：${hyp.title}）`;
      }
      summary = `${hyp.summary}（校验器降级：无有效日志行证据，置信度已锁定为 low）`;
    } else if (dropped.length > 0) {
      evidenceStatus = "partial_dropped";
      downgradedReason = `已剔除 ${dropped.length} 条不在本次日志窗口白名单内的引用`;
    } else {
      evidenceStatus = "verified";
    }

    return {
      ...hyp,
      id: `hyp-${index + 1}-${crypto.randomBytes(2).toString("hex")}`,
      title,
      summary,
      confidence,
      original_confidence: originalConfidence,
      evidence_log_ids: verified,
      verified_log_ids: verified,
      dropped_log_ids: dropped,
      evidence_status: evidenceStatus,
      downgraded_reason: downgradedReason,
    };
  });

  const hasSupportedHypothesis = hypotheses.some(
    (h) => h.verified_log_ids.length > 0 && h.evidence_status !== "insufficient_evidence",
  );

  const isDegraded =
    raw.overall_status === "insufficient_evidence" ||
    hypotheses.length === 0 ||
    !hasSupportedHypothesis;

  // 若模型本身声明 insufficient_evidence 但有空假设，保证至少一条明确的降级说明
  const finalHypotheses: RcaHypothesisValidated[] =
    hypotheses.length === 0
      ? [
          {
            id: `hyp-1-${crypto.randomBytes(2).toString("hex")}`,
            title: "证据不足，需人工排查",
            summary: "本次降噪日志窗口中缺少可支撑根因判断的有效日志证据，请人工进一步排查。",
            category: "insufficient_evidence",
            confidence: "low",
            original_confidence: "low",
            evidence_log_ids: [],
            verified_log_ids: [],
            dropped_log_ids: [],
            evidence_status: "insufficient_evidence",
            reasoning: "未生成具备有效 log_id 支撑的根因假设。",
            suggested_actions: ["扩大日志时间窗或开启更细粒度采样后人工排查"],
            downgraded_reason: "无有效证据支撑",
          },
        ]
      : hypotheses;

  const droppedList = Array.from(allDropped);

  return {
    status: isDegraded ? "degraded" : "completed",
    overall_status: isDegraded ? "insufficient_evidence" : "supported",
    summary: isDegraded
      ? `证据不足，需人工排查。${raw.summary}`
      : droppedList.length > 0
        ? `${raw.summary}（校验器已剔除 ${droppedList.length} 条无效日志引用）`
        : raw.summary,
    hypotheses: finalHypotheses,
    guard_summary: {
      total_cited: totalCited,
      verified_count: verifiedCount,
      dropped_count: droppedList.length,
      dropped_log_ids: droppedList,
      downgraded_hypotheses: downgradedHypotheses,
    },
    degrade_reason: isDegraded
      ? droppedList.length > 0
        ? "有效证据被全部剔除或缺失，已诚实降级"
        : "降噪日志窗口信息不足以支持确定性根因推断"
      : undefined,
    generated_at: now,
  };
}
