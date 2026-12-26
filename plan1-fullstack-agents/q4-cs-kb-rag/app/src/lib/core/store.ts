import fs from "fs";
import path from "path";
import crypto from "crypto";
import type {
  AskTrace,
  DocumentVersion,
  FeedbackEvent,
  GapTicket,
  GapTicketStatus,
  StructuredEntry,
} from "./types";

const DATA_ROOT = path.resolve(process.cwd(), "data");
const SEED_DIR = path.join(DATA_ROOT, "seed");
const RUNTIME_DIR = path.join(DATA_ROOT, "runtime");

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** 原子写入 JSON：先写临时文件再 rename，避免写入中断导致文件损坏。 */
function atomicWriteJson(filePath: string, data: unknown) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export function loadSeedDocuments(): DocumentVersion[] {
  return readJson<DocumentVersion[]>(path.join(SEED_DIR, "documents.json"), []);
}

export function loadStructuredEntries(): StructuredEntry[] {
  return readJson<StructuredEntry[]>(
    path.join(SEED_DIR, "structured-entries.json"),
    []
  );
}

export function loadAllDocuments(): DocumentVersion[] {
  const seed = loadSeedDocuments();
  const added = readJson<DocumentVersion[]>(
    path.join(RUNTIME_DIR, "documents.json"),
    []
  );
  return [...seed, ...added];
}

export function addDocumentVersion(doc: DocumentVersion): DocumentVersion {
  const filePath = path.join(RUNTIME_DIR, "documents.json");
  const existing = readJson<DocumentVersion[]>(filePath, []);
  const next = [...existing, doc];
  atomicWriteJson(filePath, next);
  return doc;
}

export function listGapTickets(): GapTicket[] {
  return readJson<GapTicket[]>(path.join(RUNTIME_DIR, "gap-tickets.json"), []);
}

export function createGapTicket(input: {
  query: string;
  refusalLayer: GapTicket["refusalLayer"];
  traceId?: string;
  note?: string;
}): GapTicket {
  const filePath = path.join(RUNTIME_DIR, "gap-tickets.json");
  const existing = listGapTickets();
  const now = new Date().toISOString();
  const ticket: GapTicket = {
    id: `GAP-${String(existing.length + 1).padStart(4, "0")}`,
    query: input.query,
    refusalLayer: input.refusalLayer,
    traceId: input.traceId,
    note: input.note,
    status: "open",
    createdAt: now,
    updatedAt: now,
  };
  atomicWriteJson(filePath, [ticket, ...existing]);
  return ticket;
}

const ALLOWED_GAP_TRANSITIONS: Record<GapTicketStatus, GapTicketStatus[]> = {
  open: ["triaged", "dismissed"],
  triaged: ["resolved", "dismissed"],
  resolved: [],
  dismissed: [],
};

export function transitionGapTicket(
  id: string,
  nextStatus: GapTicketStatus,
  note?: string
): GapTicket {
  const filePath = path.join(RUNTIME_DIR, "gap-tickets.json");
  const existing = listGapTickets();
  const idx = existing.findIndex((t) => t.id === id);
  if (idx === -1) {
    throw new Error(`未找到知识缺口工单: ${id}`);
  }
  const current = existing[idx];
  if (!ALLOWED_GAP_TRANSITIONS[current.status].includes(nextStatus)) {
    throw new Error(
      `非法状态流转: ${current.status} -> ${nextStatus}`
    );
  }
  const updated: GapTicket = {
    ...current,
    status: nextStatus,
    note: note ?? current.note,
    updatedAt: new Date().toISOString(),
  };
  const next = [...existing];
  next[idx] = updated;
  atomicWriteJson(filePath, next);
  return updated;
}

export function listFeedback(): FeedbackEvent[] {
  return readJson<FeedbackEvent[]>(path.join(RUNTIME_DIR, "feedback.json"), []);
}

export function recordFeedback(input: {
  traceId: string;
  query: string;
  type: FeedbackEvent["type"];
  reason?: string;
}): FeedbackEvent {
  const filePath = path.join(RUNTIME_DIR, "feedback.json");
  const existing = listFeedback();
  const event: FeedbackEvent = {
    id: `fb_${crypto.randomBytes(5).toString("hex")}`,
    traceId: input.traceId,
    query: input.query,
    type: input.type,
    reason: input.reason,
    createdAt: new Date().toISOString(),
  };
  atomicWriteJson(filePath, [event, ...existing]);
  return event;
}

export function listTraces(limit = 50): AskTrace[] {
  const all = readJson<AskTrace[]>(path.join(RUNTIME_DIR, "traces.json"), []);
  return all.slice(0, limit);
}

export function appendTrace(trace: AskTrace) {
  const filePath = path.join(RUNTIME_DIR, "traces.json");
  const existing = readJson<AskTrace[]>(filePath, []);
  atomicWriteJson(filePath, [trace, ...existing].slice(0, 200));
}
