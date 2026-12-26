import crypto from "crypto";
import fs from "fs";
import path from "path";
import { evaluateGate, validateWaiverInput } from "@/lib/core/gate";
import { runReviewPipeline } from "@/lib/core/pipeline";
import { PRESET_SCENARIOS } from "@/lib/scenarios";
import type {
  AuditLogEntry,
  BreakGlassWaiver,
  FaultMode,
  ProviderName,
  PullRequestRecord,
  RuntimeStore,
  WaiverScope,
} from "@/lib/types";

const RUNTIME_DIR = path.resolve(process.cwd(), "data/runtime");
const STORE_PATH = path.join(RUNTIME_DIR, "store.json");
const AUDIT_PATH = path.join(RUNTIME_DIR, "audit-log.json");

function ensureRuntimeDir() {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
}

function clonePresets(): PullRequestRecord[] {
  return JSON.parse(JSON.stringify(PRESET_SCENARIOS)) as PullRequestRecord[];
}

function readAuditLog(): AuditLogEntry[] {
  ensureRuntimeDir();
  if (!fs.existsSync(AUDIT_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(AUDIT_PATH, "utf8")) as AuditLogEntry[];
  } catch {
    return [];
  }
}

function appendAudit(entry: Omit<AuditLogEntry, "id" | "timestamp">): AuditLogEntry {
  const full: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const log = readAuditLog();
  log.unshift(full);
  ensureRuntimeDir();
  fs.writeFileSync(AUDIT_PATH, JSON.stringify(log, null, 2), "utf8");
  return full;
}

export function loadStore(): RuntimeStore {
  ensureRuntimeDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial: RuntimeStore = {
      prs: clonePresets(),
      auditLog: [],
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as RuntimeStore;
  raw.auditLog = readAuditLog();
  return raw;
}

function saveStore(prs: PullRequestRecord[]): RuntimeStore {
  ensureRuntimeDir();
  const auditLog = readAuditLog();
  const store: RuntimeStore = {
    prs,
    auditLog,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  return store;
}

export async function resetDemoStore(): Promise<RuntimeStore> {
  ensureRuntimeDir();
  fs.writeFileSync(AUDIT_PATH, "[]", "utf8");
  const presets = clonePresets();
  for (const pr of presets) {
    pr.latestReview = await runReviewPipeline({
      prId: pr.id,
      title: pr.title,
      diff: pr.diff,
      waivers: [],
      feedback: {},
      faultMode: pr.id === "pr-105-ai-fault" ? "timeout" : "none",
      timeoutMs: pr.id === "pr-105-ai-fault" ? 150 : 5000,
    });
  }
  return saveStore(presets);
}

export async function ensureHydratedStore(): Promise<RuntimeStore> {
  const store = loadStore();
  const needsRun = store.prs.some((p) => p.latestReview === null);
  if (!needsRun) return store;

  for (const pr of store.prs) {
    if (!pr.latestReview) {
      pr.latestReview = await runReviewPipeline({
        prId: pr.id,
        title: pr.title,
        diff: pr.diff,
        waivers: pr.waivers,
        feedback: pr.feedback,
        faultMode: pr.id === "pr-105-ai-fault" ? "timeout" : "none",
        timeoutMs: pr.id === "pr-105-ai-fault" ? 150 : 5000,
      });
    }
  }
  return saveStore(store.prs);
}

export async function rerunPrReview(params: {
  prId: string;
  customDiff?: string;
  customTitle?: string;
  providerName?: ProviderName;
  faultMode?: FaultMode;
}): Promise<RuntimeStore> {
  const store = await ensureHydratedStore();
  const pr = store.prs.find((p) => p.id === params.prId);
  if (!pr) {
    throw new Error(`未找到 PR：${params.prId}`);
  }
  if (typeof params.customDiff === "string" && params.customDiff.trim()) {
    pr.diff = params.customDiff;
  }
  if (typeof params.customTitle === "string" && params.customTitle.trim()) {
    pr.title = params.customTitle;
  }

  pr.latestReview = await runReviewPipeline({
    prId: pr.id,
    title: pr.title,
    diff: pr.diff,
    waivers: pr.waivers,
    feedback: pr.feedback,
    providerName: params.providerName,
    faultMode: params.faultMode ?? "none",
    timeoutMs: params.faultMode === "timeout" ? 150 : 5000,
  });

  return saveStore(store.prs);
}

export async function createWaiver(params: {
  prId: string;
  scope: WaiverScope;
  targetId: string;
  reason: string;
  actorRole: string;
}): Promise<RuntimeStore> {
  const validation = validateWaiverInput({
    reason: params.reason,
    actorRole: params.actorRole,
  });
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const store = await ensureHydratedStore();
  const pr = store.prs.find((p) => p.id === params.prId);
  if (!pr || !pr.latestReview) {
    throw new Error(`未找到 PR 或尚未完成审查：${params.prId}`);
  }

  const waiver: BreakGlassWaiver = {
    id: `w-${crypto.randomUUID().slice(0, 8)}`,
    scope: params.scope,
    targetId: params.targetId,
    reason: params.reason.trim(),
    actorRole: params.actorRole.trim(),
    createdAt: new Date().toISOString(),
  };

  pr.waivers.push(waiver);
  pr.latestReview.gate = evaluateGate(pr.latestReview.securityFindings, pr.waivers);

  appendAudit({
    action: "waiver_created",
    prId: pr.id,
    actorRole: waiver.actorRole,
    targetId: waiver.targetId,
    detail: `创建 ${waiver.scope} 级豁免：${waiver.reason}`,
  });

  return saveStore(store.prs);
}

export async function revokeWaiver(params: {
  prId: string;
  waiverId: string;
  actorRole: string;
}): Promise<RuntimeStore> {
  const store = await ensureHydratedStore();
  const pr = store.prs.find((p) => p.id === params.prId);
  if (!pr || !pr.latestReview) {
    throw new Error(`未找到 PR：${params.prId}`);
  }
  const waiver = pr.waivers.find((w) => w.id === params.waiverId);
  if (!waiver) {
    throw new Error(`未找到豁免记录：${params.waiverId}`);
  }

  waiver.revokedAt = new Date().toISOString();
  pr.latestReview.gate = evaluateGate(pr.latestReview.securityFindings, pr.waivers);

  appendAudit({
    action: "waiver_revoked",
    prId: pr.id,
    actorRole: params.actorRole || "Security Reviewer",
    targetId: waiver.id,
    detail: `撤销豁免 ${waiver.id}，门禁状态重新评估为 ${pr.latestReview.gate.verdict}`,
  });

  return saveStore(store.prs);
}

export async function submitCommentFeedback(params: {
  prId: string;
  commentId: string;
  feedback: "accepted" | "dismissed";
}): Promise<RuntimeStore> {
  const store = await ensureHydratedStore();
  const pr = store.prs.find((p) => p.id === params.prId);
  if (!pr || !pr.latestReview) {
    throw new Error(`未找到 PR：${params.prId}`);
  }

  pr.feedback[params.commentId] = params.feedback;
  const comment = pr.latestReview.aiReview.comments.find((c) => c.id === params.commentId);
  if (comment) comment.feedback = params.feedback;

  appendAudit({
    action: "comment_feedback",
    prId: pr.id,
    actorRole: "Developer",
    targetId: params.commentId,
    detail: `标记 AI 建议为 ${params.feedback === "accepted" ? "采纳" : "无用"}`,
  });

  return saveStore(store.prs);
}

export async function mergePr(params: { prId: string }): Promise<RuntimeStore> {
  const store = await ensureHydratedStore();
  const pr = store.prs.find((p) => p.id === params.prId);
  if (!pr || !pr.latestReview) {
    throw new Error(`未找到 PR：${params.prId}`);
  }

  if (pr.latestReview.gate.verdict === "blocked") {
    throw new Error("Security Gate 仍处于阻断状态，禁止合并。");
  }

  pr.mergedAt = new Date().toISOString();
  pr.mergedWithWaiver = pr.latestReview.gate.verdict === "waived";

  appendAudit({
    action: "pr_merged",
    prId: pr.id,
    actorRole: "Developer",
    detail: pr.mergedWithWaiver
      ? "通过 Break-Glass Waiver 豁免合并"
      : "Security Gate 通过，正常合并",
  });

  return saveStore(store.prs);
}
