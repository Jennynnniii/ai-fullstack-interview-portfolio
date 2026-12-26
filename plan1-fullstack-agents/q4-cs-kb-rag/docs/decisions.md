# Grilling 决策记录（阶段 1）

日期：2026-12-26  
输入：[BRIEF.md](../BRIEF.md)  
状态：已全部确认（用户回复 `all yes`）

## D1：本地持久化与零外部依赖边界

- **结论**：采用 **种子语料（`app/data/seed/`）+ 本地 JSON 文件存储（`app/data/runtime/`）**，原子写入（先写临时文件再 `rename`），运行时数据目录加入 `.gitignore`。
- **范围**：在线新增 Markdown 文档、知识缺口上报（GapTicket）、点赞/点踩反馈信号（FeedbackEvent）、查询追踪日志（QueryTrace）。
- **放弃方案**：SQLite（原生编译依赖，跨环境易出错）、外部 PostgreSQL/Redis（破坏零外部依赖可跑约定）。

## D2：Mock 模式下的混合检索实现

- **结论**：在 `AI_PROVIDER=mock` 下，纯 TypeScript 实现零外部依赖的混合检索：
  1. **BM25 关键词检索**：对错误码（如 `PAY-302`）、英文/数字专有名词保留精确 token，对中文采用单字 + bigram 分词。
  2. **轻量语义检索**：基于字符 n-gram TF-IDF 余弦相似度 + 领域同义词词典扩展，模拟口语/同义问法召回。
  3. **RRF 融合**：倒数排名融合（`score = sum(1 / (k + rank))`, 默认 `k = 60`），**仅用于融合排序**；第①层拒答阈值必须基于 BM25 与语义检索各自的绝对相关度分数判定（见 ADR-0002），不以 RRF 分数判断相关与否。
- **`openai` 模式**：可选接入外部 Embedding API 或保持本地混合检索 + 远端 LLM 生成。
- **`dify` 模式**：走 Dify Cloud 知识库混合检索与 Rerank。

## D3：第③层引用合法性校验的降级策略

- **结论**：采用 **严格整条降级为拒答**。
  - 当模型输出包含任何未出现在本次召回集合中的引用 ID（`chunkId`）时，整条回答降级为标准拒答文案（`refusal_layer: "layer3_citation_guard"`）。
  - 当模型输出有回答正文但引用列表为空（0 条引用）时，同样整条降级为拒答。
  - 降级后 UI 展示拒答原因（内部诊断标签）及“一键上报知识缺口”按钮。
- **目标**：在代码层强制保证两条 Invariant 指标（引用未召回片段次数、无引用回答次数）恒为 `0`。

## D4：Dify Cloud 与 `app/` 的职责边界及文档同步

- **结论**：
  - Dify 承担：知识库（切分、混合检索、Rerank、分数阈值）+ 问答 Chatflow，返回答案与引用片段。
  - `app/` 承担：第①/③层守卫校验（重新校验 Dify 返回的 schema 与引用合法性）、知识缺口闭环、反馈采集、客服工作台（`Cmd/Ctrl+K`、去角标话术复制、在线新增文档）。
  - 在线新增文档时，**本地始终先入库**（保证即时可查）；在 `AI_PROVIDER=dify` 且配置了 `DIFY_DATASET_ID` + `DIFY_DATASET_API_KEY` 时尝试同步调用 Dify Dataset API；未配置时 UI 明确提示“已入本地库，Dify 需手动同步”。

## D5：文档版本与生效过滤规则

- **结论**：每篇文档带 `docId`、`version`（如 `v1.2`）、`effectiveFrom`（YYYY-MM-DD）及可选 `expiresAt`。
  - 检索前先过滤掉未生效（`effectiveFrom > 今天`）和已过期（`expiresAt < 今天`）的版本。
  - 同一 `docId` 存在多个有效版本时，按 `effectiveFrom` 与语义版本号降序仅保留**最新一版**参与检索。
  - 历史/过期版本在文档管理页以只读状态保留展示，并标注“不参与检索”。
