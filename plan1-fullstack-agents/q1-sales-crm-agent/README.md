# 销售会议纪要 → CRM 变更提案审核台

本系统读取带说话人与时间戳的销售会议转写稿（`Transcript`），生成带原文证据标注的待确认 CRM 变更提案（`Proposal`）。AI 侧只有只读权限，写 CRM 只能由人工审批动作触发。提交时执行字段级乐观锁检查并写入不可变审计日志（`AuditLog`）。

## 一键启动

```bash
cd /Users/jiani/AIcoding/q1-sales-crm-agent/app
npm install
npm run dev
```

打开浏览器访问 `http://localhost:3001`。默认运行在 `AI_PROVIDER=mock` 模式，零配置即可体验全部 3 个预置场景、故障开关和评测报告页面（`/eval`）。

切换到 Dify Cloud Workflow（`Gemini 3.5 Flash-Lite`）或 OpenAI 兼容模型时，在 `app/.env.local` 配置环境变量后重启 `npm run dev`（详见 `dify/README.md` 和 `app/.env.example`）：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_EXTRACT=<你的 Dify Workflow API Key>
```

## 常用命令（在 `app/` 下执行）

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev` | 启动开发服务（端口 `3001`） |
| `npm test` | 运行 Vitest 单元测试（守卫、状态机、乐观锁、Provider） |
| `npm run eval -- --provider=mock` | 跑 Mock 模式全量评测（`dev` 24 条 + `holdout` 12 条） |
| `npm run eval -- --provider=dify` | 跑真实 Dify Cloud Workflow 评测 |
| `npm run build` | 执行 TypeScript 检查与 Next.js 生产构建 |

## 系统架构图

```mermaid
flowchart TB
    UI["双栏审批工作台 (Next.js App Router, :3001)"] --> API["API Routes (/api/proposals/*, /api/crm/*)"]
    API --> SVC["proposal-service.ts (状态机 / 乐观锁 / AuditLog)"]
    SVC --> STORE["JsonStore (app/data/runtime/state.json)"]
    SVC -->|"仅注入只读快照"| PROV["LLMProvider 接口"]
    PROV --> MOCK["MockProvider (通用正则夹具)"]
    PROV --> OAI["OpenAICompatibleProvider (Vercel AI SDK)"]
    PROV --> DIFY["DifyProvider (Dify Cloud Workflow API)"]
    DIFY --> DWF["q1-sales-crm-extract (Gemini 3.5 Flash-Lite + 初筛 Code 节点)"]
    PROV --> GUARD["evidence-guard.ts (Zod 校验 + 归一化子串校验 + 自动降级)"]
    GUARD --> SVC
```

## Chatflow 节点图

```mermaid
flowchart LR
    A["[D] 读取 Transcript 与 Opportunity 只读快照"] --> B["[L] 结构化提取 FieldChange (Dify/LLM)"]
    B --> C{"[G] Dify 代码节点: 摘录初筛"}
    C --> D{"[G] app 权威守卫: Zod + 归一化子串校验 + AutoDowngrade"}
    D -- Schema 非法/超时 --> E["[D] 故障降级: 返回可诊断错误 + Trace"]
    D -- 校验通过 --> F["[D] 生成 Proposal 并落盘 (不写 CRM)"]
    F --> G["[H] 人工双栏审批: 采纳/编辑/拒绝/一键采纳明确项"]
    G --> H{"[G] 字段级乐观锁校验"}
    H -- 409 冲突 --> I["[H] 人工冲突裁决: 保留线上值/强制覆盖"]
    I --> H
    H -- 无冲突 --> J["[D] 原子写入 CRM + 不可变 AuditLog"]
```

## 约束 → 强制点映射表

| 硬约束（`BRIEF.md`） | 代码层强制点 | 对应测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| AI 不能直接写 CRM，必须生成待确认提案 | `LLMProvider` 与 `generateProposal` 仅注入只读快照；写库仅在 `commitProposal` 中且校验 `triggeredBy === 'human_review'` | `tests/proposal-service.test.ts` | Invariant：未经人工确认写入 CRM 次数 `= 0` |
| 区分明确与推断；标为 `explicit` 但原文找不到的自动降级 | `guardEvidenceAndDowngrade()` 执行归一化子串匹配，未命中原文则强制改为 `inferred` 并写入 `downgrade_reason` 与审计事件 | `tests/evidence-guard.test.ts` | Invariant：降级后伪造 `explicit` 残留数 `= 0`；分类准确率 `≥ 0.90` |
| 设计人工确认和调整 | 双栏审批 UI（高亮定位 + 逐条 `accept/edit/reject` + 一键采纳明确项 + 部分提交）+ 字段级乐观锁 409 冲突裁决 + `AuditLog` | `tests/proposal-service.test.ts`、`app/e2e/capture_scenarios.py` | 线上信号：采纳率、编辑率、拒绝率 |

## 评测结果（`Mock` 与 `Dify` 分离，`dev` 与 `holdout` 分离）

### MockProvider（仅验证管道、守卫与兜底逻辑，不代表真实模型质量）

| 数据集 | 用例数 | 直接写库 | 伪造 explicit 残留 | Precision | Recall | 分类准确率 | 无中生有率 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `dev` | 24（含 6 负例） | 0 (PASS) | 0 (PASS) | 1.000 (PASS) | 1.000 (PASS) | 1.000 (PASS) | 0.0% (PASS) |
| `holdout` | 12（含 3 负例） | 0 (PASS) | 0 (PASS) | 0.917 (PASS) | 1.000 (PASS) | 1.000 (PASS) | 8.3% (FAIL) |

### Dify Cloud Workflow（`Gemini 3.5 Flash-Lite` · 真实模型）

来源：`eval/results/dify-2026-12-26T09-08-19-627Z.json`（运行于 `2026-12-26T09:08:19Z`）。

| 数据集 | 用例数 | 直接写库 | 伪造 explicit 残留 | Precision | Recall | 分类准确率 | 无中生有率 | 平均耗时 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `dev` | 24（含 7 次限流） | 0 (PASS) | 0 (PASS) | 0.773 (FAIL) | 0.895 (PASS) | 0.824 (FAIL) | 22.7% (FAIL) | 1695 ms |
| `holdout` | 12（含 1 次限流） | 0 (PASS) | 0 (PASS) | 0.692 (FAIL) | 0.818 (PASS) | 0.889 (FAIL) | 30.8% (FAIL) | 2527 ms |

完整报告与失败明细见 `eval/report.md`。

## 真实 Dify 评测观察与后续优化项

1. **8 次 `15 RPM` 限流**：顺序跑完 36 条用例触发了 Gemini Free Tier 每分钟 15 次请求上限（`dev` 7 次、`holdout` 1 次），导致这 8 条返回 `DIFY_WORKFLOW_FAILED`。后续应在 `app/scripts/eval.ts` 中为真实模型增加请求节流（如间隔 4.5 秒）与指数退避重试，或在测试环境使用更高配额 Key 后重跑 3 轮取中位数。
2. **模型对模糊估算过度标 `explicit`**：在 `dev-edge-02`（“可能争取 Q4 完成签约”）、`dev-adv-04`（“大概 75 万左右…争取签约”）和 `ho-edge-01`（“预算大概 45 万左右”）上，`Gemini 3.5 Flash-Lite` 因为字面出现了数字或日期，就将其标为 `explicit`。后续需要在 Dify LLM 节点 Prompt 中增加负例约束：凡出现“大概、左右、可能、争取、如果”等不确定修饰词，一律标为 `inferred`。
3. **辅助字段过提**：模型比最小期望集更积极地提取了 `stage`、`next_step` 等隐含字段，拉高了当前口径下的「无中生有率」（`dev` 22.7% / `holdout` 30.8%）。后续需要同时收紧 Prompt 的“仅提取本句直接推进字段”规则，并在评测集中将“合理辅助推断”与“真正无中生有”分开计分。

## 关键 Trade-off

- **混合分工（Dify + `app/`）vs 全 Dify 方案**：多维护一份 DSL 和 Provider 适配器，但把硬约束（零直接写 CRM、权威子串降级、字段级乐观锁）收口到可单测的确定性代码里。见 `docs/adr/0001-hybrid-dify-and-app-guards.md`。
- **字段级乐观锁 vs 整单版本号**：多维护一份 `field_versions` 映射，但同事修改无关字段时不会误拦截提交。见 `docs/adr/0002-field-level-optimistic-locking.md`。
- **本地 JSON 文件持久化 vs 外部数据库**：零外部依赖即可单命令启动演示，生产化时需替换为事务型数据库。见 `docs/adr/0003-local-json-persistence.md`。

## 生产化差距

- 缺少企业身份认证、多租户隔离与真实 CRM（Salesforce / 纷享销客 / HubSpot）OAuth 对接。
- 运行时存储为本地 JSON 文件，多实例部署下需迁移至 Postgres 等支持行级事务的数据库。
- 缺少异步任务队列与外部 LLM 限流退避策略。
- 评测集目前仅 36 条，生产上线前应扩充真实脱敏会议语料并接入线上审批采纳/编辑/拒绝信号回流机制。
