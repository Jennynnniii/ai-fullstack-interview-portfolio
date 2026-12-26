import type { DiffChunk, DiffFile, FaultMode } from "@/lib/types";
import type { LLMProvider, ProviderCallResult } from "./interface";

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("AI 节点已中止"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("AI 节点超时中止"));
      },
      { once: true }
    );
  });
}

// 通用代码质量启发式建议（不依赖任何评测用例专属词）
function inspectAddedLinesForQuality(chunk: DiffChunk) {
  const comments: Array<{
    file: string;
    line: number | null;
    severity: "info" | "suggestion" | "warning";
    category: "quality" | "maintainability" | "performance" | "testing" | "reliability";
    title: string;
    body: string;
    suggestion?: string;
  }> = [];

  for (const file of chunk.files) {
    if (file.isTestOrDoc) continue;

    for (const added of file.addedLines) {
      if (added.isComment) continue;
      const text = added.content;

      if (/\bany\b/.test(text) && /\.(ts|tsx)$/.test(file.path)) {
        comments.push({
          file: file.path,
          line: added.lineNumber,
          severity: "suggestion",
          category: "quality",
          title: "避免使用宽泛的 any 类型",
          body: "新增代码包含 `any` 类型，会削弱编译期类型检查并增加运行时空指针风险。",
          suggestion: "替换为具体领域类型或 `unknown` 后再做类型收窄。",
        });
      }

      if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(text)) {
        comments.push({
          file: file.path,
          line: added.lineNumber,
          severity: "warning",
          category: "reliability",
          title: "空 catch 块可能吞没异常",
          body: "捕获错误后未记录上下文或向上返回，排查线上故障时会丢失根因。",
          suggestion: "记录结构化错误日志，或返回明确的降级状态。",
        });
      }

      if (/TODO|FIXME|HACK/.test(text)) {
        comments.push({
          file: file.path,
          line: added.lineNumber,
          severity: "info",
          category: "maintainability",
          title: "发现待办标记（TODO/FIXME）",
          body: "建议在合并前确认是否已有对应的跟进任务编号，避免技术债长期留存。",
        });
      }

      if (/await\s+[^;\n]+/.test(text) && file.addedLines.some((l) => /for\s*\(/.test(l.content))) {
        comments.push({
          file: file.path,
          line: added.lineNumber,
          severity: "suggestion",
          category: "performance",
          title: "关注循环内的串行 await",
          body: "若各项异步操作相互独立，串行等待会放大总体延迟。",
          suggestion: "评估是否可改为并发批量执行（如 Promise.all + 并发限制）。",
        });
      }

      if (text.length > 130) {
        comments.push({
          file: file.path,
          line: added.lineNumber,
          severity: "info",
          category: "maintainability",
          title: "单行表达式偏长",
          body: "较长的单行逻辑可读性偏弱，不利于后续 Code Review 与问题定位。",
          suggestion: "可拆分为具名中间变量或辅助函数。",
        });
      }
    }

    if (file.riskTier === "critical" || file.riskTier === "high") {
      const hasMatchingTest = chunk.files.some(
        (f) => f.isTestOrDoc && /\.(test|spec)\./.test(f.path)
      );
      if (!hasMatchingTest) {
        comments.push({
          file: file.path,
          line: file.addedLines[0]?.lineNumber ?? null,
          severity: "suggestion",
          category: "testing",
          title: "核心路径改动建议补充单测",
          body: `文件 ${file.path} 属于 ${file.riskTier} 风险路径，本次 Diff 未见配套测试文件变更。`,
          suggestion: "为关键分支与异常输入补充至少一条自动化回归用例。",
        });
      }
    }
  }

  return comments.slice(0, 8);
}

export class MockProvider implements LLMProvider {
  readonly name = "mock" as const;
  readonly model = "mock-deterministic-v1";

  private async maybeInjectFault(faultMode: FaultMode, signal: AbortSignal): Promise<ProviderCallResult | null> {
    if (faultMode === "timeout") {
      await waitWithAbort(10_000, signal);
    }
    if (faultMode === "error") {
      throw new Error("模拟 AI 服务 503 不可用");
    }
    if (faultMode === "malformed") {
      return { raw: { broken: true, missingFields: 123 }, tokensEstimated: 42 };
    }
    return null;
  }

  async generatePrDescription(input: {
    title: string;
    files: DiffFile[];
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    const fault = await this.maybeInjectFault(input.faultMode, input.signal);
    if (fault) return fault;

    await waitWithAbort(12, input.signal);

    const activeFiles = input.files.length > 0 ? input.files : [];
    const changes =
      activeFiles.length > 0
        ? activeFiles.map((f) => ({
            file: f.path,
            description: `变更 +${f.addedLines.length} 行（风险分级：${f.riskTier}${f.isTestOrDoc ? " / 测试与文档" : ""}）`,
          }))
        : [{ file: "noise-only", description: "仅包含已过滤的 lockfile、构建产物或文档文件" }];

    const hasCritical = activeFiles.some((f) => f.riskTier === "critical");
    const hasTests = activeFiles.some((f) => f.isTestOrDoc && /\.(test|spec)\./.test(f.path));

    return {
      raw: {
        summary: `【背景】${input.title}。本次共纳入 ${activeFiles.length} 个有效变更文件，按 Spec 与双轨门禁契约自动生成核对清单。`,
        changes,
        risks: hasCritical
          ? [
              "硬约束核对：命中核心安全敏感路径（db/llm/config 等），合并前必须通过 Security Gate [Required] 或留存 Break-Glass Waiver 审计记录。",
              "运行影响：确认 AI Review [Advisory] 异常时仍保持 fail-open，不阻塞非安全变更。",
            ]
          : [
              "硬约束核对：未触及核心敏感路径，AI 审查建议保持 Advisory（不阻断合并）。",
              hasTests
                ? "测试覆盖：本次 Diff 已包含配套测试文件，重点复核占位符降噪边界。"
                : "测试覆盖：本次 Diff 未见配套测试文件变更，建议补充回归单测。",
            ],
        testPlan: [
          "执行 `npm test` 校验核心管道、降噪边界与门禁状态机单测。",
          "执行 `npm run eval:ci` 确认 dev/holdout 评测集不变量 100% 达标。",
          "执行 `npx tsx scripts/ci-check.ts --diff=<path>` 核对真实 CI 退出码。",
        ],
      },
      tokensEstimated: Math.max(80, activeFiles.length * 45 + 60),
    };
  }

  async reviewDiffChunk(input: {
    title: string;
    chunk: DiffChunk;
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    const fault = await this.maybeInjectFault(input.faultMode, input.signal);
    if (fault) return fault;

    await waitWithAbort(15, input.signal);
    const comments = inspectAddedLinesForQuality(input.chunk);
    return {
      raw: { comments },
      tokensEstimated: Math.max(60, Math.round(input.chunk.byteSize / 4)),
    };
  }
}
