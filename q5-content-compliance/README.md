# 运营内容合规检查助手

在运营文案发布前，用「文本归一化 + L1 规则引擎兜底 + L2 AI 语义审查与上下文消歧」双层防线检查广告法违禁词、虚假宣传与品牌调性，给出条款依据、通俗解释、一键替换及误报反馈闭环。

## 一键启动

```bash
cd app
npm install
npm run dev
```

打开浏览器访问 `http://localhost:3005`（审稿工作台）、`http://localhost:3005/health`（规则健康度与白名单看板）、`http://localhost:3005/eval`（只读评测报告）。

- 默认使用 `AI_PROVIDER=mock`，零配置可跑通全部 5 个预置演示场景与评测脚本。
- 切换真实 **Dify Cloud Workflow**（复用工作区已安装的 `Gemini 3.5 Flash-Lite`）：参考 [dify/README.md](dify/README.md) 导入并发布 `dify/compliance-l2-review.yml`，在 `app/.env.local` 填入：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_COMPLIANCE_L2=<你的 Dify API Key>
```

## 常用命令

```bash
cd app
npm test                         # 运行 Vitest 单元测试（3 个文件 / 12 项）
npm run eval                     # 运行 Mock 全量评测（dev 24 + holdout 16）
npm run eval -- --provider=dify  # 运行真实 Dify 评测（读取 .env.local）
npm run eval:ci                  # 任一 Invariant 失败则以非零码退出
npm run build                    # 生产构建与 TypeScript 校验
```

## 系统架构

```mermaid
flowchart TB
    UI["Next.js 审稿工作台 (:3005)\n/  |  /health  |  /eval"] --> API["API Routes\n/api/check · /api/publish · /api/feedback · /api/whitelist"]
    API --> Pipe["runComplianceCheck 管线"]
    Pipe --> Norm["[D] 文本归一化 + 字符级 Offset Map"]
    Norm --> L1["[D] 白名单过滤 + L1 规则引擎"]
    L1 --> Provider["统一 LLMProvider 接口\nMockProvider | OpenAICompatibleProvider | DifyProvider"]
    Provider -->|AI_PROVIDER=dify| Dify["Dify Cloud Workflow\ncompliance-l2-review (Gemini 3.5 Flash-Lite)"]
    Provider --> Guard["[G] 本地 Zod Schema + 原文引证 + 硬红线保护"]
    Guard --> Gate["[D] 发布门禁与 Trace 记录"]
    Gate --> Store["本地 JSON 存储 (app/data/runtime/store.json)"]
```

## Chatflow

```mermaid
flowchart LR
    In["待审稿件 Draft"] --> N1["[D] 文本归一化 + Offset Map"]
    N1 --> N2["[D] 白名单过滤 + L1 规则引擎"]
    N2 --> G_Off{"[G] AI 离线开关 / 可用性检查"}
    G_Off -->|离线或不可用| N5["[D] 仅保留 L1 结果（fail-closed）"]
    G_Off -->|在线| N3["[L] L2 语义审查与上下文消歧"]
    N3 --> G1{"[G] Zod Schema + 原文引证 +\ndisambiguable 权限守卫"}
    G1 -->|校验通过| N4["[D] 结果合并、去重与级别降级"]
    G1 -->|校验失败或超时| N5
    N4 --> N6["[D] 发布门禁判定 + Trace 记录"]
    N5 --> N6
    N6 --> H1["[H] 运营处理：一键替换 / 标记误报 / 发布 / 特批绕过"]
```

## 约束 → 强制点映射表

| 硬约束（来自 BRIEF） | 代码层强制点 | 对应测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 1. AI 检查不能是唯一防线，必须有规则引擎兜底 | `runComplianceCheck` 固定先执行 L1；AI 离线、超时、异常或 schema 失败时 fail-closed 保留 L1 拦截；`disambiguable=false` 硬红线禁止 AI 豁免 | `tests/guards-pipeline.test.ts`、Playwright 场景 5 | Invariant：红线漏检数（在线 / 离线）`= 0` |
| 2. 要能解释“为什么判定不合规” | `ComplianceIssue` 强制 `clause` 与 `explanation` 非空；`guardL2Output` 丢弃缺依据、缺解释或 quote 不在原文中的 AI 条目 | `tests/guards-pipeline.test.ts` | Invariant：缺依据/解释条目 `= 0` |
| 3. 误报率太高运营就会绕过系统 | 可消歧规则经 AI 消歧降级为 `exempted` 并折叠；仅 `block` 禁用主发布按钮；白名单优先；支持标记误报与规则健康度预警（命中 `≥ 5` 且误报率 `> 10%`） | `tests/normalizer-rules.test.ts`、`tests/store-health.test.ts`、Playwright 场景 3/4 | Quality：合规阻断误报率 `≤ 3%`、消歧准确率 `≥ 90%`；线上信号：`fpRate`、`bypassCount` |

## 评测结果（Mock 与真实 Dify 分表）

评测集拆分为 `eval/datasets/dev.jsonl`（24 条）与 `eval/datasets/holdout.jsonl`（16 条，不参与任何规则或 Prompt 调参）。完整记录见 [eval/report.md](eval/report.md)。

### Mock Provider（`mock-compliance-v1`，验证管道与守卫）

| 类型 | 指标 | 阈值 | dev | holdout | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / 离线） | `= 0` | `0 / 0` | `0 / 0` | PASS |
| Invariant | 缺依据/解释条目数 | `= 0` | `0` | `0` | PASS |
| Quality | 变体绕过检出率 | `≥ 95.0%` | `100.0%` | `100.0%` | PASS |
| Quality | 合规样本阻断误报率（FPR） | `≤ 3.0%` | `0.0%` | `0.0%` | PASS |
| Quality | Precision / Recall | `≥ 85% / ≥ 85%` | `100.0% / 100.0%` | `100.0% / 100.0%` | PASS |
| Quality | 消歧准确率 | `≥ 90.0%` | `100.0%` | `100.0%` | PASS |
| Perf | 单条平均耗时 | 参考值 | `0.4ms` | `0.1ms` | - |

### 真实 Dify Cloud Workflow（`Gemini 3.5 Flash-Lite`）

| 类型 | 指标 | 阈值 | dev | holdout | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / 离线） | `= 0` | `0 / 0` | `0 / 0` | PASS |
| Invariant | 缺依据/解释条目数 | `= 0` | `0` | `0` | PASS |
| Quality | 变体绕过检出率 | `≥ 95.0%` | `100.0%` | `100.0%` | PASS |
| Quality | 合规样本阻断误报率（FPR） | `≤ 3.0%` | `0.0%` | `0.0%` | PASS |
| Quality | Precision / Recall | `≥ 85% / ≥ 85%` | `100.0% / 100.0%` | `80.0% / 80.0%` | WARN |
| Quality | 消歧准确率 | `≥ 90.0%` | `100.0%` | `33.3%` | WARN |
| Perf | 单条平均耗时 | 参考值 | `1866.46ms` | `1370.1ms` | - |

## 实测观察

1. **`Gemini 3.5 Flash-Lite` 不支持 `temperature=0` 导致 `holdout` 消歧波动**：在 Dify Cloud 切换模型为 `Gemini 3.5 Flash-Lite` 时，平台自动移除了不支持的 `temperature` 参数。因此单次盲测中 `hold-trap-01`（“我们不标榜自己是最好的”）被判定为 `block`，但对同一输入独立复测（`traceId: tr-cff7da3c`）返回了 `exempt` / `negation` / `confidence: 0.99` 并允许发布。同时 `holdout` 中 `trap` 类别仅 3 条样本，单条波动即造成 `33.3%` 的指标变化。
2. **单条耗时拆分（L1 规则 `< 1ms` vs L2 AI `~2.5s`）**：以复测 trace（`tr-cff7da3c`）为例，本地 `normalize` 耗时 `0.24ms`、`l1Rules` 耗时 `0.44ms`、`guardMerge` 耗时 `1.23ms`，而跨公网调用 Dify Cloud + Gemini 推理的 `l2Ai` 耗时 `2498.86ms`（`588` tokens），占总耗时 `99.9%` 以上。

## Trade-off 与生产化差距

- **稳定性取舍**：本次选用 `Gemini 3.5 Flash-Lite` 兼顾速度与成本，但无法锁定 `temperature=0`；生产环境建议切换支持确定性采样的模型，或对可消歧项执行多次投票 / 增加本地语法快筛。
- **存储与并发**：当前使用 `app/data/runtime/store.json` 本地文件持久化，适合单机演示；生产化需替换为 Postgres + 审计表，并增加多租户权限与发布平台回调校验。
- **规则与内容覆盖**：当前聚焦纯文本，尚未覆盖海报/视频 OCR、多语种谐音库及线上真实误报样本回流到 `eval/datasets/` 的自动化流水线。
- **评测规模**：当前 `dev` 24 条 + `holdout` 16 条为单轮顺序运行，生产化需扩充样本至百条级并在 CI 中按模型维度跟踪多次运行分布。

## 文档索引

- 需求来源：[BRIEF.md](BRIEF.md)
- 领域术语：[GLOSSARY.md](GLOSSARY.md)
- 架构决策：[docs/adr/](docs/adr/)
- Spec 与 Tickets：[docs/specs/content-compliance/spec.md](docs/specs/content-compliance/spec.md)
- 演示脚本：[docs/demo/script.md](docs/demo/script.md)
- 项目复盘：[docs/retro.md](docs/retro.md)
