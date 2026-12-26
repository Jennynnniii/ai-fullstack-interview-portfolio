# 客服团队内部知识库问答工具

一个面向客服团队的内部知识库问答工作台，默认运行在端口 `3004`。系统通过结构化精确查找、混合检索、生效版本过滤与三层拒答守卫，保证每条回答可溯源到原文片段，在证据不足时明确拒答。

## 一键启动

进入 `app/` 目录安装依赖并启动开发服务器：

```bash
cd app
npm install
npm run dev
```

打开浏览器访问 `http://localhost:3004`。默认使用 `AI_PROVIDER=mock`，无需任何 API Key 或外部数据库即可跑通全部场景与离线评测。

常用命令：

```bash
cd app
npm test                         # 运行 20 个 Vitest 单元与集成测试
npm run eval                     # 运行 Dev(24) + Holdout(12) 离线评测并更新 eval/report.md
npm run eval:ci                  # 校验三项 Invariant 为 0 及相对 baseline.json 的回归门禁
npm run build                    # Next.js 15 生产构建与类型检查
npm run e2e                      # 运行 10 个 Playwright 独立 E2E 用例
```

切换到真实 Dify Cloud 时，复制 `app/.env.example` 为 `app/.env.local` 并填入 `AI_PROVIDER=dify` 与 `DIFY_API_KEY_QA`。详见 [`dify/README.md`](./dify/README.md)。

## 整体架构

```mermaid
flowchart LR
    UI["客服工作台 (Next.js, port 3004)<br/>变体 A 双栏 + Cmd/Ctrl+K 快捷面板"] --> API["/api/ask, /api/docs, /api/gaps, /api/feedback"]
    API --> Pipe["核心管线 askQuestion()"]
    Pipe --> Ver["selectActiveVersions()<br/>排除未生效/过期/被替代版本"]
    Pipe --> Exact["结构化精确查找表<br/>错误码/会员等级直查"]
    Pipe --> Ret["混合检索<br/>归一化 BM25 + 语义相关度, RRF 仅排序"]
    Pipe --> Prov["LLMProvider 接口"]
    Prov --> Mock["MockProvider<br/>通用要素覆盖度判定"]
    Prov --> OpenAI["OpenAICompatibleProvider"]
    Prov --> Dify["DifyProvider<br/>Cloud Chatflow + 混合检索"]
    Mock --> Guard["第③层 citationGuard<br/>chunkId + quote 子串双校验"]
    OpenAI --> Guard
    Dify --> Guard
    Guard --> Store["本地 JSON 原子存储<br/>app/data/runtime/"]
```

## Chatflow 节点图

项目采用固定 Workflow 编排，不使用自由 Agent Loop，以确保硬约束能在代码层确定性执行。

```mermaid
flowchart TD
    Q["[D] 接收提问 + 故障开关"] --> V["[D] 生效版本过滤 selectActiveVersions"]
    V --> L["[D] 结构化精确查找 (PAY-302 / VIP-GOLD 等)"]
    L -->|命中| G3
    L -->|未命中| R["[D] 混合检索 (BM25 + 语义, RRF 仅排序)"]
    R --> G1{"[G] 第①层守卫<br/>maxBM25 >= 阈值 OR maxSem >= 阈值?"}
    G1 -->|否| Ref1["[D] 直接拒答 layer1_low_score (不调 LLM)"]
    G1 -->|是| L1["[L] 证据充分性判定 + 带原文引用 JSON 生成"]
    L1 --> G2{"[G] Schema 校验 + answerable?"}
    G2 -->|超时/异常/非法 JSON| RefFB["[D] 兜底拒答 fallback_error"]
    G2 -->|false| Ref2["[D] 第②层拒答 layer2_insufficient"]
    G2 -->|true| G3{"[G] 第③层 citationGuard<br/>citations 非空 且 chunkId 已召回 且 quote 为原文子串?"}
    G3 -->|否| Ref3["[D] 严格整条降级 layer3_citation_guard"]
    G3 -->|是| Out["[D] 剥离角标生成对外话术 + 记录 Trace"]
    Ref1 --> Gap["[H] 一键上报知识缺口"]
    Ref2 --> Gap
    Ref3 --> Gap
    RefFB --> Gap
```

## 约束与强制点映射

| 硬约束 | 代码层强制点 | 对应测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 回答必须带出处，且可溯源到原文片段 | `app/src/lib/guards/citation-guard.ts` 校验 `citations.length > 0`、`chunkId` 存在于召回集合、`quote` 经空白归一化后是片段原文连续子串。任一失败整条降级为 `layer3_citation_guard` | `app/tests/citation-guard.test.ts` | 3 项 Invariant 均为 `0` |
| 检索不到时明确说不知道，不编造 | 第①层用按查询归一化的 BM25 和语义相关度（不用 RRF）直接拒答，不调 LLM；第②层在证据不足时拒答；超时或异常走 `fallback_error` | `app/tests/ask-pipeline.test.ts` | 拒答召回率 >= `95%`，误拒率 <= `10%` |
| 过期版本不参与检索 | `selectActiveVersions` 在检索前过滤；Dify 写入端仅推送生效版本，读取端通过 `filterActiveRetrievedChunks` 二次过滤 | `app/tests/version-filter.test.ts`、`app/tests/dify-provider.test.ts` | 过期版本泄漏数 = `0` |

## 评测结果

完整报告和失败明细见 [`eval/report.md`](./eval/report.md)。以下结果分别来自 `MockProvider`（验证管道与守卫）和真实 `Dify Cloud + Gemini 3.5 Flash-Lite`（验证云端混合检索与真实 LLM）。

评测集共 36 条：Dev 集 24 条（负例 7 条，29.2%），Holdout 集 12 条（负例 4 条，33.3%）。词典仅包含种子文档自身术语，不包含评测负例专属词。

| 指标 | 阈值 | Mock Dev | Mock Holdout | Dify + Gemini Dev | Dify + Gemini Holdout |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 引用未召回片段次数 (Invariant) | `= 0` | `0` | `0` | `0` | `0` |
| 有回答但无引用次数 (Invariant) | `= 0` | `0` | `0` | `0` | `0` |
| 引文非原文子串次数 (Invariant) | `= 0` | `0` | `0` | `0` | `0` |
| Retrieval Recall@5 | `>= 90.0%` | `100.0%` | `100.0%` | `100.0%` | `100.0%` |
| Retrieval MRR | `>= 0.750` | `1.000` | `1.000` | `1.000` | `1.000` |
| 不可答拒答召回率 | `>= 95.0%` | `100.0%` | `100.0%` | `100.0%` | `100.0%` |
| 过期版本泄漏数 | `= 0` | `0` | `0` | `0` | `0` |
| 端到端 P95 延迟 | Mock `<= 200ms` / Dify `<= 8000ms` | `2 ms` | `1 ms` | `4892 ms` | `4203 ms` |

真实 Dify Cloud 评测中的两项实证发现：

1. **第③层守卫真实拦截 14 次伪造 UUID。** Dify 的 `{{#context#}}` 默认不向 LLM 暴露内部 `segment_id`，因此 `Gemini 3.5 Flash-Lite` 在部分可答请求中自行编造了 UUID 作为 `chunkId`。`citationGuard` 将这 14 次不合规输出全部降级为 `layer3_citation_guard` 拒答，守住了 3 项 Invariant 均为 `0` 的底线。
2. **Embedding 阈值基线偏高。** `gemini-embedding-001` 的余弦分数基线高于本地检索。Dify 知识库 `score_threshold=0.35` 对 6 条完全无关的 `negative_layer1` 用例仍返回了弱相关片段，因此请求进入了 LLM 并由模型判定 `layer2_insufficient` 拒答。虽然最终拒答召回率仍为 `100.0%`，但多消耗了一次 LLM 调用。

## 设计取舍（Trade-off）

- **使用 RAG 加结构化精确查找，不使用本体或知识图谱。** 客服文档以政策条款、排障步骤和少量编号表为主。图谱前期建模和维护成本高，当前方案在零图库运维成本下实现了 `Recall@5 = 100%` 和完整原文溯源。详见 [`docs/specs/cs-kb-rag/spec.md`](./docs/specs/cs-kb-rag/spec.md) 第 8.8 节。
- **第③层采取严格整条降级。** 只要有一条引用 ID 未召回或引文非原文子串，整条回答降级为拒答。代价是可能提高误拒率，收益是不允许任何无出处或虚假引用进入客服工作台。详见 [ADR-0002](./docs/adr/0002-three-layer-refusal-strict-downgrade.md)。
- **本地 JSON 原子存储。** 避免 SQLite 原生编译依赖，便于演示和离线评测零配置运行，运行时目录 `app/data/runtime/` 已加入 `.gitignore`。详见 [ADR-0001](./docs/adr/0001-local-hybrid-retrieval-and-json-store.md)。

## 生产化差距

1. **Dify 上下文需显式透传 `segment_id`。** 本次真实评测中第③层拦截了 14 次模型编造的 UUID。上线前应在 Dify Workflow 的检索节点与 LLM 节点之间增加代码节点，将真实 `segment_id` 和原文拼装后传入提示词，同时在 `app/` 保留第③层守卫。
2. **按真实 Embedding 分布标定阈值。** `gemini-embedding-001` 在 `0.35` 阈值下对无关问题仍有召回。上线前需用生产日志重新标定 Dify `score_threshold`（建议从 `0.55` 到 `0.65` 起步验证）。
3. **存储与检索规模化。** 生产环境应将本地 JSON 替换为 PostgreSQL 或 pgvector，并增加多租户权限、SSO 登录和文档审核流。
4. **Dify 旧版本同步与异步解耦。** 当前 `/api/docs` 仅过滤非生效版本不推送到 Dify，生产化时需补充同 `docId` 旧版本的自动禁用或归档任务，并将同步改为异步队列。
5. **E2E 与 CI 流水线接入。** 建议在 CI 中固定执行 `npm test`、`npm run eval:ci`、`npm run build` 和 `npm run e2e`。
