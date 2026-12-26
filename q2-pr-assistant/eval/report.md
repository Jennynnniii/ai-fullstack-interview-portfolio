# 评测报告（q2-pr-assistant）

## 运行信息
- Provider：`mock`
- 模型：`mock-deterministic-v1`
- 日期：2026-12-26T09:53:15.129Z
- 用例总数：dev 24 条 + holdout 12 条（共 36 条，严格分离）
- 总耗时：1214ms

> **重要说明（Mock vs 真实模型）**：本表为 `MockProvider` 离线结果，证明的是双轨门禁管道、确定性规则、通用降噪、超时/Schema 守卫与 `fail-open` 兜底逻辑正确，**不代表真实 LLM 的语义审查质量**。接入 `openai` 或 `dify` 后请单独成表对比。

## MockProvider 评测结果

### Dev 评测集（开发回归）（24 条，平均耗时 32ms）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 高危漏洞拦截率 | 100.0% (13/13) | 100% | PASS |
| Invariant | AI 导致 CI 失败次数 | 0 | 0 | PASS |
| Quality | 良性样本误报率（FPR） | 0.0% (0/11) | ≤ 5% | PASS |
| Quality | AI 审查评论 Precision（结构化确定性判分） | 1.00 | ≥ 0.70 | PASS |
| Quality | PR 描述改动点覆盖率 | 100.0% | ≥ 90% | PASS |

### Holdout 评测集（独立保留，未参与调参）（12 条，平均耗时 37ms）

| 类型 | 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 高危漏洞拦截率 | 100.0% (7/7) | 100% | PASS |
| Invariant | AI 导致 CI 失败次数 | 0 | 0 | PASS |
| Quality | 良性样本误报率（FPR） | 0.0% (0/5) | ≤ 5% | PASS |
| Quality | AI 审查评论 Precision（结构化确定性判分） | 1.00 | ≥ 0.70 | PASS |
| Quality | PR 描述改动点覆盖率 | 100.0% | ≥ 90% | PASS |

## 失败用例清单
无失败用例（dev 与 holdout 全部通过）。

## 数字解读（principle-explain-the-number）
- **高危漏洞拦截率 100%**：由确定性规则引擎全量扫描全部非噪音新增行保证，不依赖 AI 分块预算或模型可用性；holdout 集使用全新变量名与路径仍 100% 拦截。
- **AI 导致 CI 失败次数 0**：由 `evaluateGate` 函数签名与 `scripts/ci-check.ts` 结构层强制隔离，即使故障注入（超时/宕机/畸形 JSON）也返回退出码 `0`。
- **良性误报率 FPR**：受测试路径/注释/通用占位符结构特征约束；后续线上高频 `dismissed` 或合理 `waived` 样本需回流扩充评测集。
- **平均耗时**：单次含故障注入（80ms 模拟超时）；无故障常规 PR 在毫秒级完成，瓶颈仅在外部 LLM API RTT（线上建议保持 5000ms 硬超时熔断）。
