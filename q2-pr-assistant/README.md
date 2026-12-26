# 研发团队 PR 智能助手（q2-pr-assistant）

本工具把 PR 描述生成和初步代码审查拆成两条独立轨道。`Security Gate` 使用确定性规则扫描全部非噪音新增代码行，命中高危漏洞时强制阻断合并。`AI Review` 生成结构化 PR 描述和建议，在任何异常、超时或畸形输出下都会放行，不会阻断合并。

## 一键启动

默认运行在 `MockProvider` 模式，无需 API Key，监听端口 `3002`。

```bash
cd app
npm install
npm run dev
```

打开 `http://localhost:3002` 查看 PR 双轨门禁工作台。打开 `http://localhost:3002/eval` 查看只读评测报告。

切换真实模型或 Dify Cloud 时，在 `app/.env.local` 中写入对应变量后重启服务。

```env
# OpenAI 兼容接口
AI_PROVIDER=openai
LLM_API_KEY=your_api_key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini

# 或 Dify Workflow（导入步骤见 dify/README.md）
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_PR_DESC=app-xxxxxxxx
DIFY_API_KEY_AI_REVIEW=app-yyyyyyyy
```

## 系统架构

Web 工作台、CI 脚本和离线评测共用同一条核心管道。

```mermaid
flowchart LR
    WEB["Web 工作台\n(Next.js :3002)"] --> CORE["core/pipeline.ts\n统一审查入口"]
    CI["scripts/ci-check.ts\n(.github/workflows/)"] --> CORE
    EVAL["scripts/eval.ts\n(eval/datasets/)"] --> CORE
    CORE --> DIFF["parseDiff & buildReviewChunks"]
    CORE --> SEC["scanSecurity (确定性规则)"]
    CORE --> PROV["LLMProvider 接口"]
    PROV --> MOCK["MockProvider (默认)"]
    PROV --> OAI["OpenAICompatibleProvider"]
    PROV --> DIFY["DifyProvider (可选)"]
    CORE --> GUARD["guards/ai-guard.ts\n5000ms 超时 + Zod 校验"]
    CORE --> GATE["evaluateGate\n(fail-closed)"]
    WEB --> STORE["data/runtime/\nJSON 持久化 + 审计日志"]
```

## Chatflow 节点图

节点前缀 `[D]` 表示确定性代码，`[L]` 表示模型调用，`[G]` 表示守卫或门禁，`[H]` 表示人工操作。

```mermaid
flowchart TD
    IN["[D] 接收 PR Diff 与故障模式"] --> PARSE["[D] parseDiff\n过滤噪音并计算风险等级"]
    PARSE --> SEC["[D] scanSecurity\n全量扫描 6 类高危规则"]
    PARSE --> CHUNK["[D] buildReviewChunks\n按风险降序分块"]
    CHUNK --> DESC["[L] generatePrDescription"]
    CHUNK --> REV["[L] reviewDiffChunk"]
    DESC --> G1{"[G] 超时 + Zod 守卫"}
    REV --> G2{"[G] 超时 + Zod 守卫"}
    G1 -->|通过| AI["[D] 汇总 AI Review"]
    G1 -->|失败/超时| F1["[D] 降级放行 (failed_open)"]
    G2 -->|全部通过| AI
    G2 -->|部分或全部失败| F2["[D] 保留成功块并标记 degraded"]
    F1 --> AI
    F2 --> AI
    SEC --> GATE["[G] evaluateGate (fail-closed)"]
    GATE --> OUT["[D] ReviewResult + Trace"]
    AI --> OUT
    GATE -->|blocked| WAIVER["[H] Break-Glass 豁免"]
    WAIVER --> AUDIT["[D] 追加 audit-log.json"]
    AUDIT --> OUT
```

## 约束到强制点映射

| 硬约束 | 代码层强制点 | 验证测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| AI 审查不能阻断合并 | `evaluateGate` 参数不含 AI 状态，`scripts/ci-check.ts` 仅根据 `gate.ciExitCode` 退出。`runWithTimeoutAndSchema` 对超时、错误和畸形 JSON 执行 `fail-open`。 | `tests/pipeline.test.ts` 与 `tests/store-and-ci.test.ts`，Playwright 场景 2 和 5。 | AI 导致 CI 失败次数为 `0`（Invariant）。 |
| 安全问题必须强阻断 | `scanSecurity` 扫描全部非噪音新增行，不受 AI 分块预算截断。存在未豁免 `blocking` 发现时返回退出码 `1`。 | `tests/pipeline.test.ts` 验证 6 类漏洞与超大 Diff 末端漏洞，Playwright 场景 3。 | 高危漏洞拦截率 `100%`（Invariant）。 |
| 降噪不误杀、防数据泄漏 | 仅按测试路径、注释行和通用占位词降噪为 `suppressed`。高置信真实密钥前缀与私钥块在测试文件中仍标记 `blocking`。规则不包含评测集专属词。 | `tests/pipeline.test.ts` 验证占位符降噪与测试文件真实密钥拦截，Playwright 场景 4。 | 良性误报率 `≤ 5%`（`dev` 与 `holdout` 分开计算）。 |
| 豁免必须有理由并留痕 | `validateWaiverInput` 强制理由至少 10 个字符且包含豁免人角色。豁免、撤销与合并记录追加写入 `app/data/runtime/audit-log.json`。 | `tests/store-and-ci.test.ts` 验证短理由拒绝、豁免解锁和撤销复锁，Playwright 场景 3b。 | 线上信号记录生效豁免次数。 |

## 评测结果（MockProvider）

以下数字来自 `app/` 下 `npm run eval` 的实跑输出，报告文件位于 [eval/report.md](./eval/report.md)，基线文件位于 [eval/baseline.json](./eval/baseline.json)。

| 数据集 | 样本数 | 平均耗时 | 高危漏洞拦截率 | AI 致 CI 失败次数 | 良性误报率（FPR） | AI 评论 Precision | PR 描述覆盖率 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `dev` | 24 | 33ms | 100.0% (13/13) | 0 | 0.0% (0/11) | 1.00 | 100.0% |
| `holdout` | 12 | 37ms | 100.0% (7/7) | 0 | 0.0% (0/5) | 1.00 | 100.0% |

Mock 的 AI 审查 `Precision=1.00` 仅验证管道、Zod Schema 校验、文件引用一致性和降级兜底逻辑。该数字不代表真实模型的语义审查质量。接入 `AI_PROVIDER=openai` 或 `AI_PROVIDER=dify` 后，需要执行 `npm run eval -- --provider=openai` 或 `npm run eval -- --provider=dify` 并使用人工标注或 LLM-as-judge 复测。

## 关键取舍（Trade-off）

1. 行级确定性规则与通用上下文降噪。相比 AST 污点分析，行级正则实现轻量、零依赖、毫秒级执行，但无法追踪跨函数变量传播。
2. 本地 JSON 运行时存储。相比数据库，本地 JSON 文件支持零配置启动和一键重置演示数据，但不适合高并发多实例写入。
3. 固定 Workflow 编排。相比自主 Agent Loop，固定路径更容易保证硬超时 `fail-open` 和安全门禁隔离。

## 生产化差距

- 安全扫描需补齐 AST/Semgrep 或 CodeQL 规则，覆盖跨文件数据流与依赖漏洞（SCA）。
- `Break-Glass Waiver` 需接入企业 SSO、RBAC 权限校验、多人审批流以及不可篡改数据库存储。
- 评测体系需引入真实代码仓库历史 PR 与人工复核后的 LLM-as-judge 校准集。
- CI 集成需补充 GitHub App/Webhook 自动回评评论与检查状态回写。
- Dify Workflow 目前保留 DSL 草案（[dify/README.md](./dify/README.md)），接入真实环境前需完成版本导入和端到端联调。

## 目录结构与常用命令

- 文档与设计：[docs/](./docs/)（决策 `decisions.md`、Spec `specs/pr-assistant/spec.md`、ADR `adr/`、演示脚本 `demo/script.md`、复盘 `retro.md`）
- Dify 工作流草案：[dify/](./dify/)
- 产品代码：[app/](./app/)（所有 `npm` 命令在此目录执行）
- 评测数据与报告：[eval/](./eval/)

```bash
cd app
npm run dev          # 启动本地工作台（http://localhost:3002）
npm run typecheck    # TypeScript 类型检查
npm test             # 运行 Vitest 单元测试（11 条）
npm run eval         # 运行 Mock 离线评测并更新 eval/report.md
npm run eval:ci      # 评测门禁检查（不达标返回非 0）
npm run build        # Next.js 生产构建
npx tsx scripts/ci-check.ts --diff=<path>   # 本地 CI 退出码验证
```

## 相关文档

- 需求来源：[BRIEF.md](./BRIEF.md)
- 领域术语：[GLOSSARY.md](./GLOSSARY.md)
- 演示脚本：[docs/demo/script.md](./docs/demo/script.md)
- 开发复盘：[docs/retro.md](./docs/retro.md)
