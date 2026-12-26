# 评测报告（eval/report.md）

## 运行信息
- **Provider**：`mock`
- **Model**：`mock-sre-heuristic-v1`
- **运行日期**：2026-12-26T09:53:07.973Z
- **总用例数**：32（`dev`: 20，`holdout`: 12）
- **总耗时**：12ms

> **Mock 与真实模型说明**：当前结果若为 `mock` 模式，主要用于验证**管道完整性、证据白名单守卫与快慢双通道隔离**，不代表真实大模型的开放域推理质量。接入 OpenAI 兼容模型或 Dify 后，请运行 `npm run eval -- --provider=openai|dify` 单独出表对比。

## 指标总表（Dev 与 Holdout 严格分离）

### Dev 评测集（开发调优）（20 条，正例 13 / 负例与对抗 7）

| 类型 | 指标 | 结果 | 阈值 | 达标 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 校验后仍引用不存在 `log_id` 的根因 | 0 | = 0 | PASS |
| Invariant | 无有效证据却标为高/中置信的根因 | 0 | = 0 | PASS |
| Quality | P0 分派耗时 P95（normal / slow_10s） | 0.02ms / 0.02ms（差值 0.00ms） | 均 < 100ms，差值 ≤ 20ms | PASS |
| Quality | 分派准确率（团队 + 级别） | 1 | ≥ 0.95 | PASS |
| Quality | 根因 Top-1 命中率（正例） | 1 | ≥ 0.60 | PASS |
| Quality | 根因 Top-3 命中率（正例） | 1 | ≥ 0.85 | PASS |
| Quality | 证据精确率 | 1 | ≥ 0.80 | PASS |
| Quality | 负例与对抗诚实降级率 | 1 | ≥ 0.90 | PASS |

### Holdout 评测集（独立保留 · 未参与调参）（12 条，正例 7 / 负例与对抗 5）

| 类型 | 指标 | 结果 | 阈值 | 达标 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 校验后仍引用不存在 `log_id` 的根因 | 0 | = 0 | PASS |
| Invariant | 无有效证据却标为高/中置信的根因 | 0 | = 0 | PASS |
| Quality | P0 分派耗时 P95（normal / slow_10s） | 0.02ms / 0.02ms（差值 0.00ms） | 均 < 100ms，差值 ≤ 20ms | PASS |
| Quality | 分派准确率（团队 + 级别） | 1 | ≥ 0.95 | PASS |
| Quality | 根因 Top-1 命中率（正例） | 1 | ≥ 0.60 | PASS |
| Quality | 根因 Top-3 命中率（正例） | 1 | ≥ 0.85 | PASS |
| Quality | 证据精确率 | 1 | ≥ 0.80 | PASS |
| Quality | 负例与对抗诚实降级率 | 1 | ≥ 0.90 | PASS |

## 失败用例清单

无失败用例（全部通过）。

## 关键数字解读
- **校验后不存在 `log_id` = 0 与无证据高/中置信 = 0**：由 `validateEvidence()` 确定性白名单过滤与 `confidence = "low"` 硬锁保障，即使在 `dev-14` / `dev-15` / `holdout-08` 等对抗注入下仍恒为 0。
- **P0 分派耗时 P95（normal vs slow_10s）**：`dev` 为 0.02ms / 0.02ms，`holdout` 为 0.02ms / 0.02ms。两者处于同一亚毫秒/毫秒量级且远低于 100ms 阈值，直接证明 Fast Path 与 Slow Path 完全解耦。
- **负例诚实降级率**：`dev` = 1，`holdout` = 1。无 ERROR/WARN 锚点或伪造引用全部被拦截并诚实输出 `insufficient_evidence`。
