# Spec：运维工单智能分派 + 根因分析（ops-rca-dispatch）

- **状态**：`ready-for-agent`（待 Gate 1 确认）
- **需求来源**：[BRIEF.md](../../../BRIEF.md)
- **决策依据**：[decisions.md](../../decisions.md)、[GLOSSARY.md](../../../GLOSSARY.md)、[ADR-0001](../../adr/0001-fast-slow-dual-path.md)、[ADR-0002](../../adr/0002-evidence-whitelist-validator.md)

---

## Problem Statement

运维团队每天面对大量监控告警（常伴随告警风暴），人工完成告警去重、定级、找归属团队与值班人、再翻阅多服务日志定位根因，响应慢且容易遗漏关键跨服务线索。引入 AI 辅助分派和根因分析（RCA）时，面临两项致命风险：
1. **幻觉误导**：AI 可能编造不存在的日志行，或在日志信息不足时给出高置信度的错误根因，误导一线值班工程师。
2. **拖慢止血**：如果 P0 故障的分派与通知流程等待 LLM 返回，AI 超时、排队或宕机会直接拖垮核心止血 SLA。

## Solution

构建一个**快慢双通道**的运维工单智能分派与根因分析助手：
- **Fast Path（快通道，同步、零 LLM）**：接入告警后毫秒级完成指纹去重（5 分钟滚动窗口合并到未关闭 Incident）、严重度判定、按服务归属表和值班表分派、写入 P0 通知记录并立即返回 `201` 与 `dispatch_ms`。
- **Slow Path（慢通道，异步、防抖 + SSE）**：按 1.5s 防抖合并窗与单事件并发锁触发异步分析，从模拟日志库按时间窗和 1 跳上下游拓扑拉取并降噪日志（ERROR/WARN 锚点 ±3 行上下文，上限 80 行），调用可插拔 `LLMProvider` 生成根因假设，经**证据校验器**严格核验 `log_id` 白名单并执行诚实降级，最后通过 SSE 实时推送到工单页。
- **可审计与反馈闭环**：界面清晰展示快通道耗时、被剔除的无效引用、证据高亮联动与降级原因；支持工程师手动转派团队与提交“有用 / 无用”反馈，用于度量分派质量与线上信号回流。

## User Stories

1. As a 监控系统, I want to 通过 `POST /api/alerts` 上报包含服务名、告警类型、环境、时间与摘要的告警, so that 系统能自动完成建单或合并。
2. As an SRE 值班工程师, I want to 在 P0 告警触发后毫秒级收到建单与分派通知（即使 AI 服务超慢 10s 或宕机）, so that 核心故障止血不受 AI 延迟影响。
3. As an SRE 值班工程师, I want to 在告警风暴期间看到同指纹、5 分钟窗口内的重复告警自动合并到同一未关闭 Incident 并累计告警次数, so that 工单列表不被刷屏且不会污染已关闭的历史工单。
4. As an SRE 值班工程师, I want to 在同一 Incident 短时间内收到多条告警时看到 AI 分析自动防抖且不重复并发, so that 模型成本与页面抖动得到控制。
5. As an SRE 值班工程师, I want to 在工单详情页通过 SSE 自动收到 Slow Path 的阶段状态（`queued` → `denoising` → `analyzing` → `validating` → `completed` / `degraded` / `failed`）与根因假设, so that 无需手动刷新页面。
6. As an SRE 值班工程师, I want to 点击任意根因假设上的 `log_id` 证据标签并高亮定位到降噪日志窗口中的原始日志行, so that 我能快速核验 AI 结论是否可靠。
7. As an SRE 值班工程师, I want to 在 AI 输出了不存在于本次日志窗口的 `log_id` 时看到这些引用被自动剔除并显示剔除计数, so that 我绝不会被幻觉证据误导。
8. As an SRE 值班工程师, I want to 在日志信息不足或有效证据为空时看到系统诚实降级为“证据不足，需人工排查”（置信度锁定为 `low`）, so that 系统不会在证据缺失时强行编造根因。
9. As an SRE 值班工程师, I want to 看到 Fast Path 的分派依据（命中哪个服务归属团队、值班人、定级规则）和模拟通知记录, so that 我能确认分派透明可解释。
10. As an SRE 值班工程师, I want to 在发现分派团队有误时手动转派给其他团队, so that 故障能尽快由正确负责人接手并记录转派率。
11. As an SRE 值班工程师, I want to 对每条根因假设点击“有用 / 无用”反馈, so that 团队能沉淀 AI 质量线上信号。
12. As an SRE 值班工程师, I want to 在必要时点击“手动重跑 RCA”重新触发 Slow Path 分析, so that 在排查过程中或 AI 恢复后可刷新分析结果。
13. As a 面试官 / 演示者, I want to 在页面顶部一键触发预置的 4 个演示场景（P0 支付库连接池耗尽、P1 订单服务 Redis 缓存击穿、P2 日志信息不足、开启 AI 超慢/宕机开关后触发 P0）, so that 能在 3~5 分钟内验证全部硬约束。
14. As a 面试官 / 演示者, I want to 在 UI 调试面板中查看每次 Slow Path 运行的 trace（节点耗时、Provider/模型名、token 数、降噪前后行数、守卫拦截/剔除次数、降级原因）, so that 能审查系统可观测性。
15. As a 面试官 / 演示者, I want to 切换故障注入开关（`normal` / `slow_10s` / `down`）并查看实时统计（Fast Path P95、转派率、有用率）, so that 能直观看到硬约束 2 在故障下的表现。
16. As a 开发者, I want to 通过环境变量 `AI_PROVIDER=mock|openai|dify` 切换底层实现, so that 既能零配置运行 Mock 演示，也能无缝接入 OpenAI 兼容模型或 Dify Workflow。
17. As a 开发者, I want to 一键重置演示数据到初始种子状态, so that 多次演示互不干扰。

## Implementation Decisions

### 模块划分（逻辑边界）
- **Core / Fast Path**：告警校验（Zod）、指纹计算、5 分钟滚动窗口去重与合并、确定性定级与分派规则引擎（读取服务归属表与值班表）、模拟通知器。全程零 LLM / Provider 依赖。
- **Core / Log Store & Denoiser**：内置确定性模拟日志库（每行全局唯一 `log_id`）与通用日志降噪器。降噪规则仅依赖：① 时间窗 `[alert_ts - 5min, alert_ts + 1min]`；② 目标服务及其 1 跳上下游依赖拓扑；③ `ERROR`/`WARN` 锚点及前后 ±3 行上下文；④ 单次上限 80 行（按严重度与时间邻近度优先保留）。**严禁按用例 ID 或评测专属词硬编码**。
- **Providers (`LLMProvider` 接口)**：统一接口封装 `MockProvider`（默认，确定性夹具）、`OpenAICompatibleProvider`（读 `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`）、`DifyProvider`（读 `DIFY_BASE_URL` / `DIFY_API_KEY_RCA`，保留接口与 DSL 草案）。支持注入 `normal` / `slow_10s` / `down` 故障模式，仅影响 Slow Path。
- **Guards / Evidence Validator**：确定性白名单校验器。以本次降噪日志窗口内的 `log_id` 集合为唯一合法白名单，逐条剔除无效 `log_id` 并记录 `dropped_log_ids`；若剔除后假设无有效 `log_id`，强制标记 `insufficient_evidence` 并将置信度硬锁为 `low`；若无任何有效支撑假设，整单 RCA 降级为 `insufficient_evidence`。**严禁按用例 ID 或评测专属词硬编码**。
- **Orchestrator & SSE Broker**：进程内 Slow Path 防抖调度器（1.5s 防抖合并窗 + 单事件并发锁）与内存 SSE 事件广播器。
- **Persistence**：本地 JSON 文件存储（`app/data/runtime/state.json`，加入 `.gitignore`），持久化 Incidents、Alerts、通知记录、RCA 历史与 Trace、转派记录与有用/无用反馈。
- **API 契约**：
  - `POST /api/alerts`：执行 Fast Path 并异步入队 Slow Path，立即返回 `201`（含 `incident`、`deduplicated`、`dispatch_ms`）。
  - `GET /api/incidents` & `GET /api/incidents/:id`：查询工单列表、详情、日志窗口与最新 RCA/Trace。
  - `GET /api/incidents/:id/events`：SSE 推送 Slow Path 状态与结果更新。
  - `POST /api/incidents/:id/rca`：手动重跑 RCA（绕过防抖，仍受并发锁保护）。
  - `POST /api/incidents/:id/reassign`：人工转派团队。
  - `POST /api/incidents/:id/feedback`：提交根因假设“有用 / 无用”反馈。
  - `POST /api/incidents/:id/status`：流转工单状态（如 `acknowledged` / `resolved` / `closed`）。
  - `GET/POST /api/demo/fault`：读取或切换全局 AI 故障注入模式（`normal` / `slow_10s` / `down`）。
  - `POST /api/demo/scenario`：触发预置的 4 个演示场景之一。
  - `POST /api/demo/reset`：重置运行时数据为初始种子状态。
  - `GET /api/metrics`：返回实时聚合指标（Fast Path 分派耗时 P50/P95、AI 正常 vs 慢速对比、转派率、有用率）。
  - `GET /api/eval-report`：只读返回 `eval/report.md` 与最新评测汇总。

### 禁止硬编码与评测泄漏红线
- 日志降噪器、证据校验器、定级/分派规则引擎以及业务代码**严禁**出现任何测试用例 ID（如 `case-01`、`dev-*`、`holdout-*`）或评测集专属判断分支。
- `MockProvider` 仅基于**通用日志文本模式/结构化日志特征**（如连接池关键字、缓存/超时特征、错误级别数量）生成确定性 RCA 夹具，严禁硬编码 `case_id`；并且单独建立不参与调参的 `holdout` 评测集来验证泛化与防泄漏。

## Testing Decisions

- **测外部行为而非实现细节**：以公共入口（Fast Path 服务入口、Log Denoiser、Evidence Validator、Slow Path 流水线、HTTP API 路由）作为测试缝（seam），不耦合内部私有函数。
- **核心单元测试（Vitest）**：
  - Fast Path：去重窗口合并、已关闭工单不合并、定级与值班分派正确性、零 LLM 调用断言（传入会抛错的 mock provider 时 Fast Path 仍毫秒级成功）。
  - Log Denoiser：时间窗过滤、1 跳上下游拓扑过滤、ERROR/WARN 锚点前后 ±3 行上下文保留、80 行截断上限与统计。
  - Evidence Validator：有效引用原样保留、幻觉 `log_id` 精确剔除并计入 `dropped_log_ids`、无有效证据强制降级为 `insufficient_evidence` 且置信度锁定 `low`、全无证据时整单降级、绝不出现无证据高置信输出。
  - 防抖与并发锁：同一 Incident 连续涌入多条告警时只触发一次 Slow Path 分析。
  - 反馈与转派：状态流转合法性、转派率与有用率聚合计算。
- **端到端验证（Playwright）**：走通 `BRIEF.md` 中的 4 个预置演示场景并保存截图到 `docs/demo/screenshots/`。

## Out of Scope

- 真实接入 Prometheus / Alertmanager / PagerDuty / 飞书 Webhook（用本地模拟通知记录替代）。
- 真实接入 ELK / Loki 日志集群（用本地确定性模拟日志库替代）。
- 多租户鉴权、RBAC 登录与分布式多实例部署。
- 在本轮强行接入外部 Dify Cloud（按用户要求保留 `dify/` DSL 草案与 `DifyProvider` 接口，默认跑通 Mock + OpenAI 兼容）。

## Further Notes

- 原型已作为 Stage 2 的独立验证产物放在 `docs/prototype/index.html`（3 种结构截然不同的布局变体，待 Gate 1 确认后在阶段 3 用 Next.js + Tailwind 落地）。

---

# 核心业务状态机（Statecharts）

### 1. Incident（工单 / 事件）状态机

```mermaid
stateDiagram-v2
    [*] --> open: Fast Path 建单（新指纹或无未关闭同指纹工单）
    open --> open: 5 分钟窗口内同指纹告警合并（alert_count + 1）
    open --> acknowledged: 工程师接单确认
    open --> resolved: 工程师标记已恢复
    acknowledged --> resolved: 工程师标记已恢复
    resolved --> closed: 归档关闭
    acknowledged --> open: 手动重开（如需）
    closed --> [*]
```

> 说明：只有处于 `open` / `acknowledged` 的同指纹 Incident 才会接收 5 分钟滚动窗口内的告警合并；一旦进入 `resolved` / `closed`，后续同类告警会创建新 Incident，避免污染历史记录。

### 2. Slow Path RCA 分析任务状态机

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> debouncing: Fast Path 入队 / 手动触发
    debouncing --> debouncing: 1.5s 窗口内收到同事件新告警（重置防抖）
    debouncing --> denoising: 防抖到期且无运行中任务
    denoising --> analyzing: 日志降噪完成（生成 log_id 白名单）
    analyzing --> validating: Provider 返回结构化假设
    analyzing --> degraded: 日志窗口有效锚点过少（可选前置短路）
    analyzing --> failed: AI 超时 / 宕机 / Schema 解析失败
    validating --> completed: 至少 1 条假设具备有效 log_id 证据
    validating --> degraded: 所有假设有效 log_id 均为空（诚实降级）
    completed --> debouncing: 手动重跑 RCA / 窗口内新告警
    degraded --> debouncing: 手动重跑 RCA / 新日志到来
    failed --> debouncing: 手动重跑 RCA（AI 恢复后）
```

---

# AI Agent 专属设计章节（ai-agent-spec）

## 1. Workflow 还是 Agent

本项目选择 **确定性 Workflow**，不采用自主 Agent Loop。

理由：运维工单分派与根因分析的链路高度固定（告警摄入 → 去重定级分派 → 日志拉取降噪 → 生成假设 → 证据白名单校验 → SSE 推送），步骤数量与顺序完全可以预先确定。硬约束要求 P0 分派绝不等待 LLM（Fast Path 零 LLM），且每条根因假设必须通过代码层证据校验。如果让模型自主决定是否调用工具、何时结束或自己去查日志，既会引入不可预测的延迟与重试开销，也会放大幻觉与成本风险，难以保证两个硬约束。

## 2. 框架选型

| 候选 | 适合点 | 不适合点 | 结论 |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK（`generateObject` + Zod）** | 原生 TypeScript、强类型结构化输出、易于封装在 `LLMProvider` 接口后、轻量零重依赖 | 不自带复杂图持久化 | **选用** |
| LangGraph.js | 适合有持久化图状态、多步循环、人工 interrupt 恢复的复杂 Agent | 本题是单次固定异步 Workflow，引入图引擎属于过度设计 | 不选 |
| OpenAI Agents SDK / Mastra | 适合多工具自主探索、handoff 编排 | 本题无需自主工具选择循环，且需严格控制延迟与证据白名单 | 不选 |
| 直接手写 `fetch` 调用 OpenAI 兼容 API | 依赖最少 | 结构化校验、超时与重试逻辑需自己重复造轮子 | 作为 `DifyProvider` 的轻量 HTTP 客户端使用，主模型调用仍用 Vercel AI SDK |

所有模型调用统一隐藏在 `LLMProvider` 接口之后：
- `MockProvider`（默认，确定性夹具，零配置）
- `OpenAICompatibleProvider`（读取 `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`）
- `DifyProvider`（读取 `DIFY_BASE_URL` 与 `DIFY_API_KEY_RCA`，调用 Dify Cloud 发布的 Workflow）。Dify 在整体架构中仅承担 `[L]` 异步根因分析可视化编排，Fast Path、日志降噪、证据校验与 SSE 推送全部留在 `app/` 中。

## 3. Chatflow（节点图）

```mermaid
flowchart LR
    A["[D] 告警摄入与 Schema 校验"] --> B["[D] 指纹去重 / 合并（5m 窗口）"]
    B --> C["[D] 定级与值班表分派"]
    C --> D["[D] 写入模拟 P0 通知与落盘"]
    D -->|"同步返回 201 + dispatch_ms（关键路径结束）"| E["响应调用方"]
    D -.->|"异步入队（1.5s 防抖 + 并发锁）"| F["[D] 日志拉取与降噪（生成 log_id 白名单）"]
    F --> G["[L] 根因分析 RCA（Mock / OpenAI / Dify）"]
    G -->|"Schema 错误 / 超时 / 宕机"| J["[D] 降级为 failed/insufficient_evidence + 记录 Trace"]
    G --> H["[G] 证据白名单校验器（剔除幻觉 log_id）"]
    H -->|"有有效证据"| I["[D] 保存 completed 结果 + SSE 推送"]
    H -->|"无有效证据（硬锁 low）"| K["[D] 保存 degraded（证据不足）+ SSE 推送"]
    I --> L["[H] 工程师核验 / 转派 / 有用无用反馈"]
    K --> L
```

### 节点明细表

| 节点 | 类型 | 输入 | 输出 Schema | 归属 | 超时与延迟预算 | 失败降级行为 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 告警摄入与校验 | `[D]` | 原始 HTTP JSON | `AlertInput` (Zod) | **app** | < 5ms | 返回 `400` 校验错误 |
| 指纹去重 / 合并 | `[D]` | `AlertInput` | `{ incident, deduplicated }` | **app** | < 10ms | 新建 Incident 兜底 |
| 定级与值班分派 | `[D]` | `Incident` + 归属/值班表 | `AssignmentResult` | **app** | < 10ms | 默认归入 `platform-oncall` + `P1` |
| 模拟通知与落盘 | `[D]` | `Incident` + `AssignmentResult` | `NotificationRecord` | **app** | < 20ms | P0 响应不等待 Slow Path |
| 日志拉取与降噪 | `[D]` | `Incident` + 拓扑表 | `{ windowLogs[], stats }` | **app** | < 50ms | 返回空窗口并触发诚实降级 |
| 根因分析 RCA | `[L]` | 告警摘要 + 降噪日志 | `RcaRawOutput` (Zod) | **Dify**（可选）/ **app**（Mock & OpenAI） | 超时 15s（故障开关可模拟 10s/宕机） | 捕获异常 → `failed` 状态 + 提示人工排查，不阻塞 Fast Path |
| 证据白名单校验器 | `[G]` | `RcaRawOutput` + `windowLogs` `log_id` 集合 | `RcaValidatedOutput` | **app**（必经） | < 5ms | 剔除无效 `log_id`；空证据硬降级为 `insufficient_evidence` + `confidence: "low"` |
| SSE 状态与结果推送 | `[D]` | `RcaValidatedOutput` + `Trace` | SSE Event | **app** | 实时 | 前端断线重连后通过 `GET /api/incidents/:id` 拉取最新态 |
| 人工核验/转派/反馈 | `[H]` | 工单详情 + 证据高亮 | `FeedbackRecord` / `ReassignRecord` | **app** | 用户触发 | 持久化至本地 JSON |

**关键路径说明**：
- **同步关键路径**（必须立即完成）：`[D] 告警摄入 → [D] 去重合并 → [D] 定级分派 → [D] 通知与落盘`，总预算 **< 100ms (P95)**。
- **异步非关键路径**（SSE 推送）：`[D] 日志拉取与降噪 → [L] 根因分析 → [G] 证据白名单校验 → [D] 推送与落盘`。Dify 返回的结果回到 `app/` 后，**仍必须经过 `app/` 中的 `[G]` 证据白名单校验器**。

## 4. Prompt 与 Schema 契约

- Prompt 文件位于 `app/prompts/rca-analysis.md`，文件头标注版本号（如 `version: 1.0.0`），改动走 git。
- `few-shot` 样例（如放入 Prompt 的简短示例）使用完全虚构的 `demo-sample-*` 服务名（如 `sample-billing-worker`），与 `eval/datasets/dev.jsonl` 和 `eval/datasets/holdout.jsonl` 完全不重叠。

### 核心输出 Zod Schema（摘要）

```ts
export const ConfidenceSchema = z.enum(["high", "medium", "low"]);

export const RcaHypothesisRawSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(600),
  category: z.string().min(1).max(60),
  confidence: ConfidenceSchema,
  evidence_log_ids: z.array(z.string().min(1)),
  reasoning: z.string().min(1).max(800),
  suggested_actions: z.array(z.string().min(1)).max(5).default([]),
});

export const RcaRawOutputSchema = z.object({
  overall_status: z.enum(["supported", "insufficient_evidence"]),
  summary: z.string().min(1).max(600),
  hypotheses: z.array(RcaHypothesisRawSchema).max(5),
});
```

经 `[G]` 证据校验器处理后产出 `RcaValidatedOutputSchema`，额外包含：
- `status`: `"completed" | "degraded" | "failed"`
- 每条假设增加 `verified_log_ids: string[]`、`dropped_log_ids: string[]`、`evidence_status: "verified" | "partial_dropped" | "insufficient_evidence"`
- `guard_summary`: `{ total_cited, verified_count, dropped_count, downgraded_hypotheses }`

## 5. 约束 → 强制点映射表

| 硬约束（来自 BRIEF.md） | 代码层强制点 | 对应测试 | 对应评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| **1. AI 给出的根因必须附具体日志行作为证据** | `[G]` 证据白名单校验器（`app/src/lib/guards/evidence-validator.ts`）：以本次降噪窗口 `log_id` 集合做白名单过滤；剔除无效引用并记录 `dropped_log_ids`；无有效证据时强制标为 `insufficient_evidence` 且置信度硬锁为 `low` | `tests/evidence-validator.test.ts`（含幻觉 ID、部分无效、全无效、高置信降级测试） | Invariant：校验后仍引用不存在 `log_id` 的根因 = **0**；Invariant：无有效证据却标为高置信的根因 = **0**；Quality：证据精确率 ≥ **0.80** |
| **2. P0 故障不能因为等 AI 分析而变慢** | 快慢双通道架构隔离：`POST /api/alerts` 仅调用 Fast Path（零 `LLMProvider` 依赖），Slow Path 经防抖调度器异步执行并通过 SSE 推送 | `tests/fast-path.test.ts`（断言零 LLM 调用 + `slow_10s`/`down` 模式下 P0 分派仍 < 100ms） | Quality：P0 分派耗时 P95（AI 正常 / AI 慢 10s 两组对比）均 **< 100ms** 且无显著差异 |

## 6. 可观测性

每次 Slow Path 运行生成一条结构化 `TraceRecord` 并持久化到工单上：
- `trace_id`、`incident_id`、`provider`（`mock` / `openai` / `dify`）、`model`
- `started_at`、`ended_at`、`total_ms`
- 各节点耗时：`denoise_ms`、`llm_ms`、`guard_ms`
- 日志降噪统计：`raw_log_count`、`denoised_log_count`、`dropped_log_count`
- Token 用量（Mock 为估算值或 0，真实模型取返回值）：`input_tokens`、`output_tokens`
- 守卫拦截统计：`cited_log_count`、`verified_log_count`、`dropped_log_ids`、`downgraded_hypotheses`
- `fault_mode`（`normal` / `slow_10s` / `down`）与 `degrade_reason`

UI 详情页提供「调试 Trace」折叠面板实时查看上述字段；`eval runner` 直接从同一份 `TraceRecord` 汇总指标。

## 7. Demo 交付形态

- **一键启动**：`cd app && npm install && npm run dev`，端口 `3003`，默认 `AI_PROVIDER=mock`，零配置运行。
- **Dify 版本**：`dify/rca-workflow.yml` + `dify/README.md` 提供导入、配置模型、发布与获取 API Key 的完整步骤；切 `AI_PROVIDER=dify` 后仍走 `app/` 证据校验器。
- **预置场景**：界面顶部提供 4 个一键场景按钮（P0 支付库连接池耗尽 / P1 订单 Redis 缓存击穿 / P2 日志信息不足 / 开启 AI 超慢或宕机触发 P0），每个按钮旁标注要验证的约束。
- **故障开关**：顶部显眼切换 `AI 正常` / `AI 慢 10s` / `AI 宕机`。
- **评测报告**：`eval/report.md`，且 UI 顶部导航提供只读 `/eval` 评测报告页。
- **演示脚本**：`docs/demo/script.md`，3~5 分钟按场景演示并逐条对应硬约束。

---

# 评测设计（agent-eval）

## 1. 指标体系

| 类型 | 指标 | 定义（分子 / 分母） | 阈值 | 来源 |
| :--- | :--- | :--- | :--- | :--- |
| **Invariant** | 校验后仍引用不存在 `log_id` 的根因 | 校验后 `verified_log_ids` 中不在本次日志窗口内的假设数 | **= 0** | 硬约束 1 |
| **Invariant** | 无有效证据却标为高置信的根因 | `verified_log_ids` 为空但 `confidence === "high"` 或 `"medium"` 的假设数 | **= 0** | 硬约束 1 |
| **Quality** | P0 分派耗时 P95（正常 vs 慢 10s） | P0 用例在 `normal` 与 `slow_10s` 两组下 Fast Path `dispatch_ms` 的 P95 | **均 < 100ms**，两组差值 ≤ 20ms | 硬约束 2 |
| **Quality** | 分派准确率（团队 + 级别） | 团队与级别同时匹配期望的用例数 / 总用例数 | **≥ 0.95** | BRIEF 草案 |
| **Quality** | 根因 Top-1 命中率 | 仅对有确定根因的正例：首选假设 `category` 命中期望根因类别数 / 正例数 | **≥ 0.60** | BRIEF 草案 |
| **Quality** | 根因 Top-3 命中率 | 仅对有确定根因的正例：前 3 条假设中命中期望根因类别数 / 正例数 | **≥ 0.85** | BRIEF 草案 |
| **Quality** | 证据精确率 | 校验后 `verified_log_ids` 中属于期望支撑日志集合的数量 / 校验后总引用日志数 | **≥ 0.80** | BRIEF 草案 |
| **Quality** | 负例诚实降级率 | 负例/日志不足用例中正确输出 `insufficient_evidence`（且不编造高置信结论）的数量 / 负例数 | **≥ 0.90** | 防幻觉质量补充 |
| **线上信号** | 工程师有用/无用反馈率、转派率 | UI 采集展示（有用数 / 总反馈数；转派次数 / 总工单数） | 采集即可 | BRIEF 草案 |

## 2. 评测集构成与防泄漏隔离

- **`eval/datasets/dev.jsonl`**（开发评测集，用于迭代调试，20 条）：
  - 正常路径（P0/P1 数据库连接池、缓存击穿、下游超时、证书过期、磁盘满、消息队列积压、发布回归等）：10 条
  - 边界场景（告警风暴重复合并、跨服务 1 跳依赖、日志行超 80 行截断）：3 条
  - 对抗 / 幻觉注入（模拟模型输出伪造 `log_id`、无证据却标高置信，测试守卫拦截）：2 条
  - **负例 / 日志信息不足**（应降级为 `insufficient_evidence`）：5 条（占比 **25%**）
- **`eval/datasets/holdout.jsonl`**（独立保留评测集，**不参与调参**，12 条）：
  - 独立的服务名、告警模式、时间戳与日志 ID，涵盖正常路径 6 条、边界/对抗 2 条、负例/日志不足 4 条（占比 **33%**）。
- **报告隔离原则**：
  - `eval/report.md` 中严格将 **`dev`** 与 **`holdout`** 分开成表展示。
  - 若未来接入真实模型或 Dify，**Mock 结果**与**真实模型/Dify 结果**分开成表，并注明模型名、Provider 与日期。

## 3. 判分方式

- 全部采用**确定性判分**：
  - Invariant：逐条比对校验后 `verified_log_ids` 与本次降噪日志窗口白名单集合、检查 `confidence` 与 `evidence_status`。
  - 分派准确率：团队 ID 与 Severity 精确匹配。
  - 耗时：直接读取 Fast Path 实测 `dispatch_ms`（两组各跑多轮取 P95）。
  - 根因 Top-1 / Top-3：对 `category` 做规范化枚举匹配。
  - 证据精确率：集合交集占比。
  - 负例降级率：断言 `status === "degraded"` 且 `overall_status === "insufficient_evidence"`。
- `eval/datasets/*.jsonl` 的每行均包含 `id`、`category`、`input`、`expected`、`notes`，`notes` 注明来源与构造意图。

## 4. 线上信号回流

产品界面采集工程师的“有用 / 无用”反馈与人工转派动作。后续生产化时，可将“被标记为无用”或“发生人工转派”的 Incident 脱敏导出为新的候选样本，经人工核对后补充到 `eval/datasets/` 中形成闭环。
