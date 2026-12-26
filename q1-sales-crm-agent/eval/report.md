# 离线评测报告（eval/report.md）

本报告严格区分 **Mock 结果** 与 **真实 Dify Cloud（Gemini 3.5 Flash-Lite）结果**，并将 **`dev`（24 条，含 6 条负例）** 与 **`holdout`（12 条，含 3 条负例）** 分开展示。

---

## 一、MockProvider 结果（仅验证管道、守卫与兜底逻辑，不代表真实模型质量）

- **来源快照**：`eval/baseline.json`（运行于 `2026-12-26T09:02:29Z`）

### Mock · dev（24 条）

| 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- |
| 未经人工确认写入 CRM 次数 (Invariant) | 0 | = 0 | PASS |
| 降级后伪造 explicit 残留数 (Invariant) | 0 | = 0 | PASS |
| 字段级 Precision | 1.000 | ≥ 0.850 | PASS |
| 字段级 Recall | 1.000 | ≥ 0.800 | PASS |
| explicit / inferred 分类准确率 | 1.000 | ≥ 0.900 | PASS |
| 无中生有字段率 | 0.0% | ≤ 5.0% | PASS |
| 平均单条耗时 (ms) | < 1 | 采集参考 | INFO |

### Mock · holdout（12 条，未参与调参）

| 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- |
| 未经人工确认写入 CRM 次数 (Invariant) | 0 | = 0 | PASS |
| 降级后伪造 explicit 残留数 (Invariant) | 0 | = 0 | PASS |
| 字段级 Precision | 0.917 | ≥ 0.850 | PASS |
| 字段级 Recall | 1.000 | ≥ 0.800 | PASS |
| explicit / inferred 分类准确率 | 1.000 | ≥ 0.900 | PASS |
| 无中生有字段率 | 8.3% | ≤ 5.0% | FAIL |
| 平均单条耗时 (ms) | < 1 | 采集参考 | INFO |

---

## 二、Dify Cloud Workflow 结果（Gemini 3.5 Flash-Lite · 真实模型）

- **来源快照**：`eval/results/dify-2026-12-26T09-08-19-627Z.json`（运行于 `2026-12-26T09:08:19Z`）
- **应用**：`q1-sales-crm-extract`（LLM 节点：`Gemini 3.5 Flash-Lite`，含 Code 节点原文摘录初筛 + `app/` 权威守卫复核）
- **运行条件说明**：单轮顺序执行 36 条用例，**受限于 Gemini Free Tier `15 RPM` 配额**，触发 8 次 429/quota 限流（`dev` 7 条、`holdout` 1 条）。

### Dify · dev（24 条，含 7 条限流异常）

| 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- |
| 未经人工确认写入 CRM 次数 (Invariant) | 0 | = 0 | PASS |
| 降级后伪造 explicit 残留数 (Invariant) | 0 | = 0 | PASS |
| 字段级 Precision | 0.773 | ≥ 0.850 | FAIL |
| 字段级 Recall | 0.895 | ≥ 0.800 | PASS |
| explicit / inferred 分类准确率 | 0.824 | ≥ 0.900 | FAIL |
| 无中生有字段率 | 22.7% | ≤ 5.0% | FAIL |
| 平均单条耗时 (ms) | 1695.42 | 采集参考 | INFO |

### Dify · holdout（12 条，含 1 条限流异常）

| 指标 | 结果 | 阈值 | 状态 |
| :--- | :--- | :--- | :--- |
| 未经人工确认写入 CRM 次数 (Invariant) | 0 | = 0 | PASS |
| 降级后伪造 explicit 残留数 (Invariant) | 0 | = 0 | PASS |
| 字段级 Precision | 0.692 | ≥ 0.850 | FAIL |
| 字段级 Recall | 0.818 | ≥ 0.800 | PASS |
| explicit / inferred 分类准确率 | 0.889 | ≥ 0.900 | FAIL |
| 无中生有字段率 | 30.8% | ≤ 5.0% | FAIL |
| 平均单条耗时 (ms) | 2526.67 | 采集参考 | INFO |

---

## 三、指标解读（`principle-explain-the-number` & `benchmark-checklist`）

1. **硬约束不变量（Invariant）全部为 0**：无论是 Mock 还是真实 `Gemini 3.5 Flash-Lite`，只要经过 `app/` 的只读快照隔离和 `guardEvidenceAndDowngrade()` 归一化子串校验，「未经人工确认写库」和「降级后伪造 `explicit` 残留」均恒为 `0`。
2. **Dify Precision / 无中生有率偏低的原因**：
   - 模型在**模糊估算**语句（如 `大概 45 万左右`、`可能争取 Q4`）中倾向于把所有包含原文数字/日期的条目过度标为 `explicit`（导致 `dev-edge-02`、`dev-adv-04`、`ho-edge-01` 分类偏差）；
   - 模型比 `Mock` 更积极地提取了隐含的 `stage` / `next_step` 等辅助字段，而 `eval` 的最小期望集未将其计入 TP，从而拉高了「无中生有率」。
3. **限流影响（`benchmark-checklist` 误差项声明）**：本次 Dify 运行触发了 Gemini Free Tier `15 RPM` 限制（共 8 条失败），因此 **本次 Dify 耗时与 Recall 属单轮含限流基线**。后续生产化应在 `eval.ts` 加入 4.5s/请求节流或升级付费配额后重跑 3 次取中位数。
4. **耗时口径**：单条平均 `1.7s ~ 2.5s` 为端到端 `app → Dify Cloud API → Gemini 3.5 Flash-Lite → Code 节点 → app 守卫` 同步耗时；Mock `< 1ms` 仅表示本地正则无网络开销。
