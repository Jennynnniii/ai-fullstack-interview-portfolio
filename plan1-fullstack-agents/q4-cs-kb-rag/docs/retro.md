# 项目复盘（docs/retro.md）

基于 `retro` skill 的维度，对本次 `q4-cs-kb-rag` 从阶段 0 到阶段 5 的执行环境与流程做复盘，按严重程度排序。

## 1. Automated checks（防评测泄漏与运行时脏数据）

- **问题 1：词典混入评测负例词。** 早期实现中 `app/src/lib/core/text.ts` 的 `DOMAIN_LEXICON` 收录了 `比特币`、`中秋节` 等负例专属词，人工 review 时才被发现。
  - **改进**：新增轻量检查脚本，在 CI 中扫描 `app/src/lib/` 词典与 `eval/datasets/` 的重叠度，仅允许词典词出现在 `app/data/seed/` 中。
- **问题 2：运行时数据被提交。** `app/data/runtime/traces.json` 在阶段 4 被误提交到 Git。
  - **改进**：初始化仓库时就在 `.gitignore` 中包含 `app/data/runtime/`，不要等运行后才补。
- **问题 3：缺少自动 CI 门禁。** 当前仅在本地通过 `npm run eval:ci` 手动运行回归校验。
  - **改进**：添加 `.github/workflows/ci.yml`（或本地 pre-commit hook）串联 `npm test`、`npm run eval:ci`、`npm run build`。

## 2. Information access（Dify 上下文与版本同步）

- **问题 1：Dify 真实返回格式与本地假设不一致。** 本地 Mock 假设 LLM 能看到真实 `segment_id`，真实运行 Dify Cloud 后才发现 `{{#context#}}` 默认不向 LLM 暴露 UUID，导致模型输出序号或编造 UUID（被第③层拦截 14 次）。
  - **改进**：在阶段 3 联调前先用 1 条最小烟雾请求抓包确认上游 API 返回结构，再编写 Prompt 和映射代码。
- **问题 2：本地与云端 Embedding 阈值分布差异。** `gemini-embedding-001` 的分数基线高于本地检索，直接沿用 `0.35` 导致 `negative_layer1` 穿透至第②层。
  - **改进**：在 `eval.ts` 中对真实 Provider 也输出得分分布（min/p50/max），用于直接标定阈值。

## 3. Coding standards（流程纪律与重构）

- **问题 1：阶段 3–4 初次执行时漏读了部分 skill 文件。** 事后在用户提醒下才补读 `code-review`、`verification-before-completion`、`webapp-testing` 等 skill 并重跑双轴审查。
  - **改进**：把每个阶段必读的 skill 路径表写入阶段检查清单，先读取再动手。
- **问题 2：`pipeline.ts` 与 `eval.ts` 存在重复代码。** 双轴 `code-review` 指出 `pipeline.ts` 重复构造 10 次 Trace 字面量、`eval.ts` 同时承担数据加载与报告渲染。
  - **改进**：后续迭代将 `buildTrace` 抽取为辅助函数，并将报告渲染拆分到独立模块。

## 4. Tool economy（浏览器上传与免费层限流）

- **问题**：浏览器 subagent 的 `browser_sandbox/uploads/` 会在每轮 turn 结束时自动清空；且 Dify SANDBOX 版限制每批上传 1 个文件。
  - **改进**：在上传消息的同一回合前现拷文件；若后续有批量文档同步需求，优先配置 `DIFY_DATASET_ID` + `DIFY_DATASET_API_KEY` 走 API 同步。
