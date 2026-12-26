import { describe, expect, it } from "vitest";
import { buildRuleHealthSummary, type RuntimeStore } from "@/lib/core/store";

describe("rule health tuning alerts", () => {
  it("flags rules when fpRate > 10% and hitCount >= 5", () => {
    const mockStore: RuntimeStore = {
      whitelist: [],
      ruleStats: {
        "rule-abs-01": { ruleId: "rule-abs-01", hitCount: 10, fpCount: 2, exemptedCount: 3 },
        "rule-med-01": { ruleId: "rule-med-01", hitCount: 2, fpCount: 1, exemptedCount: 0 },
      },
      falsePositives: [],
      bypassLogs: [],
      publishLogs: [],
      checkCount: 12,
    };
    const summary = buildRuleHealthSummary(mockStore);
    const abs = summary.rules.find((r) => r.ruleId === "rule-abs-01");
    const med = summary.rules.find((r) => r.ruleId === "rule-med-01");

    expect(abs?.fpRate).toBe(0.2);
    expect(abs?.needsTuning).toBe(true);
    expect(med?.needsTuning).toBe(false);
  });
});
