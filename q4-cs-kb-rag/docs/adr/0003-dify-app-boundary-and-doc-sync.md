# ADR-0003：Dify Cloud 与 `app/` 的职责边界、资源映射与版本双保险

- 状态：已采纳（Gate 1 评审修订）
- 日期：2026-12-26

## 背景

项目采用混合架构：`AI_PROVIDER=dify` 时接入 Dify Cloud，但 `app/` 仍需独立保障引用合法性（含 `quote` 原文子串校验）、过期版本不参与检索、知识缺口闭环与客服在线新增文档体验。

## 决策

1. **职责边界**：
   - **Dify Cloud**：负责知识库（切分、混合检索、Rerank、分数阈值）和问答 Chatflow（生成结构化回答 + 返回 `metadata.retriever_resources`）。
   - **`app/`**：负责 `Zod` schema 校验、`retriever_resources` 映射、版本二次过滤、第③层引用合法性守卫、知识缺口闭环、反馈采集及客服工作台 UI。
2. **`retriever_resources` 映射规范**：
   - `DifyProvider` 将 Dify 响应的 `metadata.retriever_resources[]` 统一映射为内部 `RetrievedChunk[]`：
     - `segment_id`（缺省回退 `${document_id}#c${position}`）→ `chunkId`
     - `document_id` → `docId`（优先通过本地同步登记表反查逻辑 `docId`）
     - `document_name` → `title`（同步时写入约定后缀 `[docId@version]` 以便精确溯源）
     - `content` → `snippet` / `content`（供第③层做 `quote` 子串校验）
     - `score` → `semanticScore`（用于绝对相关度检查与 Trace 展示）
   - 映射完成后的 `retrievedChunks` 同样进入 `citationGuard`，绝不跳过校验。
3. **过期 / 被替代版本防泄漏双保险**：
   - **写入端**：同步 Dify 知识库时仅上传/启用生效版本（`selectActiveVersions`），同 `docId` 发布新版本时，若已配置 Dataset API Key 则对旧版本调用归档/删除或禁用接口。
   - **读取端**：`app/` 层收到 Dify 的 `retriever_resources` 后，再依据本地文档版本表执行 `filterActiveRetrievedChunks(chunks, today)` 二次过滤，剔除任何已过期或被替代版本的片段后再进入第③层校验。
4. **在线新增文档同步**：始终先写入本地 JSON 库以保证即时可查；若配置了 `DIFY_DATASET_ID` 与 `DIFY_DATASET_API_KEY`，异步尝试同步并记录状态（`synced` / `pending_manual` / `failed`）；未配置时在 UI 明确提示“已入本地库，Dify 需手动同步”。

## 理由与取舍

- **优点**：不信任任何外部 AI 输出，守卫逻辑只有一份（位于 `app/src/lib/guards/`）；双保险防止 Dify 云端尚未及时删除旧文档时发生过期口径泄漏；未配置 Dify 管理 Key 时也不阻塞演示。
- **代价**：`dify` 模式下若云端召回了大量旧版本片段并在读取端被过滤，可能略微减少有效召回条数，需通过 UI 提示和定期同步缓解。
