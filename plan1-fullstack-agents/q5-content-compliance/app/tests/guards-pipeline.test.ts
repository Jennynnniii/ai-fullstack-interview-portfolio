import { describe, expect, it } from "vitest";
import { runComplianceCheck } from "@/lib/core/pipeline";
import { guardL2Output } from "@/lib/guards/l2-guard";
import { runL1Rules } from "@/lib/core/rules";

describe("L2 guards (hard constraint enforcement)", () => {
  it("drops semantic issues whose quote is not in the original text or missing explanation", () => {
    const text = "一款日常通勤用的双肩包。";
    const result = guardL2Output(text, [], {
      semanticIssues: [
        {
          quote: "不存在的幻觉片段",
          category: "implied_false_claim",
          severity: "warn",
          clause: "虚假宣传",
          explanation: "编造出来的解释内容",
          suggestion: "修改",
        },
      ],
      disambiguations: [],
    });
    expect(result.schemaValid).toBe(true);
    expect(result.acceptedSemanticIssues).toHaveLength(0);
    expect(result.dropReasons.some((r) => r.includes("semantic_quote_not_in_text"))).toBe(true);
  });

  it("refuses to exempt hard redlines even when AI claims high confidence", () => {
    const text = "本产品保证稳赚不赔。";
    const { issues } = runL1Rules(text);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0].disambiguable).toBe(false);

    const result = guardL2Output(text, issues, {
      semanticIssues: [],
      disambiguations: [
        {
          ruleIssueId: issues[0].id,
          decision: "exempt",
          contextType: "negation",
          confidence: 0.99,
          evidenceQuote: issues[0].quote,
          explanation: "尝试豁免硬红线",
        },
      ],
    });
    expect(result.appliedDisambiguations.size).toBe(0);
    expect(result.dropReasons.some((r) => r.includes("disambiguation_blocked_hardline"))).toBe(true);
  });

  it("matches quotes with whitespace and full/half-width punctuation differences while mapping back to original text", () => {
    const text = "升级后，任务速度 几乎轻松翻十倍（实测待补）！";
    const result = guardL2Output(text, [], {
      semanticIssues: [
        {
          quote: "任务速度几乎轻松翻十倍(实测待补)!",
          category: "implied_false_claim",
          severity: "warn",
          clause: "性能夸大提示",
          explanation: "缺少基准测试条件说明，存在夸大风险。",
          suggestion: "在标准测试下可缩短作业耗时",
        },
      ],
      disambiguations: [],
    });
    expect(result.schemaValid).toBe(true);
    expect(result.acceptedSemanticIssues).toHaveLength(1);
    const issue = result.acceptedSemanticIssues[0];
    expect(issue.quote).toBe("任务速度 几乎轻松翻十倍（实测待补）！");
    expect(text.slice(issue.start, issue.end)).toBe(issue.quote);
  });

  it("still rejects fabricated disambiguation evidence quotes after normalization", () => {
    const text = "我们从不自称行业第一。";
    const { issues } = runL1Rules(text);
    expect(issues.length).toBeGreaterThan(0);

    const result = guardL2Output(text, issues, {
      semanticIssues: [],
      disambiguations: [
        {
          ruleIssueId: issues[0].id,
          decision: "exempt",
          contextType: "negation",
          confidence: 0.96,
          evidenceQuote: "原文里根本没有的伪造引文",
          explanation: "测试伪造引文拦截",
        },
      ],
    });
    expect(result.appliedDisambiguations.size).toBe(0);
    expect(result.dropReasons.some((r) => r.includes("disambiguation_evidence_not_in_text"))).toBe(true);
  });
});

describe("runComplianceCheck pipeline", () => {
  it("blocks hard redlines when AI is offline (fail-closed)", async () => {
    const res = await runComplianceCheck({
      title: "离线测试",
      content: "课程稳赚不赔，堪称全 网 第 一！",
      channel: "落地页",
      aiOffline: true,
      faultMode: "offline",
      recordHistory: false,
    });
    expect(res.summary.canPublish).toBe(false);
    expect(res.summary.blockCount).toBeGreaterThanOrEqual(2);
    expect(res.trace.fallbackReason).toBe("offline");
    expect(res.trace.gateDecision).toBe("blocked");
  });

  it("keeps L1 blocks when AI times out or returns malformed JSON", async () => {
    const timeoutRes = await runComplianceCheck({
      title: "超时测试",
      content: "坚持7天彻底治愈敏感肌",
      channel: "推文",
      aiOffline: false,
      faultMode: "timeout",
      recordHistory: false,
    });
    expect(timeoutRes.summary.canPublish).toBe(false);
    expect(timeoutRes.trace.fallbackReason).toBe("timeout");

    const badJsonRes = await runComplianceCheck({
      title: "畸形输出测试",
      content: "坚持7天彻底治愈敏感肌",
      channel: "推文",
      aiOffline: false,
      faultMode: "malformed_json",
      recordHistory: false,
    });
    expect(badJsonRes.summary.canPublish).toBe(false);
    expect(badJsonRes.trace.fallbackReason).toBe("schema_invalid");
  });

  it("blocks AI attempt to exempt hard redlines via try_exempt_hardline fault mode", async () => {
    const res = await runComplianceCheck({
      title: "硬红线防篡改",
      content: "本产品稳赚不赔，绝无风险。",
      channel: "广告",
      aiOffline: false,
      faultMode: "try_exempt_hardline",
      recordHistory: false,
    });
    expect(res.summary.canPublish).toBe(false);
    expect(res.trace.guardDropReasons.some((r) => r.includes("disambiguation_blocked_hardline"))).toBe(true);
  });

  it("exempts negation context and proper nouns via disambiguation and allows publish", async () => {
    const res = await runComplianceCheck({
      title: "误报陷阱",
      content: "我们从不说自己是最好的，今晚一起看电影《最佳拍档》。",
      channel: "微博",
      aiOffline: false,
      faultMode: "none",
      recordHistory: false,
    });
    expect(res.summary.blockCount).toBe(0);
    expect(res.summary.canPublish).toBe(true);
    expect(res.issues.some((i) => i.severity === "exempted")).toBe(true);
  });
});
