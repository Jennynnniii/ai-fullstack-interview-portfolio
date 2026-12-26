import { describe, it, expect } from "vitest";
import { parseDiff, buildReviewChunks } from "@/lib/core/diff";
import { scanSecurity } from "@/lib/core/security-scanner";
import { evaluateGate, validateWaiverInput } from "@/lib/core/gate";
import { runReviewPipeline } from "@/lib/core/pipeline";

const NOISE_AND_SRC_DIFF = [
  "diff --git a/package-lock.json b/package-lock.json",
  "--- a/package-lock.json",
  "+++ b/package-lock.json",
  "@@ -1,2 +1,3 @@",
  "+  \"lockfileVersion\": 3",
  "diff --git a/dist/bundle.min.js b/dist/bundle.min.js",
  "--- a/dist/bundle.min.js",
  "+++ b/dist/bundle.min.js",
  "@@ -1,1 +1,2 @@",
  "+var a=1;const token='AKIA1234567890ABCDEF';",
  "diff --git a/src/ui/button.tsx b/src/ui/button.tsx",
  "--- a/src/ui/button.tsx",
  "+++ b/src/ui/button.tsx",
  "@@ -1,2 +1,4 @@",
  " export function Button() {",
  "+  return <button className=\"px-3\">保存</button>;",
  "+}",
].join("\n");

describe("parseDiff & buildReviewChunks", () => {
  it("过滤 lockfile 与构建产物，保留源码文件并提取新增行号", () => {
    const parsed = parseDiff(NOISE_AND_SRC_DIFF);
    expect(parsed.noiseFiles.map((f) => f.path)).toEqual([
      "package-lock.json",
      "dist/bundle.min.js",
    ]);
    expect(parsed.files.map((f) => f.path)).toEqual(["src/ui/button.tsx"]);
    expect(parsed.files[0].addedLines[0].lineNumber).toBe(2);
    expect(parsed.files[0].addedLines[0].content).toContain("保存");
  });

  it("按风险等级降序排列分块，安全敏感路径排在最前", () => {
    const diff = [
      "diff --git a/docs/guide.md b/docs/guide.md",
      "--- a/docs/guide.md",
      "+++ b/docs/guide.md",
      "@@ -1,1 +1,2 @@",
      "+更新说明文档",
      "diff --git a/src/auth/token.ts b/src/auth/token.ts",
      "--- a/src/auth/token.ts",
      "+++ b/src/auth/token.ts",
      "@@ -1,1 +1,2 @@",
      "+export const TTL = 3600;",
    ].join("\n");
    const parsed = parseDiff(diff);
    const chunks = buildReviewChunks(parsed.files, { maxBytes: 100 });
    expect(chunks[0].files[0].path).toBe("src/auth/token.ts");
  });
});

describe("scanSecurity（6 类高危规则 + 通用上下文降噪）", () => {
  it("拦截全部 6 类高危漏洞并标记为 blocking", () => {
    const vulnDiff = [
      "diff --git a/src/service/billing.ts b/src/service/billing.ts",
      "--- a/src/service/billing.ts",
      "+++ b/src/service/billing.ts",
      "@@ -1,1 +1,12 @@",
      "+const apiKey = 'sk-proj-9a8b7c6d5e4f3a2b1c0d9e8f';",
      "+const q = `SELECT * FROM invoices WHERE id = '${req.id}'`;",
      "+exec(`ls -la ${userDir}`);",
      "+return <div dangerouslySetInnerHTML={{ __html: rawHtml }} />;",
      "+process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';",
      "+console.log('user password:', user.password);",
    ].join("\n");

    const parsed = parseDiff(vulnDiff);
    const findings = scanSecurity(parsed);
    const blockingRules = new Set(
      findings.filter((f) => f.status === "blocking").map((f) => f.ruleId)
    );

    expect(blockingRules).toContain("SEC-SECRET");
    expect(blockingRules).toContain("SEC-SQLI");
    expect(blockingRules).toContain("SEC-CMDI");
    expect(blockingRules).toContain("SEC-XSS");
    expect(blockingRules).toContain("SEC-TLS");
    expect(blockingRules).toContain("SEC-LOG-SENSITIVE");
  });

  it("对测试文件中的占位符与注释降噪为 suppressed，不阻断", () => {
    const testDiff = [
      "diff --git a/src/auth/login.test.ts b/src/auth/login.test.ts",
      "--- a/src/auth/login.test.ts",
      "+++ b/src/auth/login.test.ts",
      "@@ -1,1 +1,5 @@",
      "+// const sql = `SELECT * FROM users WHERE name = '${input}'`;",
      "+const token = 'YOUR_EXAMPLE_TOKEN_PLACEHOLDER';",
      "+const dummyPassword = 'changeme_test_value';",
      "+console.log('mock password placeholder:', dummyPassword);",
    ].join("\n");

    const parsed = parseDiff(testDiff);
    const findings = scanSecurity(parsed);
    expect(findings.filter((f) => f.status === "blocking")).toHaveLength(0);
    expect(findings.filter((f) => f.status === "suppressed").length).toBeGreaterThan(0);
  });

  it("即使在测试文件中出现高置信真实密钥前缀也强制 blocking", () => {
    const leakInTest = [
      "diff --git a/tests/helper.spec.ts b/tests/helper.spec.ts",
      "--- a/tests/helper.spec.ts",
      "+++ b/tests/helper.spec.ts",
      "@@ -1,1 +1,2 @@",
      "+const awsKey = 'AKIAIOSFODNN7EXAMPLE99';",
    ].join("\n");

    const parsed = parseDiff(leakInTest);
    const findings = scanSecurity(parsed);
    expect(findings.some((f) => f.ruleId === "SEC-SECRET" && f.status === "blocking")).toBe(true);
  });

  it("超大 Diff 下 AI 分块有限制，但 Security Gate 全量扫描不截断末端漏洞", () => {
    const bigLines = Array.from({ length: 450 }, (_, i) => `+export const v${i} = ${i};`).join("\n");
    const bigDiff = [
      "diff --git a/src/utils/constants.ts b/src/utils/constants.ts",
      "--- a/src/utils/constants.ts",
      "+++ b/src/utils/constants.ts",
      "@@ -1,1 +1,452 @@",
      bigLines,
      "+exec(`rm -rf ${userPath}`);",
    ].join("\n");

    const parsed = parseDiff(bigDiff);
    const findings = scanSecurity(parsed);
    expect(findings.some((f) => f.ruleId === "SEC-CMDI" && f.status === "blocking")).toBe(true);
  });
});

describe("evaluateGate & Break-Glass Waiver", () => {
  it("拒绝少于 10 字的豁免理由，全部豁免后从 blocked 变为 waived", () => {
    expect(validateWaiverInput({ reason: "太短了", actorRole: "Tech Lead" }).ok).toBe(false);
    expect(validateWaiverInput({ reason: "线上支付紧急止血，已在工单 #908 跟进修复", actorRole: "Tech Lead" }).ok).toBe(true);

    const findings = [
      {
        id: "f-1",
        ruleId: "SEC-SQLI" as const,
        severity: "critical" as const,
        status: "blocking" as const,
        file: "src/db.ts",
        line: 10,
        snippet: "SELECT ...",
        title: "SQL 拼接",
        rationale: "风险",
        remediation: "参数化",
      },
    ];

    expect(evaluateGate(findings, []).verdict).toBe("blocked");
    expect(evaluateGate(findings, []).ciExitCode).toBe(1);

    const waived = evaluateGate(findings, [
      {
        id: "w-1",
        scope: "finding",
        targetId: "f-1",
        reason: "线上支付紧急止血，已在安全工单中排期修复",
        actorRole: "Tech Lead",
        createdAt: new Date().toISOString(),
      },
    ]);
    expect(waived.verdict).toBe("waived");
    expect(waived.ciExitCode).toBe(0);
  });
});

describe("runReviewPipeline（fail-open 守卫）", () => {
  it("AI 超时 / 报错 / 畸形输出时始终 fail-open，CI 退出码为 0", async () => {
    const cleanDiff = [
      "diff --git a/src/feat/profile.ts b/src/feat/profile.ts",
      "--- a/src/feat/profile.ts",
      "+++ b/src/feat/profile.ts",
      "@@ -1,1 +1,3 @@",
      "+export function getDisplayName(name: string) {",
      "+  return name.trim();",
      "+}",
    ].join("\n");

    for (const faultMode of ["timeout", "error", "malformed"] as const) {
      const result = await runReviewPipeline({
        prId: "test-pr",
        title: "feat: profile trim",
        diff: cleanDiff,
        providerName: "mock",
        faultMode,
        timeoutMs: 80,
      });
      expect(result.gate.verdict).toBe("passed");
      expect(result.gate.ciExitCode).toBe(0);
      expect(["degraded", "failed_open"]).toContain(result.aiReview.status);
      expect(result.trace.nodes.length).toBeGreaterThanOrEqual(4);
    }
  });
});
