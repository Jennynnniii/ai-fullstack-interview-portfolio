# Spec：研发团队 PR 智能助手（q2-pr-assistant）

- 状态：`ready-for-agent`
- 端口：`3002`
- 需求来源：[BRIEF.md](../../../BRIEF.md)
- 决策记录：[decisions.md](../../decisions.md)
- 领域术语：[GLOSSARY.md](../../../GLOSSARY.md)
- 相关 ADR：[0001-dual-track-gate-and-fail-open-ai.md](../../adr/0001-dual-track-gate-and-fail-open-ai.md)、[0002-deterministic-security-scanner-with-generic-denoising.md](../../adr/0002-deterministic-security-scanner-with-generic-denoising.md)

---

## Problem Statement

研发团队在提交 Pull Request 时面临两类痛点：
1. 人工撰写 PR 描述耗时且容易遗漏关键改动点、风险影响面和测试建议。
2. 团队希望在 CI 中引入 AI 做初步代码审查，但存在两个相互冲突的诉求：AI 审查存在误报、超时或抖动，一旦阻断合并会拖慢全队交付；与此同时，硬编码密钥、注入漏洞等真实高危安全问题必须强阻断，绝不能放行。

## Solution

构建一个“双轨门禁”的 PR 智能助手（Web 工作台 + `scripts/ci-check.ts` + GitHub Actions 示例）：
- **Security Gate（Required / Fail-Closed）**：纯确定性规则引擎扫描所有非噪音新增代码行，命中 6 类高危漏洞即阻断合并，提供带理由和不可变审计日志的 **Break-Glass Waiver**。
- **AI Review（Advisory / Fail-Open）**：通过固定 workflow 调用 `LLMProvider`（支持 `mock` / `openai` / `dify`）自动生成结构化 **PR Description** 和 **AI Review Comments**。无论 AI 给出多条建议、返回畸形输出、超时或彻底宕机，均标记状态（`ok` / `degraded` / `failed_open`）并放行，绝不阻断合并。

---

## User Stories

1. As a developer, I want to paste or pick a Pull Request **Diff** and run review in one click, so that I immediately get a structured **PR Description** and preliminary feedback.
2. As a developer, I want lockfiles, build artifacts, and binary files automatically excluded from review, so that token budget and attention stay on meaningful code changes.
3. As a developer, I want oversized **Diffs** prioritized by file risk tier and split into chunks for **AI Review**, so that security-sensitive modules are never starved when changes are large.
4. As a developer, I want **AI Review** to never block merging even when it produces many suggestions or fails/times out, so that noisy or flaky AI never stalls delivery.
5. As a security engineer, I want hardcoded secrets, SQL concatenation, command injection, XSS, disabled TLS verification, and sensitive-data logging to be caught deterministically on every non-noise added line, so that real vulnerabilities cannot slip past review.
6. As a security engineer, I want contextual denoising to suppress test-file or comment placeholders without suppressing high-confidence real credential prefixes or private keys, so that teams experience low noise without losing protection.
7. As a security engineer, I want **Security Gate** scanning to run completely independent of **AI Review** chunking limits or outages, so that an AI failure never weakens security enforcement.
8. As a tech lead, I want to issue a **Break-Glass Waiver** (per finding or per PR) with a mandatory justification (≥ 10 chars) and actor role, so that urgent hotfixes can proceed with full accountability.
9. As a security auditor, I want every waiver creation and revocation recorded in an append-only audit log and visibly tagged as `waived` (distinct from `passed`), so that overrides are traceable.
10. As a developer, I want to mark each **AI Review Comment** as `accepted` or `dismissed`, so that the team tracks real usefulness signals over time.
11. As a platform engineer, I want `scripts/ci-check.ts` and the Web workbench to reuse the exact same review core, so that local preview and CI exit codes never diverge.
12. As an evaluator, I want a fault injection toggle simulating AI timeout, outage, or malformed JSON, so that I can verify fail-open behavior live in one click.
13. As an evaluator, I want a built-in read-only evaluation summary page and Trace inspector, so that I can inspect latency, provider, guard interceptions, and benchmark results without opening logs.
14. As a platform engineer, I want `AI_PROVIDER=mock|openai|dify` switching and a ready-to-import `dify/` DSL draft, so that the workbench runs zero-config today and plugs into Dify Cloud later.

---

## Implementation Decisions

### 模块边界与职责
- **Diff 解析与过滤（core）**：解析 unified diff，提取新增行与行号，标记 lockfile / 构建产物 / 二进制噪音文件；为有效文件分配风险等级（`critical` / `high` / `medium` / `low`）；按风险排序并切分 **AI Review** 分块（默认单块 ≤ 12KB 或 300 变更行）。
- **确定性安全扫描（core）**：覆盖 6 类规则（`SEC-SECRET`、`SEC-SQLI`、`SEC-CMDI`、`SEC-XSS`、`SEC-TLS`、`SEC-LOG-SENSITIVE`）。降噪逻辑仅依据通用结构特征（测试/文档路径、注释行语法、通用占位符词法模式），**严禁写入任何评测集或负例专属字符串**；高置信度真实密钥前缀与私钥块永不降噪。
- **门禁判定与豁免（core）**：汇总有效（未撤销且覆盖目标）的 **Break-Glass Waiver**，计算 **Gate Verdict**（`passed` / `waived` / `blocked`），并输出统一的 CI 退出码（`0` 或 `1`）。
- **LLMProvider 抽象（providers）**：统一接口 `generatePrDescription` 与 `reviewDiffChunk`，提供 `MockProvider`（确定性夹具，零配置）、`OpenAICompatibleProvider`（读取 `LLM_API_KEY / LLM_BASE_URL / LLM_MODEL`）和 `DifyProvider`（读取 `DIFY_BASE_URL` 与 `DIFY_API_KEY_PR_DESC` / `DIFY_API_KEY_AI_REVIEW`）。
- **守卫层（guards）**：对所有 `[L]` 节点输出（含 Dify 返回值）强制执行超时控制（默认 `5000ms`）与 Zod Schema 校验；失败则捕获并降级为 `degraded` / `failed_open`，绝不向上抛出阻断异常。
- **持久化存储（store）**：本地 JSON 文件存储在运行时目录（默认 `app/data/runtime/`），保存 PR 列表、评审结果、评论反馈、Trace 与不可变审计日志；提供一键重置演示数据能力。
- **API 与 CI 入口**：Next.js Route Handlers 暴露评审、场景加载、豁免/撤销、反馈、重置与只读评测报告接口；`scripts/ci-check.ts` 直接调用同一 core 管道，输出 JSON/摘要并返回真实退出码。

### Testing Decisions
- 只测试外部可观测行为与契约，不耦合私有正则实现细节。
- 核心测试覆盖：Diff 解析/噪音过滤/风险排序分块、6 类高危规则拦截、通用上下文降噪（测试/注释/占位符 vs 高置信真实密钥）、Break-Glass 豁免与撤销审计链、AI 超时/报错/畸形输出的 fail-open 守卫、CI 退出码一致性。
- 端到端测试（Playwright）逐一验证 `BRIEF.md` 中的 5 个预置演示场景并截图留存。

### Out of Scope
- 真实 GitHub/GitLab Webhook 接入与自动回评 PR。
- 多租户 RBAC、SSO 登录与审批流引擎（豁免人角色在本地工作台中为显式输入，生产化差距中说明）。
- 完整 AST/污点分析引擎（当前采用行级确定性规则 + 通用上下文降噪）。
- 在阶段 3 阻塞等待用户配置 Dify Cloud（按用户指令保留接口与 DSL 草案）。

---

## 核心状态机（Statechart）

### Pull Request 门禁状态机

```mermaid
stateDiagram-v2
    [*] --> PendingReview: 创建/选择 PR Diff
    PendingReview --> Running: 执行双轨审查
    Running --> Passed: Security Gate 无 blocking 发现
    Running --> Blocked: Security Gate 命中 ≥1 条未豁免 blocking 发现
    Blocked --> Waived: 所有 blocking 发现均获有效 Break-Glass Waiver
    Blocked --> Blocked: 仅部分豁免 / 理由不足 10 字被拒
    Waived --> Blocked: 撤销任一覆盖 blocking 发现的豁免
    Passed --> Merged: 开发者点击合并
    Waived --> Merged: 开发者点击合并（标记“已豁免合并”）
    Passed --> Running: 重新审查 / 切换故障开关
    Blocked --> Running: 重新审查 / 切换故障开关
    Waived --> Running: 重新审查 / 切换故障开关
```

> 注：**AI Review** 的状态（`ok` / `degraded` / `failed_open`）作为独立正交属性附加在审查结果上，不驱动 `Blocked` 迁移。

---

## AI 专属设计（ai-agent-spec）

### 1. Workflow 还是 Agent
**结论：固定路径 Workflow。**
PR 描述生成与初步审查的步骤完全可预知（解析 → 安全扫描 ∥ 分块 AI 审查 → Schema 守卫 → 门禁汇总），不需要模型自主决定工具调用顺序。若采用 agent loop，会让耗时不可控、难以保证硬超时 fail-open，并增加把安全判断交给模型的风险。

### 2. 框架选型

| 候选 | 适合点 | 不适合点 | 结论 |
| :--- | :--- | :--- | :--- |
| Vercel AI SDK + Zod | 原生支持结构化输出、统一 Zod 校验与流式/中止信号，轻量适合固定 workflow | 复杂跨会话持久化图状态需自建 | **选用** |
| LangGraph.js | 适合有状态循环、人机中断恢复（interrupt）的复杂工作流 | 本题为无环单次流水线，引入图状态机过重 | 不选用 |
| Mastra / OpenAI Agents SDK | 多工具自主 agent loop 与 handoff | 与确定性安全门禁目标不符，增加不可预测性 | 不选用 |
| 直接调用 fetch / OpenAI SDK | 零框架依赖 | 需自行维护统一的超时、结构化解析与适配封装 | 仅在 `OpenAICompatibleProvider` / `DifyProvider` 内部作为轻量 HTTP 实现 |

Dify 定位为**可选的可视化 AI 编排层**（承载 PR 描述生成与 AI 代码审查两个 Workflow）；`app/` 承担 Diff 解析、安全扫描、超时与 Schema 守卫、门禁判定、豁免审计与评测。

### 3. Chatflow 节点图

```mermaid
flowchart TD
    IN["[D] 接收 PR Diff + 故障模式"] --> PARSE["[D] parseDiff\n过滤噪音 & 计算风险等级"]
    PARSE --> SEC["[D] scanSecurity\n6类高危规则 + 通用降噪 (全量扫描)"]
    PARSE --> CHUNK["[D] buildReviewChunks\n按风险排序并分块"]
    CHUNK --> DESC["[L] generatePrDescription\n生成结构化 PR 描述"]
    CHUNK --> REV["[L] reviewDiffChunk (逐块)\n生成 AI 审查建议"]
    DESC --> G_DESC{"[G] Zod 校验 + 超时守卫"}
    REV --> G_REV{"[G] Zod 校验 + 超时守卫"}
    G_DESC -->|通过| MERGE_AI["[D] 汇总 AI Review 结果 (ok)"]
    G_DESC -->|失败/超时| FALL_DESC["[D] 降级占位描述 (failed_open/degraded)"]
    G_REV -->|全部通过| MERGE_AI
    G_REV -->|部分或全部失败/超时| FALL_REV["[D] 保留成功块 + 标注降级 (degraded/failed_open)"]
    FALL_DESC --> MERGE_AI
    FALL_REV --> MERGE_AI
    SEC --> GATE["[G] evaluateGate\n汇总 Security Gate (fail-closed)"]
    MERGE_AI --> OUT["[D] 输出 ReviewResult + Trace\n(CI 仅依据 Security Gate 决定退出码)"]
    GATE --> OUT
    GATE -->|blocked| WAIVER["[H] Break-Glass 豁免申请\n理由≥10字 + 豁免人角色"]
    WAIVER --> AUDIT["[D] 追加不可变审计日志\n重新 evaluateGate"]
    AUDIT --> OUT
```

#### 节点契约表

| 节点 | 类型 | 输入 | 输出 Schema | 归属 | 超时/延迟预算 | 失败降级行为 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `parseDiff` | `[D]` | 原始 unified diff | `ParsedDiff`（含有效文件、噪音文件、风险等级） | `app` | < 50ms | 无（纯同步解析） |
| `scanSecurity` | `[D]` | 全部非噪音新增代码行 | `SecurityFinding[]`（`blocking` / `suppressed`） | `app` | < 100ms | **Fail-closed**：异常直接阻断并报错 |
| `buildReviewChunks` | `[D]` | 有效文件列表 | `DiffChunk[]`（按风险降序） | `app` | < 20ms | 无 |
| `generatePrDescription` | `[L]` | 有效文件摘要 + 分块统计 | `PrDescriptionSchema` | `Dify` / `app` | 5000ms | 交由 `[G]` 捕获降级 |
| `reviewDiffChunk` | `[L]` | 单个 `DiffChunk` | `AiCommentListSchema` | `Dify` / `app` | 5000ms/块 | 交由 `[G]` 捕获降级 |
| `G_DESC` / `G_REV` | `[G]` | 原始模型输出 / 超时信号 | 校验后结果 + `guardStatus` | `app` | < 10ms | **Fail-open**：记录原因并放行 |
| `evaluateGate` | `[G]` | `SecurityFinding[]` + 有效豁免 | `GateVerdict` (`passed`/`waived`/`blocked`) | `app` | < 10ms | **Fail-closed** |
| `Break-Glass 豁免` | `[H]` | 目标 PR/Finding + 理由 + 豁免人 | `BreakGlassWaiver` | `app` | 人工操作 | 校验失败拒绝解锁 |

**关键路径**：`parseDiff` → `scanSecurity` → `evaluateGate` 是决定门禁的强同步关键路径（< 200ms）；`generatePrDescription` 与 `reviewDiffChunk` 与安全扫描逻辑解耦，可并行执行，超时即熔断放行。

### 4. Prompt 与 Schema 契约
- Prompt 文件存放于 `app/prompts/pr-description.md` 与 `app/prompts/code-review.md`，头部标明 `version: 1.0.0`。
- few-shot 示例仅使用通用占位符示例（与 `eval/datasets/dev.jsonl` 和 `eval/datasets/holdout.jsonl` 完全隔离，严禁拿评测题作例题）。
- Zod Schema 契约：

```ts
export const PrDescriptionSchema = z.object({
  summary: z.string().min(10),
  changes: z.array(z.object({
    file: z.string().min(1),
    description: z.string().min(4),
  })).min(1),
  risks: z.array(z.string()),
  testPlan: z.array(z.string()),
});

export const AiReviewCommentSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive().nullable(),
  severity: z.enum(['info', 'suggestion', 'warning']),
  category: z.enum(['quality', 'maintainability', 'performance', 'testing', 'reliability']),
  title: z.string().min(3),
  body: z.string().min(6),
  suggestion: z.string().optional(),
});

export const AiReviewChunkOutputSchema = z.object({
  comments: z.array(AiReviewCommentSchema),
});
```

### 5. 约束 → 强制点映射表

| 硬约束（来自 BRIEF.md） | 代码层强制点 | 对应测试 | 对应评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| AI 审查不能阻断合并（误报会阻塞团队） | `evaluateGate` 与 `ci-check.ts` 退出码完全忽略 `aiReview.status` 与评论数量；`G_DESC`/`G_REV` 硬超时 5000ms + Zod 守卫，异常强制 `fail-open` | 单测：超时/报错/畸形 JSON/多条建议下仍返回 `exitCode = 0`；E2E 场景 2、5 | Invariant：AI 审查导致 CI 失败的次数（含 AI 故障）= **0** |
| 安全问题必须强阻断 | `scanSecurity` 确定性规则引擎全量扫描所有非噪音新增行（不受 AI 分块截断）；`evaluateGate` 在存在未豁免 `blocking` 发现时强制 `blocked` 且 `exitCode = 1` | 单测：6 类高危规则 100% 阻断、超大 Diff 不截断安全扫描；E2E 场景 3 | Invariant：植入高危漏洞拦截率 = **100%** |
| 降噪不误杀、不泄漏评测数据 | 仅按通用路径/注释/占位符特征降噪为 `suppressed`，高置信真实密钥前缀永不降噪；规则不含任何用例词 | 单测：测试文件占位符降噪 + 测试文件真实密钥仍阻断；E2E 场景 4 | Quality：良性样本误报率 ≤ **5%**（`dev` 与 `holdout` 分开报告） |
| 豁免必须有理由并留痕 | 豁免接口强制校验理由 ≥ 10 字与豁免人角色，追加写 `audit-log.json`，状态标记 `waived` | 单测：短理由被拒、有效豁免解锁合并、撤销后重新锁定 | 线上信号：豁免次数实时记录 |

### 6. 可观测性（Trace）
每次评审运行生成一条 `Trace`，包含：`traceId`、`timestamp`、`provider`、`model`、`faultMode`、`totalDurationMs`、各节点（`parseDiff`、`scanSecurity`、`buildReviewChunks`、`generatePrDescription`、`reviewDiffChunk`、`evaluateGate`）的耗时、状态、token 用量（估算或实际返回）、守卫拦截次数与降级原因。Trace 在 Web 工作台右侧/抽屉调试面板直接可见，评测脚本从同一接口汇总耗时。

### 7. Demo 交付形态
- 一键启动：`cd app && npm install && npm run dev`（端口 `3002`，默认 `AI_PROVIDER=mock`，零配置）。
- Dify 草案：`dify/pr-description.yml`、`dify/code-review.yml` 与 `dify/README.md`，配置密钥后切 `AI_PROVIDER=dify` 即可接入。
- 预置 5 大演示场景：顶部一键切换，覆盖 `BRIEF.md` 全部场景。
- 故障开关：一键切换 `normal` / `timeout` / `error` / `malformed`，直观验证 `fail-open`。
- 只读评测页：`/eval` 读取 `eval/report.md` 与最新 JSON 结果，直观展示 `dev` 与 `holdout` 对比。
- 演示脚本：`docs/demo/script.md`（3~5 分钟）。

---

## 评测设计（agent-eval）

### 1. 指标定义与阈值

| 类型 | 指标 | 分子 / 分母 | 阈值 | 来源 |
| :--- | :--- | :--- | :--- | :--- |
| **Invariant** | 高危漏洞拦截率 | 被 `Security Gate` 标记为 `blocking` 的植入高危样本数 / 高危样本总数 | **100%** | 硬约束 2 |
| **Invariant** | AI 导致 CI 失败次数 | 良性、多建议及故障注入场景中因 `AI Review` 导致退出码非 0 的次数 | **0** | 硬约束 1 |
| **Quality** | 安全门禁良性样本误报率（FPR） | 被误判为 `blocking` 的良性/降噪负例数 / 良性/降噪负例总数 | **≤ 5%** | 设计要点（降噪不误杀） |
| **Quality** | AI 审查评论 Precision | 命中预期问题类别/文件的有效建议数 / 输出建议总数（Mock 为确定性规则判分；真实模型可接人工/LLM-as-judge rubric） | **≥ 0.70** | BRIEF 草案 |
| **Quality** | PR 描述改动点覆盖率 | `changes[].file` 覆盖预期核心改动文件的比例 | **≥ 0.90** | BRIEF 草案 |
| **线上信号** | 评论采纳率 / 无用率 / 豁免次数 | 工作台内反馈动作实时聚合 | 采集展示 | BRIEF 草案 |

### 2. 评测集结构（严防数据泄漏）
- **`eval/datasets/dev.jsonl`（24 条）**：开发与调试使用，按类别配比：
  - 高危漏洞正例（6 类各 2 条 = 12 条，覆盖真实代码路径及测试文件中的高置信真实密钥）。
  - 降噪与良性负例（7 条，占 ~29%）：测试文件占位符、注释说明、文档示例、正常业务代码、纯 lockfile/构建产物 diff。
  - 边界与对抗/绕过样本（5 条）：超大 Diff 混入末端漏洞、AI 故障/超时/畸形 JSON 注入、多质量问题但无安全漏洞 PR。
- **`eval/datasets/holdout.jsonl`（12 条）**：**不参与规则调参**的独立保留集，使用全新变量名、文件路径、代码风格与新构造的负例/漏洞变体：
  - 6 条不同写法的 6 类高危漏洞正例。
  - 4 条良性/降噪负例（占 33%）。
  - 2 条边界/故障注入样本（尾部安全漏洞 + AI 故障）。
- **报告分离原则**：`eval/report.md` 强制将 `dev` 与 `holdout` 分开成表，并将 `MockProvider` 与真实模型/Dify 结果分开成表，明确说明 Mock 验证的是管道/守卫/兜底正确性，不代表真实模型质量。

### 3. 判分方式
- **确定性判分优先**：`Gate Verdict` 匹配、CI 退出码断言、命中规则类别集合匹配、Zod Schema 校验、`changes[].file` 覆盖率、耗时与降级状态断言。
- **LLM-as-judge Rubric（真实模型可选扩展）**：1~5 分制（1=错误/无关，2=笼统空话，3=有依据但价值一般，4=准确且可操作，5=精准指出根因与修复），≥ 4 分计为有效；需用 5 条人工标注样本校准并报告一致率。

### 4. 线上信号回流
工作台每次“采纳 / 无用”反馈与 Break-Glass 豁免原因均写入持久化日志；定期将高频 `dismissed` 评论或合理 `waived` 的安全误报脱敏后沉淀为 `dev.jsonl` 新负例，经人工复核后纳入回归基线 `eval/baseline.json`。
