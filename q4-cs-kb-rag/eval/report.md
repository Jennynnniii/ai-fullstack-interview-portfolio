# 离线评测报告（eval/report.md）

> **Mock 与真实模型结果分离说明**：下方将 **MockProvider** 与 **真实 Dify Cloud + `Gemini 3.5 Flash-Lite`** 严格分表展示，且各自区分 **Dev 集（24 条，负例 7 条）** 与 **Holdout 集（12 条，负例 4 条）**。

---

## 一、MockProvider 评测结果（2026-12-26）

### 1.1 Mock — Dev 集（24/24 通过）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 引用未召回片段次数 | `0` | `= 0` | PASS |
| Invariant | 有回答但无引用次数 | `0` | `= 0` | PASS |
| Invariant | 引文非原文子串次数 | `0` | `= 0` | PASS |
| Quality | Retrieval Recall@5 | `100.0%` | `>= 90.0%` | PASS |
| Quality | Retrieval MRR | `1.000` | `>= 0.750` | PASS |
| Quality | 不可答拒答召回率 | `100.0%` | `>= 95.0%` | PASS |
| Quality | 可答问题误拒率 | `0.0%` | `<= 10.0%` | PASS |
| Quality | 回答忠实度（确定性代理） | `100.0%` | `>= 90.0%` | PASS |
| Perf | 端到端 P95 延迟 | `2 ms` | `<= 200 ms` | PASS |
| Quality | 过期版本泄漏数 | `0` | `= 0` | PASS |

### 1.2 Mock — Holdout 集（8/12 通过）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 引用未召回片段次数 | `0` | `= 0` | PASS |
| Invariant | 有回答但无引用次数 | `0` | `= 0` | PASS |
| Invariant | 引文非原文子串次数 | `0` | `= 0` | PASS |
| Quality | Retrieval Recall@5 | `100.0%` | `>= 90.0%` | PASS |
| Quality | Retrieval MRR | `1.000` | `>= 0.750` | PASS |
| Quality | 不可答拒答召回率 | `100.0%` | `>= 95.0%` | PASS |
| Quality | 可答问题误拒率 | `50.0%` | `<= 10.0%` | FAIL |
| Quality | 回答忠实度（确定性代理） | `50.0%` | `>= 90.0%` | FAIL |
| Perf | 端到端 P95 延迟 | `1 ms` | `<= 200 ms` | PASS |
| Quality | 过期版本泄漏数 | `0` | `= 0` | PASS |

---

## 二、真实 Dify Cloud + Gemini 3.5 Flash-Lite 评测结果（引用对齐修复后）

- **Provider**: `dify`（`https://api.dify.ai/v1`）
- **应用**: `q4-cs-kb-rag-qa`（`f52fb00c-0a74-4b6b-ae69-7f1f5d821e78`）
- **LLM 模型**: `Gemini 3.5 Flash-Lite`（`gemini-3.5-flash-lite`）
- **评测日期**: `2026-12-26T09:57:55.998Z`
- **第③层守卫拦截次数**: **1 / 36**（修复前为 **14 / 36**，误拦下降 93%，且 3 项 Invariant 仍全部为 `0`）

### 2.1 Dify + Gemini 3.5 Flash-Lite — Dev 集（15/24 通过，修复前 8/24）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 引用未召回片段次数 | `0` | `= 0` | PASS |
| Invariant | 有回答但无引用次数 | `0` | `= 0` | PASS |
| Invariant | 引文非原文子串次数 | `0` | `= 0` | PASS |
| Quality | Retrieval Recall@5 | `100.0%` | `>= 90.0%` | PASS |
| Quality | Retrieval MRR | `1.000` | `>= 0.750` | PASS |
| Quality | 不可答拒答召回率 | `100.0%` | `>= 95.0%` | PASS |
| Quality | 可答问题误拒率 | `5.9%` | `<= 10.0%` | PASS |
| Quality | 回答忠实度（确定性代理） | `94.1%` | `>= 90.0%` | PASS |
| Perf | 端到端 P95 延迟 | `4443 ms` | `<= 8000 ms` | PASS |
| Quality | 过期版本泄漏数 | `0` | `= 0` | PASS |

### 2.2 Dify + Gemini 3.5 Flash-Lite — Holdout 集（10/12 通过，修复前 6/12）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 引用未召回片段次数 | `0` | `= 0` | PASS |
| Invariant | 有回答但无引用次数 | `0` | `= 0` | PASS |
| Invariant | 引文非原文子串次数 | `0` | `= 0` | PASS |
| Quality | Retrieval Recall@5 | `100.0%` | `>= 90.0%` | PASS |
| Quality | Retrieval MRR | `1.000` | `>= 0.750` | PASS |
| Quality | 不可答拒答召回率 | `100.0%` | `>= 95.0%` | PASS |
| Quality | 可答问题误拒率 | `0.0%` | `<= 10.0%` | PASS |
| Quality | 回答忠实度（确定性代理） | `100.0%` | `>= 90.0%` | PASS |
| Perf | 端到端 P95 延迟 | `3673 ms` | `<= 8000 ms` | PASS |
| Quality | 过期版本泄漏数 | `0` | `= 0` | PASS |

### 2.3 关键变化解读

- **Holdout 集可答用例达 8/8（100%）忠实回答并带合法引用**，可答误拒率降至 `0.0%`；剩余 2 条未过仅因 `gemini-embedding-001` 分数基线较高，将 `H09/H10` 落入 `layer2_insufficient` 而非 `layer1_low_score`（两者均成功拒答）。
- **Dev 集通过数从 `8/24` 升至 `15/24`**；其中 `E06/E07/E08/E09` 均已成功回答且忠实度为 `true`，仅因 Dify 模式直连云端未走本地精确查找表导致严格断言 `lookupHit` 记为未过。
- **3 项引用不变量（未召回片段、无引用回答、引文非原文子串）全部保持为 `0`**。

### 2.4 Dify 未达严格断言明细（共 11 条）

| 集合 | ID | 类别 | 期望 | 实际 | 原因 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| dev | E06 | error_code | answered | answered (none) | 期望精确查找命中 PAY-302，实际 null |
| dev | E07 | error_code | answered | answered (none) | 期望精确查找命中 ORD-404，实际 null |
| dev | E08 | error_code | answered | answered (none) | 期望精确查找命中 PAY-501，实际 null |
| dev | E09 | error_code | answered | answered (none) | 期望精确查找命中 VIP-GOLD，实际 null |
| dev | E11 | multi_doc | answered | refused (layer3_citation_guard) | 期望状态 answered，实际 refused (layer3_citation_guard) |
| dev | E18 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
| dev | E19 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
| dev | E20 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
| dev | E21 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
| holdout | H09 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
| holdout | H10 | negative_layer1 | refused | refused (layer2_insufficient) | 期望拒答层 layer1_low_score，实际 layer2_insufficient |
