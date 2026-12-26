import { describe, it, expect, beforeEach } from "vitest";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import {
  createWaiver,
  mergePr,
  resetDemoStore,
  revokeWaiver,
  submitCommentFeedback,
} from "@/lib/store";

describe("store 持久化、豁免撤销与审计日志", () => {
  beforeEach(async () => {
    await resetDemoStore();
  });

  it("场景 3 默认阻断合并，整单豁免后解锁，撤销后重新锁定", async () => {
    await expect(mergePr({ prId: "pr-103-security" })).rejects.toThrow(/阻断/);

    const afterWaiver = await createWaiver({
      prId: "pr-103-security",
      scope: "pr",
      targetId: "pr-103-security",
      reason: "紧急修复线上结算阻断问题，安全评审已记录跟进工单",
      actorRole: "Tech Lead",
    });

    const pr = afterWaiver.prs.find((p) => p.id === "pr-103-security")!;
    expect(pr.latestReview?.gate.verdict).toBe("waived");
    expect(afterWaiver.auditLog.some((e) => e.action === "waiver_created")).toBe(true);

    const waiverId = pr.waivers[0].id;
    const afterRevoke = await revokeWaiver({
      prId: "pr-103-security",
      waiverId,
      actorRole: "Security Reviewer",
    });
    const prAfter = afterRevoke.prs.find((p) => p.id === "pr-103-security")!;
    expect(prAfter.latestReview?.gate.verdict).toBe("blocked");
    expect(afterRevoke.auditLog.some((e) => e.action === "waiver_revoked")).toBe(true);
  });

  it("记录 AI 评论采纳/无用反馈信号", async () => {
    const store = await resetDemoStore();
    const pr = store.prs.find((p) => p.id === "pr-102-quality")!;
    expect(pr.latestReview!.aiReview.comments.length).toBeGreaterThan(0);

    const firstId = pr.latestReview!.aiReview.comments[0].id;
    const updated = await submitCommentFeedback({
      prId: "pr-102-quality",
      commentId: firstId,
      feedback: "accepted",
    });
    const updatedPr = updated.prs.find((p) => p.id === "pr-102-quality")!;
    expect(updatedPr.feedback[firstId]).toBe("accepted");
  });
});

describe("scripts/ci-check.ts 真实退出码", () => {
  it("高危漏洞返回 exit code 1；AI 故障 + 良性 Diff 返回 exit code 0", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "q2-ci-"));
    const vulnPath = path.join(tmpDir, "vuln.diff");
    const cleanPath = path.join(tmpDir, "clean.diff");

    fs.writeFileSync(
      vulnPath,
      [
        "diff --git a/src/db/item.ts b/src/db/item.ts",
        "--- a/src/db/item.ts",
        "+++ b/src/db/item.ts",
        "@@ -1,1 +1,2 @@",
        "+const q = `DELETE FROM items WHERE id = '${itemId}'`;",
      ].join("\n")
    );
    fs.writeFileSync(
      cleanPath,
      [
        "diff --git a/src/ui/badge.ts b/src/ui/badge.ts",
        "--- a/src/ui/badge.ts",
        "+++ b/src/ui/badge.ts",
        "@@ -1,1 +1,2 @@",
        "+export const badgeLabel = (n: number) => `${n} 项`;",
      ].join("\n")
    );

    let vulnExit = 0;
    try {
      execFileSync("npx", ["tsx", "scripts/ci-check.ts", `--diff=${vulnPath}`], {
        cwd: process.cwd(),
        stdio: "pipe",
      });
    } catch (err) {
      vulnExit = (err as { status?: number }).status ?? 1;
    }
    expect(vulnExit).toBe(1);

    const out = execFileSync(
      "npx",
      ["tsx", "scripts/ci-check.ts", `--diff=${cleanPath}`, "--fault=timeout"],
      {
        cwd: process.cwd(),
        encoding: "utf8",
      }
    );
    const parsed = JSON.parse(out) as { ciExitCode: number; aiStatus: string };
    expect(parsed.ciExitCode).toBe(0);
    expect(["degraded", "failed_open"]).toContain(parsed.aiStatus);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
