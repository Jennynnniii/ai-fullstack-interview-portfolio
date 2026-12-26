import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_WHITELIST, L1_RULES } from "./rules";
import type { CheckResult } from "./schemas";

export interface RuleHealthStat {
  readonly ruleId: string;
  readonly hitCount: number;
  readonly fpCount: number;
  readonly exemptedCount: number;
}

export interface FalsePositiveRecord {
  readonly id: string;
  readonly timestamp: string;
  readonly draftId: string;
  readonly ruleId: string;
  readonly quote: string;
  readonly reason: string;
}

export interface BypassRecord {
  readonly id: string;
  readonly timestamp: string;
  readonly draftId: string;
  readonly title: string;
  readonly reason: string;
  readonly blockCount: number;
}

export interface PublishRecord {
  readonly id: string;
  readonly timestamp: string;
  readonly draftId: string;
  readonly title: string;
  readonly mode: "normal" | "bypass";
}

export interface RuntimeStore {
  whitelist: string[];
  ruleStats: Record<string, RuleHealthStat>;
  falsePositives: FalsePositiveRecord[];
  bypassLogs: BypassRecord[];
  publishLogs: PublishRecord[];
  checkCount: number;
}

function getStorePath(): string {
  return path.resolve(process.cwd(), "data/runtime/store.json");
}

function createInitialStore(): RuntimeStore {
  const ruleStats: Record<string, RuleHealthStat> = {};
  for (const r of L1_RULES) {
    ruleStats[r.id] = {
      ruleId: r.id,
      hitCount: 0,
      fpCount: 0,
      exemptedCount: 0,
    };
  }
  return {
    whitelist: [...DEFAULT_WHITELIST],
    ruleStats,
    falsePositives: [],
    bypassLogs: [],
    publishLogs: [],
    checkCount: 0,
  };
}

export function loadStore(): RuntimeStore {
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) {
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<RuntimeStore>;
    const initial = createInitialStore();
    return {
      whitelist: Array.isArray(parsed.whitelist) ? parsed.whitelist : initial.whitelist,
      ruleStats: { ...initial.ruleStats, ...(parsed.ruleStats ?? {}) },
      falsePositives: Array.isArray(parsed.falsePositives) ? parsed.falsePositives : [],
      bypassLogs: Array.isArray(parsed.bypassLogs) ? parsed.bypassLogs : [],
      publishLogs: Array.isArray(parsed.publishLogs) ? parsed.publishLogs : [],
      checkCount: typeof parsed.checkCount === "number" ? parsed.checkCount : 0,
    };
  } catch {
    return createInitialStore();
  }
}

export function saveStore(store: RuntimeStore): void {
  const filePath = getStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), "utf-8");
}

export function resetStore(): RuntimeStore {
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

export function recordCheckResult(result: CheckResult): void {
  const store = loadStore();
  store.checkCount += 1;
  for (const issue of result.issues) {
    if (!issue.ruleId) continue;
    const prev = store.ruleStats[issue.ruleId] ?? {
      ruleId: issue.ruleId,
      hitCount: 0,
      fpCount: 0,
      exemptedCount: 0,
    };
    store.ruleStats[issue.ruleId] = {
      ...prev,
      hitCount: prev.hitCount + 1,
      exemptedCount: prev.exemptedCount + (issue.severity === "exempted" ? 1 : 0),
    };
  }
  saveStore(store);
}

export function recordFalsePositive(params: {
  draftId: string;
  ruleId: string;
  quote: string;
  reason: string;
  addToWhitelist: boolean;
}): RuntimeStore {
  const store = loadStore();
  const prev = store.ruleStats[params.ruleId] ?? {
    ruleId: params.ruleId,
    hitCount: 1,
    fpCount: 0,
    exemptedCount: 0,
  };
  store.ruleStats[params.ruleId] = {
    ...prev,
    fpCount: prev.fpCount + 1,
  };
  store.falsePositives.unshift({
    id: `fp-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    draftId: params.draftId,
    ruleId: params.ruleId,
    quote: params.quote,
    reason: params.reason,
  });
  if (params.addToWhitelist && params.quote.trim() && !store.whitelist.includes(params.quote.trim())) {
    store.whitelist.push(params.quote.trim());
  }
  saveStore(store);
  return store;
}

export function addWhitelistEntry(phrase: string): RuntimeStore {
  const store = loadStore();
  const trimmed = phrase.trim();
  if (trimmed && !store.whitelist.includes(trimmed)) {
    store.whitelist.push(trimmed);
    saveStore(store);
  }
  return store;
}

export function removeWhitelistEntry(phrase: string): RuntimeStore {
  const store = loadStore();
  store.whitelist = store.whitelist.filter((w) => w !== phrase);
  saveStore(store);
  return store;
}

export function recordPublish(params: {
  draftId: string;
  title: string;
  mode: "normal" | "bypass";
  reason?: string;
  blockCount: number;
}): RuntimeStore {
  const store = loadStore();
  const ts = new Date().toISOString();
  store.publishLogs.unshift({
    id: `pub-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: ts,
    draftId: params.draftId,
    title: params.title,
    mode: params.mode,
  });
  if (params.mode === "bypass") {
    store.bypassLogs.unshift({
      id: `bp-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: ts,
      draftId: params.draftId,
      title: params.title,
      reason: params.reason?.trim() || "特批绕过",
      blockCount: params.blockCount,
    });
  }
  saveStore(store);
  return store;
}

export interface RuleHealthView {
  readonly ruleId: string;
  readonly name: string;
  readonly category: string;
  readonly severity: string;
  readonly disambiguable: boolean;
  readonly hitCount: number;
  readonly fpCount: number;
  readonly exemptedCount: number;
  readonly fpRate: number;
  readonly needsTuning: boolean;
}

export function buildRuleHealthSummary(store: RuntimeStore) {
  const rules: RuleHealthView[] = L1_RULES.map((rule) => {
    const stat = store.ruleStats[rule.id] ?? {
      ruleId: rule.id,
      hitCount: 0,
      fpCount: 0,
      exemptedCount: 0,
    };
    const fpRate = stat.hitCount > 0 ? stat.fpCount / stat.hitCount : 0;
    const needsTuning = stat.hitCount >= 5 && fpRate > 0.1;
    return {
      ruleId: rule.id,
      name: rule.name,
      category: rule.category,
      severity: rule.severity,
      disambiguable: rule.disambiguable,
      hitCount: stat.hitCount,
      fpCount: stat.fpCount,
      exemptedCount: stat.exemptedCount,
      fpRate: Number(fpRate.toFixed(4)),
      needsTuning,
    };
  });

  return {
    checkCount: store.checkCount,
    bypassCount: store.bypassLogs.length,
    publishCount: store.publishLogs.length,
    whitelist: store.whitelist,
    rules,
    recentFalsePositives: store.falsePositives.slice(0, 15),
    recentBypasses: store.bypassLogs.slice(0, 15),
  };
}
