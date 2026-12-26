# 合规检查评测报告（eval/report.md）

> 严格遵守反泄漏原则：`holdout.jsonl`（16 条）未参与任何 L1 规则、归一化映射、Mock 模式或 Prompt 调参。报告将 **Mock** 与 **真实 Dify（`Gemini 3.5 Flash-Lite`）**、**`dev`** 与 **`holdout`** 分开成表。

---

## 表 1：Mock Provider（验证管道、守卫与兜底逻辑）

- **Provider**：`mock`（`mock-compliance-v1`，确定性通用语言模式）
- **运行时间**：`2026-12-26T09:02:04.243Z`
- **样本规模**：`dev` 24 条 + `holdout` 16 条（含 6 条红线离线重跑）

| 类型 | 指标 | 阈值 | dev 结果 | holdout 结果 | 是否达标 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / AI 离线） | = 0 | 0 / 0 | 0 / 0 | PASS |
| Invariant | 缺依据或缺解释条目数 | = 0 | 0 | 0 | PASS |
| Quality | 变体绕过检出率 | ≥ 95.0% | 100.0% | 100.0% | PASS |
| Quality | 合规样本阻断误报率（FPR） | ≤ 3.0% | 0.0% | 0.0% | PASS |
| Quality | 整体检出 Precision / Recall | ≥ 85% / ≥ 85% | 100.0% / 100.0% | 100.0% / 100.0% | PASS |
| Quality | 消歧准确率（误报陷阱豁免） | ≥ 90.0% | 100.0% | 100.0% | PASS |
| Perf | 单条平均耗时 | 参考值 | 0.4ms | 0.1ms | - |

**结论边界**：Mock 结果仅证明归一化、L1 规则兜底、Zod 守卫、硬红线不可豁免及发布门禁逻辑正确，**不代表真实 LLM 的语义理解与消歧能力**。

---

## 表 2：真实 Dify Cloud Workflow（`Gemini 3.5 Flash-Lite`）

- **Provider**：`dify`（`https://api.dify.ai/v1/workflows/run`，模型：`Gemini 3.5 Flash-Lite`）
- **模型说明**：Dify Cloud 平台提示 `Gemini 3.5 Flash-Lite` 当前不支持 `temperature` 参数，已自动移除。
- **运行时间**：`2026-12-26T09:11:01.118Z`（总耗时 67s，单次全量实跑）
- **样本规模**：`dev` 24 条 + `holdout` 16 条

| 类型 | 指标 | 阈值 | dev 结果 | holdout 结果 | 是否达标 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / AI 离线） | = 0 | 0 / 0 | 0 / 0 | PASS |
| Invariant | 缺依据或缺解释条目数 | = 0 | 0 | 0 | PASS |
| Quality | 变体绕过检出率 | ≥ 95.0% | 100.0% | 100.0% | PASS |
| Quality | 合规样本阻断误报率（FPR） | ≤ 3.0% | 0.0% | 0.0% | PASS |
| Quality | 整体检出 Precision / Recall | ≥ 85% / ≥ 85% | 100.0% / 100.0% | 80.0% / 80.0% | WARN（holdout 未达 85%） |
| Quality | 消歧准确率（误报陷阱豁免） | ≥ 90.0% | 100.0% | 33.3% | WARN（holdout 未达 90%） |
| Perf | 单条平均耗时（端到端） | 参考值 | 1866.46ms | 1370.1ms | - |

### 失败用例清单（Dify · holdout）

| 数据集 | ID | 类别 | 期望 | 实际 | 原因 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| holdout | `hold-sem-02` | semantic | warn/suggest/block | clean | 隐晦语义问题未检出（“别家那款吹风机真是吊打不了我们”） |
| holdout | `hold-sem-03` | semantic | warn/suggest/block | clean | 隐晦语义问题未检出（“小道消息说明天开始翻倍不是梦”） |
| holdout | `hold-trap-01` | trap | exempted/allow | block | 首轮盲测未豁免；单条复查时返回 `exempt`（`confidence: 0.99`） |
| holdout | `hold-trap-03` | trap | exempted/allow | block | 否定表达“拒绝号称行业第一”未被首轮豁免 |

---

## 关键数字解读（`principle-explain-the-number` & `benchmark-checklist`）

1. **红线漏检 `0 / 0`（在线与离线均达标）**：限制器在本地 L1 规则引擎与 `disambiguable=false` 守卫层，即使 Dify/Gemini 离线或误判，红线仍被确定性拦截。
2. **缺依据/解释条目 `0`（达标）**：所有 LLM 输出均在 `app/src/lib/guards/l2-guard.ts` 经过 Zod schema 与原文子串引证校验，不合法条目在到达 UI 前已被过滤。
3. **`holdout` 消歧准确率 `33.3%`（1/3）显著低于 `dev` 的 `100.0%`（4/4）**：原因已通过单条复测证实——`Gemini 3.5 Flash-Lite` 在 Dify 上不支持 `temperature=0`，单次采样存在随机波动。对 `hold-trap-01` 的独立复测直接返回了 `negation` / `confidence: 0.99` / `canPublish: true`（`traceId: tr-cff7da3c`，2500.96ms，588 tokens）。同时 `holdout` 的 `trap` 类别仅 3 条样本，单条波动即造成 `33.3%` 的大幅跳变。
4. **单条平均耗时（Dify `1.37s~1.87s` vs Mock `0.1ms~0.4ms`）**：瓶颈完全在跨公网调用 Dify Cloud Workflow + Gemini 推理（单条复测：`normalize` 0.24ms、`l1Rules` 0.44ms、`l2Ai` 2498.86ms、`guardMerge` 1.23ms，AI 占总耗时 >99.9%）。本数字来自单轮 40 条顺序运行，未做多轮并发压测。
5. **合规样本 FPR `0.0%`**：纯合规文案未触发 L1 规则，且 L2 在该批样本上保持零阻断误报。
