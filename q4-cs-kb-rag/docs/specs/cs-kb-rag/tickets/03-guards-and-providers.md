# 03 - 三层拒答守卫、通用第②层判定与 Provider 抽象

- **Status**: `ready-for-agent`
- **Blocked by**: 02

## 目标

实现 `citationGuard` 第③层守卫（`citations` 非空 + `chunkId ∈ retrievedChunks` + 归一化 `quote` 原文子串校验，任一失败整条降级拒答）、`MockProvider` 通用第②层要素覆盖度判定、`OpenAICompatibleProvider`、`DifyProvider`（含 `retriever_resources` 映射与读取端版本二次过滤）以及故障注入开关。

## 验收标准

- `tests/citation-guard.test.ts` 覆盖伪造 ID、0 引用、篡改引文子串、混合合法+非法 ID。
- `tests/ask-pipeline.test.ts` 覆盖第①/②/③层拒答及 `timeout` / `provider_error` / `hallucinated_citation` / `missing_citation` / `tampered_quote` 故障模式。
- `tests/dify-provider.test.ts` 验证 `retriever_resources` 映射与过期版本二次过滤。
