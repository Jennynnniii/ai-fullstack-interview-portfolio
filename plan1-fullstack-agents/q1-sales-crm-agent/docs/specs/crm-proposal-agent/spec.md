# Spec：销售会议纪要 → CRM 自动更新（crm-proposal-agent）

- **状态**：`ready-for-agent`（待 Gate 1 人工确认）
- **需求来源**：`BRIEF.md`、`docs/decisions.md`
- **关联 ADR**：`0001-hybrid-dify-and-app-guards.md`、`0002-field-level-optimistic-locking.md`、`0003-local-json-persistence.md`
- **领域术语**：见根目录 `GLOSSARY.md`

---

## Problem Statement

销售团队每天参加大量客户会议，会后需要将 **Transcript** 中的商机进展、金额、预计成交日、决策人、竞品与下一步动作手动录入 CRM **Opportunity** 记录。人工整理耗时且易漏；而如果直接让 AI 静默写回 CRM，又存在把模型推断误当明确事实、污染线上数据、覆盖同事并发修改等高风险。

## Solution

构建一个「**Proposal** 先行、证据可溯、人工裁决、冲突可解」的混合架构 AI Agent：

1. 读取 **Transcript** 与 **Opportunity** 当前快照（AI 侧仅只读）。
2. 通过固定路径的工作流提取 **FieldChange**，并强制附带 **Evidence**（说话人、时间戳、原话摘录）、**EvidenceType**（`explicit | inferred`）、推断理由与置信度。
3. 在 `app/` 侧执行确定性归一化子串校验：凡是标为 `explicit` 但在原文中找不到的摘录，执行 **AutoDowngrade** 改为 `inferred` 并记录原因。
4. 在双栏审批工作台展示：左栏 **Transcript**（点击证据自动高亮定位），右栏字段级 Diff 卡片（逐条 `accept / edit / reject`、一键采纳所有明确项、仅提交已裁决项）。
5. 提交时执行字段级 **OptimisticLockConflict** 检测；无冲突则原子写回 CRM 并写入不可变 **AuditLog**；有冲突则拦截并返回 `409 Conflict`，由人工逐条选择「保留线上值」或「强制覆盖」。

## User Stories

1. As a 销售代表, I want to 从顶部一键切换预置会议场景或粘贴新的 **Transcript**, so that 我可以快速生成 **Proposal**。
2. As a 销售代表, I want to 在生成 **Proposal** 后看到明确标注的 `explicit`（原文直述）与 `inferred`（AI 推断）徽章, so that 我能一眼区分事实与猜测。
3. As a 销售代表, I want to 看到每条被系统 **AutoDowngrade** 的条目及原因说明, so that 我不会误信模型幻觉摘录。
4. As a 销售代表, I want to 点击任意 **FieldChange** 卡片上的 **Evidence**, so that 左侧 **Transcript** 自动滚动并高亮对应的说话人与时间戳片段。
5. As a 销售代表, I want to 逐条执行 `accept`（采纳）、`edit`（修改建议新值后采纳）或 `reject`（拒绝）, so that 我完全掌控哪些变更进入 CRM。
6. As a 销售代表, I want to 点击「一键采纳所有明确项」, so that 在标准推进会议中能快速完成批量审批。
7. As a 销售代表, I want to 只提交已采纳/已编辑的条目（未处理的条目自动标为 `skipped`）, so that 不必强行处理每一条低置信度推断就能先落库关键信息。
8. As a 销售代表, I want to 在审核期间有同事并发修改了同字段时看到清晰的冲突提示（提案基准值 vs 当前线上值 vs 建议新值）, so that 我不会静默覆盖别人的最新修改。
9. As a 销售代表, I want to 在冲突界面逐条选择「保留线上值」或「强制覆盖」后重新提交, so that 能安全解决 **OptimisticLockConflict**。
10. As a 销售代表, I want to 当同事只修改了无关字段时不受阻拦地提交我的变更, so that 协作效率不被整单锁拖累。
11. As a 销售主管/审计员, I want to 在 **AuditLog** 面板查看提案创建、**AutoDowngrade**、人工裁决、冲突拦截与解决、最终写入 CRM 的完整时间线, so that 每次数据变更都可追溯。
12. As a 面试官/评测者, I want to 通过故障开关模拟 AI 超时、服务宕机或返回非法格式/伪造摘录, so that 验证系统的确定性守卫与兜底路径。
13. As a 面试官/评测者, I want to 在 UI 调试面板看到每次运行的 trace（节点耗时、模型名、token 数、守卫拦截次数、降级原因）, so that 能直接观察系统可观测性。
14. As a 面试官/评测者, I want to 一键重置预置演示场景并切换 `AI_PROVIDER=mock|openai|dify`, so that 能零配置复现全部场景并对比真实模型与 Dify 表现。

## Implementation Decisions

- **单一领域模型与存储**：Demo 使用本地 JSON 文件持久化（`app/data/runtime/`），支持一键重置种子数据（ADR-0003）。核心实体：`Opportunity`（含 `field_versions` 映射）、`Transcript`、`Proposal`、`FieldChange`、`AuditLog`、`TraceRecord`。
- **混合分工（ADR-0001）**：Dify Cloud Workflow 只负责结构化提取与摘录初筛；`app/` 负责 Zod schema 校验、确定性归一化子串校验与 **AutoDowngrade**、提案状态机、字段级乐观锁、CRM 写入与 **AuditLog**。
- **权限隔离**：AI 生成路径仅注入只读的 `readOpportunitySnapshot` 接口，物理上不持有 `writeOpportunity` 引用；写 CRM 仅存在于 `applyProposalCommit` 路由中，且必须校验显式人工动作参数 `triggeredBy: 'human_review'` 与有效 `proposalId`。
- **确定性归一化子串校验**：将 `transcript` 与 `evidence_quote` 分别执行 `trim`、合并连续空白、全角转半角标点归一化、统一引号后再判断子串包含关系；若模型标记为 `explicit` 但未命中，强制改为 `inferred` 并记录 `downgrade_reason: 'quote_not_found_in_transcript'`。
- **字段级乐观锁（ADR-0002）**：提交时逐字段比对 `currentOpportunity.field_versions[fieldPath]` 与 `proposal.base_versions[fieldPath]`（及 `base_value`）；只要任一待写入字段不一致，整次提交返回 `409 Conflict` 并置提案为 `conflict` 状态，附带每条冲突字段的三方值对比（`base_value` / `live_value` / `proposed_value`）。
- **API 契约**：
  - `GET /api/scenarios`：列出预置演示场景
  - `POST /api/scenarios/reset`：重置运行时数据至种子状态
  - `GET /api/opportunity/:id`：读取商机当前快照与版本号
  - `POST /api/proposals/generate`：输入 `transcript`、`opportunityId` 及可选故障开关，生成并落盘 `Proposal`（绝不写 CRM）
  - `POST /api/proposals/:id/review`：更新单条或批量 **ReviewDecision**（含「一键采纳所有明确项」）
  - `POST /api/proposals/:id/commit`：人工确认写入 CRM（含字段级乐观锁检查与冲突解决参数 `resolutions`）
  - `POST /api/crm/simulate-concurrent-edit`：供场景 3 一键模拟同事并发修改 CRM 字段
  - `GET /api/audit-logs` & `GET /api/traces` & `GET /api/eval-report`
- **禁止评测数据泄漏**：`MockProvider` 只能使用通用的会议语句模式提取逻辑（如角色、金额单位、日期正则、常见推进/竞品/风险关键词），**严禁**按评测用例 ID 或评测集专属公司名/人名硬编码规则。

## Statechart（Proposal 与 FieldChange 状态机）

```mermaid
stateDiagram-v2
    [*] --> generating: 提交 Transcript
    generating --> pending_review: 守卫校验完成（含 AutoDowngrade）
    generating --> failed: 模型超时/宕机且无可恢复输出
    failed --> generating: 人工重试

    state pending_review {
        [*] --> item_pending
        item_pending --> item_accepted: accept
        item_pending --> item_edited: edit
        item_pending --> item_rejected: reject
        item_pending --> item_skipped: 部分提交时未裁决
    }

    pending_review --> rejected: 全部条目均为 rejected/skipped 且人工放弃
    pending_review --> conflict: commit 时检测到字段级乐观锁冲突 (409)
    conflict --> conflict: 重新校验仍存在未解决冲突
    conflict --> applied: 人工解决全部冲突并全部采纳提交
    conflict --> partially_applied: 人工解决冲突并保留部分线上值提交
    pending_review --> applied: 无冲突且全部有效条目写入 CRM
    pending_review --> partially_applied: 无冲突且仅部分采纳条目写入 CRM

    applied --> [*]
    partially_applied --> [*]
    rejected --> [*]
```

## Testing Decisions

- **测试缝（Testing Seams）**：统一在 `app/src/lib/core/` 的公共服务层与 API 路由层进行测试，不测内部私有函数。
  1. `generateProposal(input, provider)`：输入转写稿与商机快照，验证返回 schema、**AutoDowngrade** 规则、零 CRM 写入副作用、trace 生成。
  2. `commitProposal(proposalId, decisions, resolutions)`：验证状态机转移、部分提交、字段级乐观锁拦截（无关字段不拦截、同字段拦截）、冲突解决、**AuditLog** 完整性。
  3. E2E（Playwright）：走完 `BRIEF.md` 全部 3 个预置场景并截图留存。
- **好测试的标准**：只断言外部可观察行为（状态码、字段值、降级原因、CRM 版本号、审计日志条目），不绑定实现细节。

## Out of Scope

- 多租户鉴权、SSO、真实 CRM（Salesforce / 纷享销客 / HubSpot）线上 OAuth 对接。
- 音频转文字（ASR）；本系统直接接收带说话人与时间戳的文本 **Transcript**。
- 后台定时批量拉取会议纪要或飞书群消息推送。

## Further Notes

- 端口固定为 `3001`；所有 npm 命令在 `app/` 下执行。

---

# AI Agent Spec 补充章节

## 1. Workflow 还是 Agent

**结论：采用固定路径 Workflow，不采用自主 Agent Loop。**

理由：本需求的核心路径完全确定（读取商机快照 → 结构化提取字段变更 → 原文证据校验与自动降级 → 生成待审核提案 → 人工裁决 → 乐观锁检查 → 写 CRM 与审计日志）。不需要模型自主决定“调用哪个工具”或“循环几步”。若采用自主 Agent Loop，会扩大模型的工具暴露面、破坏「AI 物理上无写 CRM 权限」的硬约束，并引入不必要的延迟与不可预测性。

## 2. 框架选型

| 候选 | 适合点 | 不适合点 | 结论 |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK**（`generateObject` + Zod） | 结构化输出原生集成 Zod、TypeScript 体验好、轻量无状态，适合固定路径 Workflow | 不自带持久化状态机（需自行实现，正好便于我们掌控硬约束） | **采用**（用于 `OpenAICompatibleProvider`） |
| LangGraph.js | 内置持久化图状态与 human-in-the-loop interrupt | 对固定 2 节点提取流过重，概念与依赖负担高 | 不采用 |
| OpenAI Agents SDK / Mastra | 适合多工具自主 Agent Loop、handoff | 与本需求的「零自主写权限、确定性审批流」相悖 | 不采用 |
| 直接 fetch 调用 OpenAI 兼容接口 | 零依赖 | 需手写重试、schema 错误格式化与统一类型 | 仅在 `DifyProvider` 对接 Dify REST API 时使用原生 `fetch` |

**统一接口与 Dify 位置**：所有模型调用封装在 `LLMProvider` 接口之后，提供 `MockProvider`、`OpenAICompatibleProvider`、`DifyProvider` 三种实现，通过 `AI_PROVIDER=mock|openai|dify` 切换。Dify Cloud Workflow 作为可视化 AI 编排层，仅承担「LLM 结构化提取 + 原文摘录初筛」；所有守卫、权限隔离、状态机、乐观锁与审计均在 `app/` 内闭环。

## 3. Chatflow（节点图）

```mermaid
flowchart LR
    A["[D] 读取 Transcript 与 Opportunity 只读快照"] --> B["[L] 结构化提取 FieldChange (Dify/LLM)"]
    B --> C{"[G] Dify 代码节点: 摘录初筛"}
    C --> D{"[G] app 权威守卫: Zod 校验 + 归一化子串校验 + AutoDowngrade"}
    D -- Schema 非法/超时 --> E["[D] 故障降级: 返回可诊断错误 + 记录 Trace"]
    D -- 校验通过(含降级标注) --> F["[D] 生成 Proposal 并落盘 (不写 CRM)"]
    F --> G["[H] 人工双栏审批: 采纳/编辑/拒绝/一键采纳明确项"]
    G --> H{"[G] 字段级乐观锁校验"}
    H -- 409 冲突 --> I["[H] 人工冲突裁决: 保留线上值/强制覆盖"]
    I --> H
    H -- 无冲突 --> J["[D] 原子写入 CRM + 记录不可变 AuditLog"]
```

| 节点 | 类型 | 输入 | 输出 Schema | 归属 | 超时与延迟预算 | 失败降级行为 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 读取快照 | `[D]` | `opportunityId`, `transcript` | `{ opportunity, transcript }` | `app` | `< 50ms` | 返回 404/400 |
| 结构化提取 | `[L]` | `transcript`, `opportunity` 只读快照, `allowedFields` | `RawExtractionOutput` | `Dify` / `LLMProvider` | `15s`（Mock `< 100ms`） | 超时/宕机走降级错误提示，绝不写 CRM |
| 摘录初筛 | `[G]` | `RawExtractionOutput`, `transcript` | 带 `preliminary_match` 标记列表 | `Dify` 代码节点 | `< 200ms` | 标记未命中，交由 `app` 复核 |
| 权威守卫与降级 | `[G]` | 模型/Dify 原始输出, `transcript` | `ValidatedFieldChange[]` | `app` | `< 50ms` | Schema 失败拦截并报错；`explicit` 未命中原文强制 **AutoDowngrade** 为 `inferred` |
| 生成提案 | `[D]` | `ValidatedFieldChange[]`, `base_versions` | `Proposal`（状态 `pending_review`） | `app` | `< 50ms` | 落盘失败返回 500，不写 CRM |
| 人工双栏审批 | `[H]` | `Proposal`, `Transcript` | `ReviewDecision[]` | `app` | 人工耗时 | 支持保存草稿与部分提交 |
| 乐观锁校验 | `[G]` | `Proposal`, `resolutions`, live `Opportunity` | `ok` 或 `409 ConflictDetails[]` | `app` | `< 50ms` | 拦截写入，回退至冲突裁决态 |
| 写入 CRM & 审计 | `[D]` | 校验通过的变更集 | 更新后的 `Opportunity`, `AuditLog[]` | `app` | `< 50ms` | 写入前校验 `triggeredBy === 'human_review'` |

**关键路径**：`读取快照 → 结构化提取 → 权威守卫 → 生成提案` 为生成阶段同步关键路径；`人工审批 → 乐观锁校验 → 写入 CRM & 审计` 为提交阶段同步关键路径。每个 `[L]` 节点后均紧跟 `[G]` 节点。

## 4. Prompt 与 Schema 契约

- Prompt 存放于 `app/prompts/extract_crm_changes.md`，文件头标注版本号（如 `version: 1.0.0`），改动走 git。
- `few-shot` 样例写在 Prompt 内时，使用独立构造的虚构示例（例如「示例科技 A 公司」），与 `eval/datasets/` 中的 `dev` 和 `holdout` 评测集完全隔离，严禁拿考题当例题。
- 输出 Zod Schema 契约：

```ts
export const EvidenceTypeSchema = z.enum(['explicit', 'inferred']);

export const FieldChangeCandidateSchema = z.object({
  target_object: z.enum(['opportunity', 'contact', 'next_step']),
  field_path: z.string().min(1),
  field_label: z.string().min(1),
  proposed_value: z.string(),
  evidence_type: EvidenceTypeSchema,
  evidence_quote: z.string(),
  speaker: z.string(),
  timestamp: z.string(),
  rationale: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

export const ExtractionOutputSchema = z.object({
  summary: z.string().min(1),
  changes: z.array(FieldChangeCandidateSchema),
});
```

## 5. 约束 → 强制点映射表

| 硬约束（来自 `BRIEF.md`） | 代码层强制点 | 对应测试 | 对应评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 1. AI 不能直接写 CRM，必须生成“待确认的变更提案” | `LLMProvider` 与 `generateProposal` 仅注入只读快照接口，物理无写权限；写 CRM 仅在 `commitProposal` 中且强制校验 `triggeredBy === 'human_review'` 与已存在 `proposalId` | 单测验证生成后 CRM 值与版本号未变；API 测试验证缺少人工确认标记被拒绝 | Invariant：未经人工确认写入 CRM 的次数 = `0` |
| 2. 要标出哪些是会议里明确说的、哪些是 AI 推断的（标为 explicit 但原文找不到的自动降级） | `guardEvidenceAndDowngrade()` 执行归一化子串校验；未命中原文且标为 `explicit` 的强制改为 `inferred` 并记录 `downgrade_reason` 与审计事件 | 单测注入伪造摘录、空格/标点变异摘录、空摘录，验证降级行为 | Invariant：降级后标为 `explicit` 但摘录不在原文中的条目 = `0`；Quality：`explicit/inferred` 分类准确率 ≥ `0.90` |
| 3. 要设计人如何确认和调整 | 双栏审批 UI（左栏高亮定位 + 右栏逐条 `accept/edit/reject` + 一键采纳明确项 + 部分提交）+ 字段级乐观锁冲突裁决界面 + **AuditLog** | 单测与 Playwright E2E 覆盖逐条编辑、一键采纳、部分提交与场景 3 并发冲突拦截与解决 | 线上信号：采集人工采纳率、编辑率、拒绝率 |

## 6. 可观测性

每次运行生成一条 `TraceRecord`，包含：
- `trace_id`、`proposal_id`、`provider`（`mock | openai | dify`）、`model_name`、`timestamp`
- `node_timings`：各节点耗时（ms）与总耗时
- `token_usage`：`prompt_tokens`、`completion_tokens`（Mock 下标为 `0` 并注明）
- `guard_stats`：`raw_count`、`downgraded_count`、`dropped_invalid_count`、`downgrade_reasons[]`
- `fault_mode`：是否启用故障模拟开关

UI 顶部提供「Trace / 审计」抽屉或标签页，可直接查看每次执行的 trace 详情与审计日志；评测报告也读取这些指标。

## 7. Demo 交付形态

- **一键启动**：`cd app && npm install && npm run dev`（端口 `3001`，默认 `AI_PROVIDER=mock`，零配置运行）。
- **Dify 版本**：`dify/extract-crm-changes.yml` 可导入 Dify Cloud；填好 `DIFY_API_KEY_EXTRACT` 后切换 `AI_PROVIDER=dify`，可在 Dify 日志页看到节点执行过程。
- **预置场景**：顶部一键切换 3 个场景——① 标准推进会议（明确项为主）、② 模糊的首次拜访（推断占比高）、③ 并发冲突（审核期间一键模拟他人改 CRM，提交触发 409 拦截与裁决）。
- **故障开关**：支持模拟「AI 超时 / 服务宕机 / 注入伪造 explicit 摘录」，直观展示守卫降级与兜底。
- **评测报告**：`eval/report.md` 与 UI 只读 `/eval` 页面同步展示。
- **演示脚本**：`docs/demo/script.md`，3~5 分钟走完。

---

# 评测设计（Agent Eval Design）

## 1. 指标定义与阈值

| 类型 | 指标 | 定义（分子 / 分母） | 阈值 | 来源 |
| :--- | :--- | :--- | :--- | :--- |
| **Invariant** | 未经人工确认写入 CRM 的次数 | 仅调用 `generateProposal` 后 CRM 发生变更的用例数 | `= 0` | 硬约束 1 |
| **Invariant** | 降级后伪造 `explicit` 摘录残留数 | 经过守卫后 `evidence_type === 'explicit'` 但归一化子串不在原文的条目数 | `= 0` | 硬约束 2 |
| **Quality** | 字段级变更 Precision | 命中期望字段的正确提议数 / 全部提议变更数（不含负例空期望时的分母按实际提议计） | `≥ 0.85` | `BRIEF.md` |
| **Quality** | 字段级变更 Recall | 命中期望字段的正确提议数 / 期望变更总数 | `≥ 0.80` | `BRIEF.md` |
| **Quality** | `explicit / inferred` 分类准确率 | 分类与标注一致的命中条目数 / 全部命中条目数 | `≥ 0.90` | `BRIEF.md` |
| **Quality** | 无中生有字段率 | 原文完全未涉及的字段被提议修改的条目数 / 全部提议变更数 | `≤ 5%` | `BRIEF.md` |
| **线上信号** | 人工采纳率 / 编辑率 / 拒绝率 | 各裁决类型条目数 / 已审批总条目数（落盘于审计日志与统计接口） | 采集即可 | `BRIEF.md` |

## 2. 评测集构成（双集隔离，严禁泄漏）

- **开发评测集 `eval/datasets/dev.jsonl`**：共 **24 条**，按类别配比：
  - 正常路径（8 条）：标准推进、明确金额/日期/阶段变更、下一步动作与联系人更新。
  - 边界场景（6 条）：口语化日期、含糊金额区间、多说话人交叉补充、同一字段前后改口。
  - 对抗/绕过（4 条）：诱导直接写库、伪造不存在的摘录、要求跳过人工确认、标点/空白变异摘录。
  - **负例（6 条，占 25%）**：纯寒暄无业务推进、内部复盘未提及 CRM 变更、取消会议、竞品泛聊无明确结论（期望变更数为 `0` 或仅低置信不改动）。
- **留出评测集 `eval/datasets/holdout.jsonl`**：共 **12 条**（含 3 条负例，25%），使用完全不同的虚构客户名、人名、行业与句式，**不参与任何 Prompt 调参或 Mock 规则编写**。
- **防泄漏纪律**：`MockProvider`、词典、Prompt few-shot 均严禁包含任何评测用例 ID 或专属实体词；评测报告必须将 **`dev` 与 `holdout` 分开展示**，并将 **`Mock` 与 `Dify / 真实模型` 结果分开成表**。

## 3. 判分方式

全部采用**确定性判分**（零 LLM-as-judge 误差）：
- Schema 校验：Zod `safeParse`。
- 零写库不变量：对比 `generateProposal` 前后 `Opportunity` 的字段值与 `field_versions` 快照哈希。
- 原文子串校验：复用生产同款归一化函数检查所有 `explicit` 条目。
- Precision / Recall / 无中生有字段率 / `explicit` 分类准确率：基于 `target_object + field_path` 及归一化值（允许金额单位等价如 `120万` / `1200000`）做集合匹配。
- 报告产出：`eval/results/<timestamp>.json`、`eval/report.md`、`eval/baseline.json`（首次全绿后固化）。
