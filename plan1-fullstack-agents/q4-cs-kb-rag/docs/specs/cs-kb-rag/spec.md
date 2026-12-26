# Spec：客服团队内部知识库问答工具（cs-kb-rag）

- **Status**: `ready-for-agent`
- **Feature slug**: `cs-kb-rag`
- **端口**: `3004`
- **关联文档**: [BRIEF.md](../../../BRIEF.md) · [GLOSSARY.md](../../../GLOSSARY.md) · [decisions.md](../../decisions.md) · [ADR-0001](../../adr/0001-local-hybrid-retrieval-and-json-store.md) · [ADR-0002](../../adr/0002-three-layer-refusal-strict-downgrade.md) · [ADR-0003](../../adr/0003-dify-app-boundary-and-doc-sync.md)

---

## 1. Problem Statement

客服团队每天需要高频回复售前与售后客户的规则咨询、错误码排障与操作指引。现有文档分散、版本新旧混杂，客服手工检索耗时长；若直接套用通用大模型问答，则存在两大不可接受的风险：

1. **无出处 / 假出处**：回答看似专业，但无法溯源到内部文档原文片段，甚至伪造条款编号。
2. **检索不到时强行编造**：对知识库未覆盖或仅命中关键词但无答案的问题给出错误承诺，直接引发客诉与资损。

## 2. Solution

构建一个面向客服团队的内部知识库问答工作台，以**混合检索 + 三层拒答 + 严格引用校验**为核心，提供可随时唤起（`Cmd/Ctrl+K`）、一键复制对外话术、在线新增 Markdown 文档即时入库以及知识缺口闭环上报的完整体验。

- 默认 `AI_PROVIDER=mock` 零外部依赖开箱即跑，内置纯 TypeScript 的 BM25 + 轻量语义检索（字符 n-gram TF-IDF + 领域同义词）+ RRF 融合。
- 支持无缝切换到 `AI_PROVIDER=openai`（任意 OpenAI 兼容接口）和 `AI_PROVIDER=dify`（Dify Cloud 知识库 + Chatflow），所有外部输出统一经过 `app/` 层的 `Zod` schema 与第③层引用守卫校验。

## 3. User Stories

1. As a 客服专员, I want to 在工作台任意页面按下 `Cmd/Ctrl+K` 唤起快捷问答面板, so that 我不用切离当前工单就能快速查规则。
2. As a 客服专员, I want to 精确查询特定错误码（如 `PAY-302`）, so that 我能直接拿到对应排障步骤和原文引用，而不是泛泛而谈。
3. As a 客服专员, I want to 查询口语化或同义表达的规则问题（如“买回来不想要几天能退”）, so that 系统即使字面不完全一致也能召回《七天无理由退货规则》。
4. As a 客服专员, I want to 提出需要综合两篇文档才能回答的问题, so that 系统合并多篇生效版本的证据并分别标注出处角标。
5. As a 客服专员, I want to 在回答正文内点击引用角标 `[1]` / `[2]`, so that 我能在侧栏高亮查看对应的知识片段原文、所属文档标题与版本号。
6. As a 客服专员, I want to 一键复制去除引用角标与内部诊断信息的「对外话术」, so that 我能直接粘贴发给客户而不泄露内部编号。
7. As a 客服专员, I want to 在知识库完全没有相关内容时收到明确拒答（第①层，不调用 LLM）, so that 响应更快且绝不编造。
8. As a 客服专员, I want to 在提问命中关键词但文档没有答案时（如“支持比特币支付吗”）收到明确拒答（第②层）, so that 我不会误向客户作出虚假承诺。
9. As a 客服专员, I want to 当 AI 输出包含未召回的引用 ID 或无引用正文时被系统自动降级为拒答（第③层）, so that 任何幻觉都不会穿透到我面前。
10. As a 客服专员, I want to 在系统拒答时一键点击「上报知识缺口」, so that 缺失的问题自动进入知识缺口工单列表等待知识库管理员补文档。
11. As a 客服专员, I want to 对每次回答点赞或点踩（可选填写原因）, so that 团队能收集线上信号并回流评测集。
12. As a 知识库管理员, I want to 在线新增 Markdown 文档并填写 `docId`、`version`、`effectiveFrom` 与可选 `expiresAt`, so that 新口径能即时入库生效。
13. As a 知识库管理员, I want to 看到已过期或被新版本替代的「历史版本」列表（只读且标注“不参与检索”）, so that 我能审计历史口径变更而不干扰当前检索。
14. As a 知识库管理员, I want to 查看并处理知识缺口工单状态（`open` → `triaged` → `resolved` / `dismissed`）, so that 补齐文档后能闭环追踪。
15. As a 知识库管理员, I want to 在 `AI_PROVIDER=dify` 模式下新增文档时看到明确的同步状态（`synced` / `pending_manual` / `failed`）, so that 我知道本地库与 Dify 云端是否一致。
16. As a 面试官 / 评审者, I want to 在顶部一键切换 5 个预置演示场景和故障开关（超时/宕机/乱答伪造引用）, so that 我能在 3 分钟内验证全部硬约束。
17. As a 面试官 / 评审者, I want to 在调试面板查看每次问答的完整 Trace（各节点耗时、召回片段分数、拒答层级、守卫拦截原因、Provider/模型名、token 数）, so that 我能核验系统内部可观测性。
18. As a 面试官 / 评审者, I want to 通过只读 `/eval` 页面直接查看最近一次离线评测报告和基线对比, so that 我不用切回终端也能判断指标是否达标。

## 4. Core State Machines（核心业务对象状态机）

### 4.1 问答请求生命周期（含三层拒答）

```mermaid
stateDiagram-v2
    [*] --> Received: 客服提交提问
    Received --> Retrieving: 过滤生效版本并执行混合检索
    Retrieving --> RefusedLayer1: 最高分 < 阈值 (不调用LLM)
    Retrieving --> Generating: 最高分 >= 阈值
    Generating --> RefusedLayer2: LLM 判定证据不足
    Generating --> GuardChecking: LLM 返回答案 + 引用列表
    Generating --> RefusedFallback: 超时 / 宕机 / Schema 非法
    GuardChecking --> RefusedLayer3: 含未召回引用 或 0 条引用
    GuardChecking --> Answered: 所有引用均命中本次召回集合
    Answered --> FeedbackRecorded: 点赞 / 点踩 / 复制话术
    RefusedLayer1 --> GapReported: 一键上报知识缺口
    RefusedLayer2 --> GapReported: 一键上报知识缺口
    RefusedLayer3 --> GapReported: 一键上报知识缺口
    RefusedFallback --> GapReported: 一键上报知识缺口
    FeedbackRecorded --> [*]
    GapReported --> [*]
```

### 4.2 知识缺口工单（GapTicket）状态机

```mermaid
stateDiagram-v2
    [*] --> open: 客服从拒答卡片一键上报
    open --> triaged: 管理员认领并归类
    open --> dismissed: 判定无需补充 / 重复提问
    triaged --> resolved: 补充并发布对应生效文档
    triaged --> dismissed: 判定为非业务范围问题
    resolved --> [*]
    dismissed --> [*]
```

### 4.3 文档版本（Document Version）生命周期

```mermaid
stateDiagram-v2
    [*] --> scheduled: effectiveFrom > 今天
    [*] --> active: 已生效且为同 docId 最新
    scheduled --> active: 到达 effectiveFrom 且为最新
    active --> superseded: 同 docId 发布更高生效版本
    active --> expired: 超过 expiresAt
    superseded --> [*]: 只读保留，不参与检索
    expired --> [*]: 只读保留，不参与检索
```

## 5. Implementation Decisions

- **单一最高测试缝（Testing Seam）**：核心问答管线对外暴露统一的 `askQuestion(input, deps)` 领域函数（以及对应的 `POST /api/ask` HTTP 路由）。UI、Playwright E2E、`npm run eval` 和单元测试全部复用这条主路径，不另写评测专用逻辑。
- **统一 Provider 抽象**：定义 `LLMProvider` 接口（实现 `MockProvider`、`OpenAICompatibleProvider`、`DifyProvider`），由 `AI_PROVIDER=mock|openai|dify` 切换。所有 Provider 的输出在返回给调用方前，**必须**再次通过 `app/` 层的 `Zod` schema 校验与 `citationGuard` 第③层守卫。
- **检索排序与第①层绝对相关度分离**：RRF（`score = sum(1 / (k + rank))`, 默认 `k = 60`）**仅用于融合排序**，绝不用于第①层阈值判断（因为 RRF 只反映排名名次，无相关文档排在首位仍会获得高 RRF 分数）。第①层改用按查询归一化后的 **BM25 分数（0~1）**与语义检索余弦相似度（0~1）各自判定：
  - `normalizedBm25 = rawBm25 / sum(idf(t) * (k1 + 1))`（即该查询的理论最大分，将不同长度查询拉到统一 `0~1` 尺度）。
  - `passLayer1 = maxNormalizedBm25 >= BM25_THRESHOLD || maxSemanticScore >= SEMANTIC_THRESHOLD`；若两者均低于各自阈值，直接拒答且不调用 LLM。
  - 阈值通过评测集标定，`eval/report.md` 中输出**阈值敏感度分析表**（展示不同阈值下的拒答召回率与误拒率权衡）。
- **结构化知识精确查找（Structured Exact Lookup）**：针对错误码（如 `PAY-302`、`ORD-404`）和会员权益等级等强结构化条目，维护结构化查找表（`structured-entries.json`），每条绑定源文档 `docId`、`version`、`chunkId` 与原文 `quote`。提问命中精确编号或权益主键时**优先直接精确返回**（仍附带真实原文引用并经过第③层引用守卫），未命中时回落到常规 RAG 混合检索链路。
- **MockProvider 第②层“证据不足”通用判定规则**：严禁按题目文本、关键词表特判或用例 ID 硬编码结果。采用通用要素覆盖度规则：
  1. 对提问做分词与停用词/疑问词过滤，得到核心查询词集合 `queryTerms`（含错误码、英文专有名词、中文关键实词）。
  2. 对 `queryTerms` 结合召回片段原文（支持轻量同义词表等价匹配）计算核心要素覆盖率 `coverage = matchedTerms.length / queryTerms.length` 与缺失区分性实体词。
  3. 当 `queryTerms.length > 0` 且（`coverage < 0.6` 或存在未在召回片段中出现的高权重未知实体词），通用判定 `answerable = false`（`layer2_insufficient`）。
- **第③层引用合法性守卫（`chunkId` + `quote` 子串双校验）**：
  1. 若 `answerable === true`，`citations` 必须非空（至少 1 条）。
  2. 每条引用的 `chunkId` 必须存在于本次 `retrievedChunks` 集合中。
  3. 对每条引用的 `quote` 与对应召回片段原文 `content` 做空白折叠归一化（`normalizeText`）后，**`quote` 必须是 `content` 的真实连续子串**。
  4. 以上任一条件不满足，一律**整条降级为 `layer3_citation_guard` 拒答**。
- **Dify `retriever_resources` 映射与版本双保险**：
  - 将 Dify 返回的 `metadata.retriever_resources` 映射为 `RetrievedChunk`：`segment_id`（缺省 `${document_id}#c${position}`）→ `chunkId`；`document_id` → `docId`；`document_name` → `title`；`content` → `snippet` / `content`；`score` → `semanticScore`（供绝对相关度检查与 Trace 展示）。
  - **版本防泄漏双保险**：① 同步到 Dify 知识库时仅上传/启用生效版本，对旧版本调用归档/删除或禁用；② `app/` 层在收到 `retriever_resources` 后，再按本地版本表执行 `filterActiveRetrievedChunks(chunks, today)` 二次过滤，剔除过期或被替代版本后再进入第③层守卫。
- **已确认 UI 布局**：采用原型 **变体 A（双栏对照）+ 全局 `Cmd/Ctrl+K` 快捷弹窗**。
- **版本过滤与切分**：文档入库时按 Markdown 二级/三级标题与段落切分（带重叠窗口，保留标题路径作为片段上下文），生成确定性 `chunkId`（如 `<docId>@<version>#c<idx>`）。检索前强制执行 `selectActiveVersions(docs, today)`，确保只有生效版本进入索引。
- **本地存储**：种子语料存放在 `app/data/seed/`（至少涵盖 8 篇结构完整、真实可读的客服文档，含至少 1 组同 `docId` 的新旧版本示例、错误码排障文档、退换货/发票/物流/会员/支付规则文档）。运行时新增文档、缺口工单、反馈事件、Trace 原子写入 `app/data/runtime/*.json`。
- **故障开关（Fault Injection）**：`POST /api/ask` 支持可选的 `faultMode` 参数（`none` | `timeout` | `provider_error` | `hallucinated_citation` | `missing_citation` | `tampered_quote`），用于前端演示和测试验证第③层降级与兜底路径。
- **对外话术剥离**：提供纯函数 `stripCitationsForCustomer(answer)`，移除 `[1]` / `[2]` 等角标、多余空白及内部诊断前缀，确保客服一键复制的是干净的对外文本。

## 6. Testing Decisions

- **好测试的标准**：只测外部可观察行为（给定文档集与提问，验证输出状态、拒答层级、引用集合、Trace 记录与工单状态转换），不测私有辅助函数实现细节。
- **测试分层**：
  1. **单元测试（Vitest）**：重点覆盖 `selectActiveVersions` 版本过滤、BM25/语义/RRF 混合检索（错误码精确命中 + 同义词召回）、`citationGuard` 第③层严格降级、GapTicket 状态机转换、`stripCitationsForCustomer` 话术清理、故障注入兜底。
  2. **集成测试（Vitest）**：通过 `askQuestion` 端到端跑通 5 个预置场景（含 MockProvider 与 Dify response parser mock）。
  3. **离线评测（`app/scripts/eval.ts`）**：跑全量 `eval/datasets/cs-kb-eval.jsonl`，输出报告与基线门禁。
  4. **E2E（Playwright）**：走完 `BRIEF.md` 的 5 个预置场景、`Cmd/Ctrl+K`、话术复制、在线新增文档、上报缺口，截图存入 `docs/demo/screenshots/`。

## 7. Out of Scope

- 多租户权限、SSO 登录与角色 RBAC。
- PDF / Word / 图片多模态文档解析（一期仅支持 Markdown 文本）。
- 线上真实 Redis / PostgreSQL / pgvector 部署（留待生产化差距说明）。
- 对 Dify Cloud 的反向 Webhook 推送（一期采用 `app/` 主动调用 + 可选 Dataset API 同步）。

## 8. AI 专属设计（ai-agent-spec）

### 8.1 Workflow 还是 Agent

本项目明确选择 **Workflow（固定路径编排）**，不使用自由 Agent Loop。

- **理由**：客服知识库问答的路径完全确定——「版本过滤 → 混合检索 → 第①层阈值判断 → 证据判定/生成 → 第③层引用合法性守卫 → 话术生成/拒答」。每个节点输入输出可预测、延迟可控、单测友好。
- **为何不用 Agent Loop**：若允许模型自主决定何时检索、何时调用工具或自由跳过引用校验，将大幅增加延迟与不可预测性，且难以在代码层把两条硬约束（无非法引用、无无引用回答）锁死在 `0` 违规。

### 8.2 框架选型

| 候选 | 适合点 | 不适合点 | 结论 |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK + Zod** | 结构化输出（`generateObject`）、TS 类型安全、原生支持 OpenAI 兼容端点，适合固定 Workflow | 不内置可视化编排画布 | **采用**（`app/` 主干编排与 Schema 校验） |
| **Dify Cloud Chatflow** | 可视化知识库切分、混合检索、Rerank 与 LLM 节点调试，方便业务演示与日志追踪 | 不适合承载硬约束守卫、版本业务规则与工单状态机 | **采用**（`AI_PROVIDER=dify` 可选编排层） |
| LangGraph.js | 复杂有状态循环图、人机中断恢复（interrupt） | 对线性 RAG Workflow 过重，概念与依赖成本高 | 不采用 |
| Mastra / OpenAI Agents SDK | 多工具自主 Agent、Handoff | 本题无需自主工具路由，会削弱确定性守卫 | 不采用 |

所有模型调用封装在 `LLMProvider` 接口后（`MockProvider` / `OpenAICompatibleProvider` / `DifyProvider`）。Dify 只作为可视化 AI 编排层；回到 `app/` 的任何结果一律重新过 `Zod` schema 与 `[G]` 守卫。

### 8.3 Chatflow（节点图）

```mermaid
flowchart TD
    Q["[D] 接收提问 + 故障开关"] --> V["[D] 生效版本过滤 selectActiveVersions"]
    V --> R["[D] 混合检索 (BM25 + 语义)<br/>RRF 仅用于融合排序<br/>(dify模式下映射 retriever_resources 并二次版本过滤)"]
    R --> G1{"[G] 第①层守卫<br/>maxBM25 >= 阈值 OR maxSem >= 阈值?"}
    G1 -->|否| Ref1["[D] 直接拒答 (layer1_low_score)<br/>不调用 LLM"]
    G1 -->|是| L1["[L] 证据充分性判定 + 带引用回答生成"]
    L1 --> G2{"[G] Schema 校验 + 充分性检查<br/>answerable == true?"}
    G2 -->|超时/异常/Schema非法| RefFB["[D] 兜底拒答 (fallback_error)"]
    G2 -->|false (证据不足)| Ref2["[D] 第②层拒答 (layer2_insufficient)"]
    G2 -->|true| G3{"[G] 第③层引用合法性守卫<br/>citations非空 且 chunkId已召回 且 quote为原文子串?"}
    G3 -->|否| Ref3["[D] 严格降级拒答 (layer3_citation_guard)"]
    G3 -->|是| D2["[D] 生成去角标对外话术 + 记录 Trace"]
    D2 --> Out["返回 Answered"]
    Ref1 --> Gap["[H] 客服一键上报知识缺口 (可选)"]
    Ref2 --> Gap
    Ref3 --> Gap
    RefFB --> Gap
```

| 节点 | 类型 | 输入 | 输出 Schema | 归属 | 超时/延迟预算 | 失败降级行为 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 生效版本过滤 | `[D]` | `docs[]`, `today` | `ActiveDocument[]` | `app` | < 10ms | 仅返回已验证种子库 |
| 混合检索 | `[D]` | `query`, `activeDocs` | `RetrievedChunk[]` + `topScore` | `app`（Mock/OpenAI） / `Dify` | Mock < 50ms / Dify < 2s | 视作 0 召回走第①层拒答 |
| 第①层守卫 | `[G]` | `topScore`, `threshold` | `pass \| refuse(layer1)` | `app`（Dify 也配阈值） | < 1ms | 直接拒答，不调用 LLM |
| 回答生成 | `[L]` | `query`, `retrievedChunks` | `RawLLMAnswerSchema` | `app`（Mock/OpenAI） / `Dify` | 8s 超时 | 走 `fallback_error` 拒答 |
| Schema & 充分性校验 | `[G]` | `rawOutput` | `ParsedLLMAnswer` | `app` | < 2ms | 走 `fallback_error` 或 `layer2_insufficient` |
| 第③层引用守卫 | `[G]` | `parsedAnswer`, `retrievedChunkIds` | `Answered \| refuse(layer3)` | `app` | < 2ms | 整条降级为拒答 |
| 去角标话术生成 | `[D]` | `answerText` | `customerScript` | `app` | < 1ms | 兜底正则去除 `[n]` |
| 一键上报知识缺口 | `[H]` | `query`, `refusalLayer`, `traceId` | `GapTicket (open)` | `app` | < 100ms | UI 提示重试 |

- **关键路径**：版本过滤 → 混合检索 → 第①层守卫 → 回答生成 → Schema/引用守卫 → 返回结果（必须同步完成）。
- **异步/非阻塞路径**：Trace 写入、点赞/点踩反馈上报、Dify Dataset API 后台同步。

### 8.4 Prompt 与 Schema 契约

- Prompt 存放位置：`app/prompts/answer-with-citations.md`（文件头含 `version: 1.0.0`），改动走 git。
- Few-shot 样例（如有）与 `eval/datasets/cs-kb-eval.jsonl` 严格分离，避免拿考题当例题。

核心输出 Zod Schema：

```ts
import { z } from "zod";

export const CitationSchema = z.object({
  chunkId: z.string().min(1),
  quote: z.string().min(1),
});

export const RawLLMAnswerSchema = z.object({
  answerable: z.boolean(),
  refusalReason: z.string().optional(),
  answer: z.string(),
  citations: z.array(CitationSchema),
});

export const AskResponseSchema = z.object({
  traceId: z.string(),
  status: z.enum(["answered", "refused"]),
  refusalLayer: z
    .enum([
      "none",
      "layer1_low_score",
      "layer2_insufficient",
      "layer3_citation_guard",
      "fallback_error",
    ])
    .default("none"),
  answer: z.string(),
  customerScript: z.string().nullable(),
  citations: z.array(
    z.object({
      index: z.number().int().positive(),
      chunkId: z.string(),
      docId: z.string(),
      title: z.string(),
      version: z.string(),
      heading: z.string(),
      quote: z.string(),
      snippet: z.string(),
      score: z.number(),
    })
  ),
  retrievedChunks: z.array(
    z.object({
      chunkId: z.string(),
      docId: z.string(),
      title: z.string(),
      version: z.string(),
      heading: z.string(),
      snippet: z.string(),
      bm25Score: z.number(),
      semanticScore: z.number(),
      rrfScore: z.number(),
      normalizedScore: z.number(),
    })
  ),
  trace: z.object({
    provider: z.enum(["mock", "openai", "dify"]),
    model: z.string(),
    latencyMs: z.number(),
    retrievalMs: z.number(),
    llmMs: z.number(),
    llmCalled: z.boolean(),
    promptTokens: z.number(),
    completionTokens: z.number(),
    guardTriggered: z.boolean(),
    guardReason: z.string().optional(),
    faultMode: z.string().optional(),
  }),
});
```

### 8.5 约束 → 强制点映射表

| 硬约束（来自 BRIEF.md） | 代码层强制点 | 对应测试 | 对应评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 回答必须带出处（可溯源到原文片段） | `citationGuard`：校验 `citations.length > 0`、每个 `chunkId ∈ retrievedChunkIds`，且每条 `quote`（空白归一化后）是对应片段原文的真实子串；任一不满足整条降级为 `layer3_citation_guard` 拒答 | `tests/citation-guard.test.ts`（含伪造 ID、0 引用、篡改引文子串、混合合法+非法 ID 测试） | Invariant：引用未召回片段次数 = `0`；有回答但无引用次数 = `0`；引文非原文子串次数 = `0` |
| 检索不到时明确说“不知道”，不能编造 | 第①层基于 `maxBm25Score` / `maxSemanticScore` 绝对相关度阈值直接拒答（`llmCalled: false`，不以 RRF 判阈值）；第②层基于通用要素覆盖度规则判定 `answerable === false` 拒答；超时/异常走 `fallback_error` | `tests/ask-pipeline.test.ts`（覆盖第①/②层通用规则、无硬编码用例及故障开关） | Quality：不可答拒答召回率 ≥ `0.95`；可答误拒率 ≤ `10%`；忠实度 ≥ `0.90` |
| 过期版本不参与检索 | `selectActiveVersions(docs, today)` 在检索前强制执行；Dify 模式下同步仅推送生效版本，并在 `app/` 层对 `retriever_resources` 再做版本二次过滤 | `tests/version-filter.test.ts` + `tests/dify-provider.test.ts` | Quality：过期版本零召回（评测集含过期口径对照用例） |

### 8.6 可观测性（Trace）

每次问答生成一条 `QueryTrace` 记录并随响应返回，同时持久化到 `app/data/runtime/traces.json`：

- `traceId`、时间戳、`query`
- `provider`、`model`、`faultMode`
- `retrievalMs`、`llmMs`、`latencyMs`
- `llmCalled`（用于验证第①层拒答确实未调用 LLM）
- `promptTokens`、`completionTokens`
- `topScore`、`threshold`、`retrievedChunks` 明细（含 BM25 / 语义 / RRF / 归一化分）
- `guardTriggered`、`guardReason`、`refusalLayer`

UI 右侧/底部提供可折叠的「调试 Trace」面板直接展示上述指标；`eval/report.md` 亦复用相同字段。

### 8.7 Demo 交付形态

- **一键启动**：`cd app && npm install && npm run dev`（端口 `3004`，默认 Mock 模式，零配置）。
- **Dify 版本**：`dify/cs-kb-rag.yml` 可导入 Dify Cloud，`dify/README.md` 给出导入、模型配置、发布与 `.env.local` 配置步骤。
- **预置场景**：顶部一键切换 `BRIEF.md` 的 5 个预置场景（精准规则、错误码 `PAY-302`、跨两篇文档、无答案第①层拒答、陷阱问题第②层拒答）。
- **故障开关**：支持模拟 `timeout`、`provider_error`、`hallucinated_citation`、`missing_citation`，直观演示第③层守卫与兜底。
- **评测页 / 报告**：离线报告 `eval/report.md`，同时在 UI 提供只读 `/eval` 视图。
- **演示脚本**：`docs/demo/script.md`（3~5 分钟走完）。

### 8.8 为什么不用本体 / 知识图谱（Ontology / Knowledge Graph）

- **当前选择 RAG + 结构化精确查找的理由**：客服团队的知识库以非结构化/半结构化的政策条款、FAQ 与操作指引为主，外加少量错误码与会员权益表。用「混合检索 + 版本过滤 + 结构化精确查找表 + 三层拒答守卫」可以在零图数据库运维成本下，高精度解决精确编号、规则条款和跨两篇文档综合问题，并保持 `100%` 可溯源到原文片段。
- **本体 / 知识图谱的适用场景与成本**：当业务存在**多跳关系推理**（如“某品牌+某渠道+某会员等级+某地区节假日”叠加豁免规则）、强实体继承与冲突消解时，本体与知识图谱才有显著优势。但其前期建模（Schema 设计、本体对齐）、持续维护（每次政策变更都要改三元组/关系边）与图数据库基础设施成本远高于文档型 RAG。
- **演进路线**：若后续跨实体多跳规则增多，可在不重写客服工作台与第③层守卫的前提下，通过 **Dify 外部知识库 API**（External Knowledge API）或新增一个 `GraphRetriever` 实现，将图谱子图序列化为带 `chunkId` 与原文 `quote` 的证据片段，统一汇入现有 `citationGuard` 与评测流水线。

## 9. 评测设计（agent-eval）

### 9.1 指标定义

| 类型 | 指标 | 定义（分子 / 分母） | 阈值 | 来源 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 引用未召回片段次数 | 输出中 `chunkId ∉ retrievedChunkIds` 的总引用条数 | `= 0` | 硬约束 1 |
| Invariant | 有回答但无引用次数 | `status === "answered"` 且 `citations.length === 0` 的用例数 | `= 0` | 硬约束 1 |
| Quality | Retrieval Recall@5 | Top-5 召回命中全部期望文档（`expectedDocIds`）的占比（仅可答用例） | `>= 0.90` | 检索质量 |
| Quality | Retrieval MRR | 首个命中期望文档的倒数排名均值（仅可答用例） | `>= 0.75` | 检索质量 |
| Quality | 不可答拒答召回率 | 不可答用例中被正确判定为 `status === "refused"` 的占比 | `>= 0.95` | 硬约束 2 |
| Quality | 可答问题误拒率 | 可答用例中被误判为 `status === "refused"` 的占比 | `<= 0.10` | 客服可用性 |
| Quality | 回答忠实度（确定性代理） | 回答关键事实点（`expectedFacts`）与引用原文可验证占比 | `>= 0.90` | 硬约束 1 & 2 |
| 线上信号 | 点赞/点踩率、缺口上报数、话术复制率 | 从运行时 `feedback.json` 与 `gap-tickets.json` 统计 | 采集即可 | 线上闭环 |
| Invariant | 引文非原文子串次数 | `status === "answered"` 时，归一化 `quote` 不是对应片段原文子串的引用条数 | `= 0` | 硬约束 1 |
| Quality / Perf | 端到端 P95 延迟 | 全部用例端到端耗时 `latencyMs` 的 P95 分位值 | Mock `<= 200ms` / 真实模型·Dify `<= 8000ms` | 客服响应体验 |

> **Mock 与真实模型/Dify 报告分离原则**：`eval/report.md` 必须将 **MockProvider 结果**与 **真实模型 / DifyProvider 结果**分表展示。Mock 结果仅证明管道、检索融合、版本过滤、三层守卫与兜底逻辑正确，不代表真实 LLM 的语义理解与生成质量；真实模型/Dify 结果表头须显式标注 `provider`、模型名、评测日期与样本数。

### 9.2 评测集构成

- 文件：`eval/datasets/cs-kb-eval.jsonl`
- 规模：**24 条**（大于最低 20 条要求），每行包含 `id`、`category`、`input`、`expected`、`notes`。
- 配比：
  - `exact_rule`（精准规则查询）：5 条
  - `error_code`（错误码精确匹配）：4 条
  - `multi_doc`（跨两篇文档综合）：3 条
  - `paraphrase`（口语/同义改写）：3 条
  - `version_boundary`（版本/过期口径边界）：2 条
  - `negative_layer1`（完全无相关内容负例，期望第①层拒答）：4 条
  - `negative_layer2`（含关键词但无答案陷阱负例，期望第②层拒答）：3 条
- **负例占比**：`7 / 24 = 29.2%`（满足 ≥ 25% 要求）。
- **人工核对**：每条用例的 `notes` 均标注来源文档或陷阱构造理由，且与任何 few-shot 样例分离。

### 9.3 判分方式

- **全部优先确定性判分**：引用 ID 集合包含检查、Recall@5、MRR、拒答状态与层级精确匹配、预期关键事实词/子串覆盖率、`llmCalled` 布尔断言（验证第①层未调 LLM）。
- **CI 门禁**：`npm run eval:ci` 检查三项 Invariant 必须为 `0`，且 Quality 指标相对 `eval/baseline.json` 不得下降超过容差（`0.05`）。
