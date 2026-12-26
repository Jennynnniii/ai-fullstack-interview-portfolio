# 阶段 1：Grilling 决策记录

日期：2026-12-26
来源：[BRIEF.md](../BRIEF.md) 与用户确认。

## 已定稿决策

### Q1：安全门禁的降噪边界（测试文件 / 注释 / 示例值）
- **结论**：按**通用上下文规则**降噪，严禁把评测用例或负例中的专属词写死进规则或词典。
  - 文件路径属于测试/文档上下文（如 `*.test.*`、`*.spec.*`、`__tests__/`、`__mocks__/`、`*.md`）且命中通用占位符/示例特征（注释行、显式占位符模式如 `example`、`placeholder`、`your_...`、`changeme`、`dummy`、`mock`）时，降噪为 `suppressed`（不阻断，详情区可见原因）。
  - 高置信度真实密钥前缀与私钥块（如 AWS `AKIA...`、`sk-...`、`ghp_...`、`-----BEGIN .* PRIVATE KEY-----` 等）即使出现在测试文件中也强制 `blocking`。
- **防泄漏约束**：安全规则必须完全通用，评测集另建独立的 `holdout` 集，不参与规则调参。

### Q2：Break-glass 豁免粒度与审计留痕
- **结论**：支持 PR 级与单条发现（Finding）级 break-glass 豁免。
  - 必填：豁免理由（去除首尾空白后 ≥ 10 字）与豁免人角色（如 `Security Reviewer`、`Tech Lead`、`On-call Lead`）。
  - 每次豁免与撤销均追加写入不可变审计日志（本地持久化至 `app/data/runtime/audit-log.json`）。
  - 仅当所有 `blocking` 发现均被有效豁免后，合并按钮才解锁，PR 状态标为 `waived`（显式区别于无漏洞的 `passed`）。

### Q3：Diff 过滤与超大 Diff 分块策略
- **结论**：
  - 自动过滤 lockfile（`package-lock.json`、`pnpm-lock.yaml`、`yarn.lock`、`Cargo.lock` 等）、构建产物（`dist/`、`.next/`、`build/`、`*.min.js`、`*.map`）和二进制文件。
  - `Security Gate` 始终全量扫描所有非二进制、非锁定文件的新增代码行，**不受分块预算截断影响**。
  - `AI Review` 在剩余文件超出单块预算（默认 12KB 或 300 新增/上下文行）时，按文件风险等级（安全敏感路径 > 服务端源码 > 前端源码 > 配置/文档）排序后分块审查。
  - 若某分块超时或报错，保留其余成功分块结果，并将 AI 审查状态标记为 `degraded`（保持 `fail-open`，绝不阻断合并）。

### Q4：PR 描述结构与 AI 评论反馈闭环
- **结论**：
  - 自动生成的 PR 描述采用固定结构：`summary`（背景与摘要）、`changes`（改动点清单，每条绑定文件路径）、`risks`（风险与影响面）、`testPlan`（测试建议），全部经 Zod 校验。
  - 每条 AI 审查评论支持点击 **采纳（accepted）** 或 **无用（dismissed）**，实时统计线上信号指标（采纳率、无用率、豁免次数）。
  - 本地演示状态持久化到 `app/data/runtime/` 的 JSON 文件，支持一键重置演示数据。

### Q5：CI 脚本与 Web 工作台的一致性契约
- **结论**：
  - `app/scripts/ci-check.ts` 与 Web 工作台 API 共用同一套核心管道：`parseDiff` → `scanSecurity` → `runAiReview` → `evaluateGate`。
  - 退出码严格约定：`0` = 可合并（包括 `AI Review` 有建议、降级、超时、报错，或 `Security Gate` 已生效 break-glass 豁免）；`1` = `Security Gate` 存在未豁免的高危阻断。
  - AI 调用默认超时 `5000ms`（可通过 `AI_TIMEOUT_MS` 覆盖）。
  - `.github/workflows/pr-assistant.yml` 示例将 `security-gate`（required）与 `ai-review`（`continue-on-error: true`）拆成两个独立 job。

## Dify 选型备注（用户补充）
- 本题 Dify 为可选：默认以 `MockProvider` + `OpenAICompatibleProvider` 完整跑通并保留 `DifyProvider` 接口与 `dify/*.yml` DSL 草案；阶段 3 无需停下等待配置 Dify Cloud。
