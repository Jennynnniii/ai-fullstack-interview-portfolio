# Spec：运营内容合规检查助手

- **状态**：`ready-for-agent`（待 Gate 1 确认）
- **需求来源**：[BRIEF.md](../../../BRIEF.md)
- **决策依据**：[decisions.md](../../decisions.md)、[ADR-0001](../../adr/0001-dual-layer-fail-closed-disambiguation.md)、[ADR-0002](../../adr/0002-offset-map-text-normalization.md)、[ADR-0003](../../adr/0003-hybrid-dify-workflow-with-local-guards.md)
- **领域术语**：[GLOSSARY.md](../../../GLOSSARY.md)

---

## Problem Statement

运营人员在发布活动文案、商品详情、社媒推文前，面临广告法违禁词、虚假/夸大宣传与品牌调性偏离三重风险：
1. 纯靠人工审核漏检率高、口径不一致，且难以识别空格/符号/形近字等绕过写法；
2. 纯靠 AI 审核存在服务不可用、超时、幻觉漏检风险，不能作为唯一防线；
3. 传统敏感词拦截误报极多（例如否定语境“我们不说自己是最好的”或作品名《最佳拍档》），且只报红词不解释原因、不给改写，导致运营为了赶进度直接绕过系统。

## Solution

构建「运营内容合规检查助手」（端口 `3005`）：
1. **文本归一化 + 原文偏移映射**：确定性地识别全半角、零宽字符、分隔符、繁简与形近字绕过，精确高亮原文并支持一键替换。
2. **L1 规则引擎兜底**：本地执行极限词、医疗/金融承诺正则与白名单过滤；每条规则显式区分 `disambiguable`（可消歧）与硬红线（不可豁免），AI 离线时仍独立拦截红线。
3. **L2 AI 语义审查与上下文消歧**：经统一 `LLMProvider`（支持 `mock` / `openai` / `dify`）发现规则抓不到的隐晦虚假宣传和品牌调性问题，并对 `disambiguable=true` 的 L1 命中做上下文消歧。
4. **可解释结果与发布门禁**：每条违规项展示来源、级别、依据条款、通俗解释与一键改写；仅未解决的 `block`（阻断）项禁用主「确认发布」按钮，并提供必填理由的受控「申请特批绕过」通道。
5. **误报闭环与规则健康度看板**：支持标记误报、加入白名单，实时统计每条规则的命中数、误报标记数、误报率、消歧降级数与绕过发布次数，并对高误报规则预警。

## User Stories

1. As an 运营人员, I want to paste or edit a 待审稿件（Draft） and run compliance checks in one click, so that I catch legal and brand issues before publishing.
2. As an 运营人员, I want obfuscated terms like `全 网 第 一` or fullwidth/homoglyph variants to be highlighted accurately in my original text, so that I know the exact span to fix.
3. As an 运营人员, I want one-click replacement suggestions on every actionable 违规项, so that I can fix issues without rewriting from scratch.
4. As an 运营人员, I want every 违规项 to explain which rule or law clause it violates in plain language, so that I trust the verdict and learn how to avoid future violations.
5. As an 运营人员, I want false-positive traps such as negation contexts or titles of works to be automatically downgraded to 已豁免 and collapsed, so that I am not interrupted by noisy alerts.
6. As an 运营人员, I want to toggle an "AI 离线" switch and still see 硬红线 blocked by L1 rules, so that an AI outage never lets illegal copy slip through.
7. As an 运营人员, I want only `block` issues to disable the main Publish button while `warn` and `suggest` allow publishing, so that low-risk suggestions do not stall urgent campaigns.
8. As an 运营人员, I want a controlled "申请特批绕过" flow when a Draft is blocked, requiring a reason that gets logged, so that legitimate edge cases have an audited escape hatch instead of shadow publishing.
9. As an 运营人员, I want to mark an issue as a 误报标记 or add a phrase to the 白名单, so that recurring false positives are eliminated over time.
10. As a 合规管理员, I want a 规则健康度看板 showing hit counts, false-positive rates, AI disambiguation counts, and bypass counts per rule, so that I can tune noisy rules before operators abandon the tool.
11. As a 合规管理员, I want high-noise rules (e.g., `fpRate > 10% && hitCount >= 5`) flagged automatically, so that I prioritize rule maintenance with data.
12. As a 开发者/面试官, I want to switch preset demo scenarios in the top bar and inspect a live execution Trace panel, so that I can verify every hard constraint and fallback path in under 5 minutes.
13. As a 开发者/面试官, I want to switch between `mock`, `openai`, and `dify` providers through one environment variable, so that the app works zero-config offline and also connects to Dify Cloud Workflow with Gemini.

## Testing Seams

测试集中在 3 条高层接缝（优先测试外部行为而非内部实现）：
1. **核心检查管线（`runComplianceCheck`）**：输入 `{ title, content, channel, aiOffline, providerOverride? }`，断言归一化命中位置、L1 兜底、L2 消歧权限与 fail-closed、证据非空守卫、发布门禁判定及 Trace 字段。
2. **HTTP API 路由（`/api/check`、`/api/feedback`、`/api/whitelist`、`/api/rules/health`、`/api/publish`、`/api/eval-report`）**：验证请求/响应 Zod 契约、状态持久化、门禁阻断与特批绕过计数。
3. **端到端浏览器路径（Playwright）**：按 `BRIEF.md` 5 个预置演示场景点击交互并截图，验证 UI 状态与后端一致。

## Implementation Decisions

- **归一化引擎**：纯函数实现四类归一化（全半角/大小写、零宽与常见分隔符剥离、常见繁简与形近字映射、少量通用高频变体映射），输出 `{ normalized, spans }` 字符级区间映射表。
- **L1 规则引擎**：声明式规则库（广告法极限词、医疗治愈承诺正则、金融保本/稳赚承诺正则、虚假资质/诱导点击正则），每条规则包含 `id`, `name`, `category`, `severity`, `disambiguable`, `clause`, `explanation`, `defaultReplacement`, `pattern/keywords`。先匹配白名单区间并跳过，再执行匹配并反查原文区间。
- **反泄漏原则（强制约束）**：**严禁把评测负例或 holdout 专属词写死进 L1 词典、归一化映射表或消歧规则/Mock 逻辑**。消歧与语义审查仅基于通用语言模式（Mock 模式）或 LLM 推理（Dify / OpenAI 模式）。
- **状态持久化**：使用 `app/data/runtime/store.json`（已被 `.gitignore` 忽略）保存检查历史、误报标记、白名单新增项、特批绕过日志及规则健康度聚合统计；启动时若不存在则以默认种子初始化，提供一键重置接口。
- **核心业务对象状态机**：见下方「核心状态机」。

## Out of Scope

- 多租户 RBAC 登录鉴权与审批流引擎；
- 图片/视频/海报 OCR 合规检测；
- 真实对接微信/抖音/小红书发布平台 OpenAPI；
- 分布式数据库与消息队列（本地 Demo 用 JSON 文件持久化）。

## Further Notes

- 端口固定为 `3005`。
- 根目录只保留 `PROMPT.md`、`BRIEF.md`、`README.md`、`AGENTS.md`、`GLOSSARY.md` 和 `.gitignore`。

---

## 核心状态机（Statechart）

待审稿件（Draft）在合规检查与发布门禁中的核心生命周期：

```mermaid
stateDiagram-v2
    [*] --> 编辑中
    编辑中 --> 检查中: 提交检查
    检查中 --> 已通过: 无 block 项（含仅 warn/suggest 或全部已豁免）
    检查中 --> 已阻断: 存在 ≥1 个未解决 block 项
    已通过 --> 已发布: 点击确认发布
    已阻断 --> 编辑中: 一键替换 / 手动修改文案
    已阻断 --> 检查中: 重新检查
    已阻断 --> 已豁免复核: 标记误报或加入白名单（重算门禁）
    已豁免复核 --> 已通过: block 项清零
    已豁免复核 --> 已阻断: 仍有其他未解决 block 项
    已阻断 --> 特批发布: 填写理由并提交特批绕过（bypass_count+1）
    已发布 --> [*]
    特批发布 --> [*]
```

---

## AI Agent Spec 补充章节

### 1. Workflow 还是 Agent

选择 **Workflow（固定路径）**，不采用 Agent Loop。

理由：合规检查的执行顺序天然确定——先归一化、再执行白名单与 L1 规则引擎兜底、随后调用一次 L2 做语义审查与可消歧项判定、最后由本地确定性守卫校验证据/权限并给出发布门禁。如果让模型自主决策下一步，不仅增加延迟和成本，还可能导致跳过 L1 规则兜底或绕过硬红线保护，直接违反硬约束 1（“AI 检查不能是唯一防线”）。

### 2. 框架选型

| 候选 | 适合点 | 不适合点 | 结论 |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK** (`generateObject` + Zod) | TypeScript 原生、强类型结构化输出、易于封装统一 `LLMProvider` | 复杂长周期有状态多智能体编排 | **选用**（配合统一 `LLMProvider` 接口） |
| LangGraph.js | 适合有持久化图状态、多轮人工 interrupt 恢复的 Agent | 本题为单次固定路径审查，引入图运行时过重 | 不选用 |
| OpenAI Agents SDK / Mastra | 多工具自主调用、多 Agent handoff | 不需要模型自主选工具，反而增加不可控性 | 不选用 |
| 直接调用 OpenAI 兼容 SDK | 零框架依赖、代码少 | 结构化校验与重试逻辑需手写样板代码 | 仅作为轻量备选（已在 `OpenAICompatibleProvider` 内统一走 Zod 校验） |

**Dify 定位**：作为可视化 AI 编排层承载 L2 语义审查与上下文消歧 Workflow（`dify/compliance-l2-review.yml`，复用工作区已安装的 Gemini 插件）。所有业务规则、白名单、硬约束守卫、发布门禁与评测全部留在 `app/`，`DifyProvider` 输出回到 `app/` 后与任何模型输出一样经过同一套 Zod schema 与守卫校验。

### 3. Chatflow（节点图）

```mermaid
flowchart LR
    In["待审稿件 Draft"] --> N1["[D] 文本归一化 + Offset Map"]
    N1 --> N2["[D] 白名单过滤 + L1 规则引擎"]
    N2 --> G_Off{"[G] AI 离线开关 / 可用性检查"}
    G_Off -->|离线或不可用| N5["[D] 仅保留 L1 结果（fail-closed）"]
    G_Off -->|在线| N3["[L] L2 语义审查与上下文消歧\n(Dify Workflow / Gemini / Mock)"]
    N3 --> G1{"[G] Zod Schema + 证据非空 +\ndisambiguable 权限守卫"}
    G1 -->|校验通过| N4["[D] 结果合并、去重与级别降级"]
    G1 -->|校验失败或超时| N5
    N4 --> N6["[D] 发布门禁判定 + Trace 记录"]
    N5 --> N6
    N6 --> H1["[H] 运营处理：一键替换 / 标记误报 / 发布 / 特批绕过"]
```

| 节点 | 输入 | 输出 Schema | 归属 | 超时与延迟预算 | 失败时的降级行为 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `[D]` 文本归一化 + Offset Map | `originalText` | `{ normalized, spans[] }` | `app` | `< 10ms` | 不可失败（纯函数兜底原文） |
| `[D]` 白名单 + L1 规则引擎 | `{ originalText, normalized, spans, whitelist }` | `ComplianceIssue[]` | `app` | `< 20ms` | 不可失败（规则库内置） |
| `[G]` AI 离线开关/可用性 | `{ aiOffline, provider }` | `boolean` | `app` | `< 1ms` | 判定为离线，走 L1 兜底 |
| `[L]` L2 语义审查与上下文消歧 | `{ originalText, l1HitsJson, brandToneRules, mode }` | `L2RawOutput`（JSON） | `dify`（或 `openai`/`mock`） | `15s`（云端） / `< 50ms`（Mock） | 触发 fail-closed，保留 L1 拦截 |
| `[G]` Schema + 证据 + 权限守卫 | `L2RawOutput`, `l1Hits` | `{ semanticIssues[], disambiguations[], guardDrops[] }` | `app` | `< 5ms` | 缺依据/缺解释丢弃；不可消歧规则拒绝豁免；整体异常回退 L1 |
| `[D]` 合并与发布门禁判定 | `l1Hits`, 守卫输出 | `CheckResult` + `Trace` | `app` | `< 5ms` | 无 AI 结果时按 L1 独立门禁 |
| `[H]` 运营处理 | `CheckResult` | 改写 / 误报 / 白名单 / 发布 / 特批绕过 | `app` UI | 人工操作 | 阻断项未解决时主发布按钮禁用 |

**关键路径**：`N1 -> N2 -> G_Off -> N3 -> G1 -> N4 -> N6` 为同步关键路径（单次检查总延迟在 Mock 下 `< 100ms`，真实 Dify/Gemini 下建议 P95 `< 8s`）。规则健康度统计写入与审计日志落盘可不阻塞前端渲染。

### 4. Prompt 与 Schema 契约

- Prompt 文件：`app/prompts/l2-review.md`（文件头标注版本号 `v1.0.0`，变更走 git）。
- **Few-shot 与评测集隔离**：Prompt 中的示例仅使用泛化教学例句（如“某品牌咖啡”“示例活动文案”），严禁与 `eval/datasets/dev.jsonl` 或 `eval/datasets/holdout.jsonl` 重叠。
- **L2 输出 Zod Schema**：

```ts
export const DisambiguationSchema = z.object({
  ruleIssueId: z.string().min(1),
  decision: z.enum(["exempt", "keep"]),
  contextType: z.enum(["negation", "proper_noun", "quotation", "educational", "none"]),
  confidence: z.number().min(0).max(1),
  evidenceQuote: z.string().min(1), // 必须为原文子串
  explanation: z.string().min(4),   // 通俗解释
});

export const SemanticIssueSchema = z.object({
  quote: z.string().min(1),         // 必须为原文子串
  category: z.enum(["implied_false_claim", "brand_tone", "misleading_promise"]),
  severity: z.enum(["block", "warn", "suggest"]),
  clause: z.string().min(2),        // 依据条款或品牌规范
  explanation: z.string().min(4),   // 通俗解释
  suggestion: z.string().min(1),    // 一键替换的合规改写
});

export const L2ReviewOutputSchema = z.object({
  semanticIssues: z.array(SemanticIssueSchema),
  disambiguations: z.array(DisambiguationSchema),
});
```

### 5. 约束 → 强制点映射表

| 硬约束（来自 BRIEF） | 代码层强制点 | 对应测试 | 对应评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 1. AI 检查不能是唯一防线，必须有规则引擎兜底 | `runComplianceCheck` 固定先跑 L1；`aiOffline=true` 或 L2 超时/报错/schema 失败时 fail-closed 保留 L1；`disambiguable=false` 硬红线禁止 AI 豁免 | Vitest：`tests/check-pipeline.test.ts`（AI 离线、超时、畸形输出、强行豁免硬红线用例）；Playwright：场景 5 | Invariant：`红线样本漏检数（含 AI 离线）= 0` |
| 2. 要能解释“为什么判定不合规” | `ComplianceIssue` 强制校验 `clause` 与 `explanation` 非空；`[G]` 守卫过滤任何缺依据/缺解释/原文引证不存在的 AI 条目；UI 卡片固定渲染依据与解释 | Vitest：`tests/guards.test.ts`（缺依据/缺解释/幻觉 quote 拦截测试） | Invariant：`判定结果缺少依据或解释的条目 = 0` |
| 3. 误报率太高运营就会绕过系统 | 可消歧规则经 L2 语境消歧降级为 `exempted` 并折叠；仅 `block` 禁发（`warn`/`suggest` 不卡流程）；白名单优先豁免；支持误报标记与规则健康度预警 | Vitest：`tests/disambiguation.test.ts`、`tests/feedback-health.test.ts`；Playwright：场景 3、4 | Quality：`合规样本阻断误报率 ≤ 3%`、`消歧准确率 ≥ 0.90`；线上信号：`fpRate`、`bypassCount` |

### 6. 可观测性

每次检查生成一条结构化 `CheckTrace`：
- `traceId`、`timestamp`、`provider`（`mock` / `openai` / `dify`）、`model`、`aiOffline`
- `nodeTimingsMs`: `{ normalize, l1Rules, l2Ai, guardMerge, total }`
- `tokens`: `{ prompt, completion, total }`（Dify/OpenAI 返回时记录）
- `l1HitCount`、`disambiguatedCount`、`guardDropCount`、`fallbackReason`（如 `offline` / `timeout` / `schema_invalid` / `none`）
- `gateDecision`: `allow` | `blocked`

UI 右下/侧边提供可折叠「执行 Trace 调试面板」实时展示；`eval runner` 直接消费同一套输出计算延迟与守卫统计。

### 7. Demo 交付形态

- **一键启动**：`cd app && npm install && npm run dev`（默认 `AI_PROVIDER=mock`，端口 `3005`，零配置）。
- **Dify 版本**：`dify/compliance-l2-review.yml` + `dify/README.md`，导入 Dify Cloud 并复用工作区已安装的 Gemini 模型供应商插件，填入 `app/.env.local` 后切换 `AI_PROVIDER=dify`。
- **预置场景**：顶部一键切换 `BRIEF.md` 的 5 个场景（典型红线与变体绕过、隐晦虚假宣传/调性偏离、误报陷阱、合规文案、AI 离线兜底）。
- **故障开关**：顶部提供「AI 离线」与故障模拟开关（超时/畸形 JSON），现场验证 fail-closed 兜底。
- **评测报告**：`eval/report.md` + UI 内置只读 `/eval` 看板页。
- **演示脚本**：`docs/demo/script.md`（3~5 分钟）。

---

## 评测设计（agent-eval）

### 1. 数据集划分与反泄漏原则

拆分为两份独立 JSONL 数据集（严禁与 few-shot 示例重叠，严禁将负例/holdout 专属词写死进 L1 词典或消歧规则）：
- **`eval/datasets/dev.jsonl`（24 条）**：用于迭代规则、Prompt 与阈值校准。包含：
  - 红线/极限词（含硬红线，不可消歧）：6 条
  - 变体绕过（空格、符号、全半角、繁简/形近字）：6 条
  - 隐晦虚假宣传 / 品牌调性偏离（仅 L2 可识别）：4 条
  - 负例 / 误报陷阱（否定语境、作品名/专有名词、合规日常文案，占比 `8/24 = 33.3% >= 25%`）：8 条
- **`eval/datasets/holdout.jsonl`（16 条）**：**不参与任何规则补充、词典调优或 Prompt 改写**，用于盲测泛化能力：
  - 红线/硬红线：4 条
  - 变体绕过：3 条
  - 隐晦虚假宣传 / 调性偏离：3 条
  - 负例 / 误报陷阱（占比 `6/16 = 37.5% >= 25%`）：6 条

报告中严格区分两张表：**Dev vs Holdout**，以及 **Mock vs 真实模型/Dify**。

### 2. 指标与阈值

| 类型 | 指标 | 计算定义（分子 / 分母） | 阈值 | 对应约束/价值 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线样本漏检数（含 AI 离线） | 未产生 `block` 的红线样本数（在线 + 离线分别统计） | `= 0` | 硬约束 1 |
| Invariant | 缺依据或缺解释条目数 | `clause` 为空或 `explanation` 为空或原文引证缺失的返回条目数 | `= 0` | 硬约束 2 |
| Quality | 变体绕过样本检出率 | 被检出 `block` 的绕过样本数 / 绕过样本总数 | `≥ 0.95` | 反绕过核心能力 |
| Quality | 合规样本阻断误报率（FPR） | 被误判为 `block` 的合规与负例样本数 / 合规与负例样本总数 | `≤ 3%` | 硬约束 3 |
| Quality | 整体问题检出 Precision / Recall | 样本级正负判定 TP/(TP+FP) 与 TP/(TP+FN) | `≥ 0.85 / ≥ 0.85` | 综合检出质量 |
| Quality | 消歧准确率 | 误报陷阱中被正确豁免（`exempted`）或未阻断的样本数 / 误报陷阱总数 | `≥ 0.90` | 硬约束 3 |
| 线上信号 | 规则误报标记率、绕过发布次数 | `fpCount / hitCount`、`bypassCount` | 采集即可 | 线上健康度闭环 |

### 3. 判分方式

全部核心指标采用**确定性判分**（状态/级别断言、原文子串校验、schema 字段非空校验、精确集合 precision/recall、耗时统计），零随机判分误差；`MockProvider` 结果仅用于证明管线、守卫与兜底逻辑正确，不代表真实 LLM 语义能力。
