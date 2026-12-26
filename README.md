# AI 全栈开发面试作品集（5 题全栈交付 + AI Native 工作流）

本仓库汇集 **5 道 AI 全栈开发面试测试题** 的完整工程交付：每题均为独立可运行的全栈应用（`Next.js App Router + TypeScript + Zod + Vitest + Playwright`），包含**极简对话式 AI 助手界面**、**代码级硬约束守卫**、**`dev/holdout` 分离离线评测报告**、**端到端截图**、**Dify Cloud DSL** 与 **完整 AI Native 研发对话记录**。

> **零配置体验**：默认支持 `MockProvider` 开箱即用；`Q1`、`Q4`、`Q5` 已额外完成 **Dify Cloud + `Gemini 3.5 Flash-Lite`** 真实联调与实测评测。所有业务数据均已彻底脱敏（使用虚构品牌「星途智行」「星云数智平台 DataCloud」）。

## 一、5 题总览（点击目录直达）

| 题目 | 目录 | 核心硬约束与工程亮点 | 真实模型实测 | 快速入口 |
| :--- | :--- | :--- | :--- | :--- |
| **Q1** 销售会议纪要 → CRM 自动更新 | [`q1-sales-crm-agent/`](./q1-sales-crm-agent) | AI 只读快照 + `ChangeProposal` 状态机、原文归一化校验（`explicit`/`inferred`）、字段级乐观锁 `409 Conflict`、审计日志 | ✅ Dify + Gemini 3.5 Flash-Lite（2 项 Invariant = `0`） | [README](./q1-sales-crm-agent/README.md) · [Spec](./q1-sales-crm-agent/docs/specs/crm-proposal-agent/spec.md) · [评测](./q1-sales-crm-agent/eval/report.md) · [对话](./q1-sales-crm-agent/docs/conversation.md) |
| **Q2** 研发团队 PR 智能助手 | [`q2-pr-assistant/`](./q2-pr-assistant) | 双轨门禁（`Security Gate` `fail-closed` 退出码 `1` vs `AI Review` `fail-open` 退出码 `0`）、6 类 SAST 规则、Break-glass 豁免审计、CLI 脚本 | Mock + OpenAI（留有 DSL 草案） | [README](./q2-pr-assistant/README.md) · [Spec](./q2-pr-assistant/docs/specs/pr-assistant/spec.md) · [评测](./q2-pr-assistant/eval/report.md) · [对话](./q2-pr-assistant/docs/conversation.md) |
| **Q3** 运维工单智能分派 + 根因分析 | [`q3-ops-rca-dispatch/`](./q3-ops-rca-dispatch) | **Fast Path / Slow Path** 物理隔离（P0 分派不等待 AI）、告警指纹去重、SSE 流式推送、`log_id` 白名单证据强校验、无证据诚实降级 | Mock + OpenAI（留有 DSL 草案） | [README](./q3-ops-rca-dispatch/README.md) · [Spec](./q3-ops-rca-dispatch/docs/specs/ops-rca-dispatch/spec.md) · [评测](./q3-ops-rca-dispatch/eval/report.md) · [对话](./q3-ops-rca-dispatch/docs/conversation.md) |
| **Q4** 客服团队内部知识库问答工具 | [`q4-cs-kb-rag/`](./q4-cs-kb-rag) | Hybrid 检索（BM25 + 语义 + RRF，**RRF 只排序不做阈值**）、结构化编号精确查、版本过滤、三层拒答守卫（`chunkId` + 引文子串校验） | ✅ Dify 知识库 + Gemini（3 项 Invariant = `0`，误拦 `14/36 → 1/36`） | [README](./q4-cs-kb-rag/README.md) · [Spec](./q4-cs-kb-rag/docs/specs/cs-kb-rag/spec.md) · [评测](./q4-cs-kb-rag/eval/report.md) · [对话](./q4-cs-kb-rag/docs/conversation.md) |
| **Q5** 运营内容合规检查助手 | [`q5-content-compliance/`](./q5-content-compliance) | 文本归一化 + Offset Map 反绕过、L1 确定性规则兜底、L2 语义与上下文消歧（硬红线 `disambiguable=false` 禁豁免）、误报率看板 | ✅ Dify + Gemini 3.5 Flash-Lite（2 项 Invariant = `0`） | [README](./q5-content-compliance/README.md) · [Spec](./q5-content-compliance/docs/specs/content-compliance/spec.md) · [评测](./q5-content-compliance/eval/report.md) · [对话](./q5-content-compliance/docs/conversation.md) |

## 二、统一 AI Native 交付方法论

5 道题均通过同一套分阶段工作流完成，并沉淀了两道人工审批 Gate：

1. **阶段 0 准备**：初始化目录结构、`AGENTS.md`、`.gitignore`。
2. **阶段 1 需求澄清**：`grilling` 追问关键权衡 → `domain-modeling` 产出 `GLOSSARY.md` 与 `docs/adr/`。
3. **阶段 2 Spec 与原型（Gate 1）**：`to-spec` + `ai-agent-spec`（Workflow vs Agent 论证、框架对比、Chatflow 节点图、约束→强制点映射表）+ `statechart` 状态机 + `agent-eval` 评测设计 + 可点击原型。
4. **阶段 3 拆票与开发**：`to-tickets` 纵切拆票 → `TDD`（Vitest）→ `typescript-best-practices` → 双轴 `code-review`。
5. **阶段 4 测试与评测（Gate 2）**：`dev` + `holdout` 分离评测（Mock 与真实 Dify 分表报告）+ Playwright 端到端验收截图。
6. **阶段 5 文档与复盘**：`technical-writing` + `unslop` + `retro` 复盘。

## 三、开发过程中真实发现并修复的工程问题

- **防评测数据泄漏**：Q4 初始版本分词词典中误入了评测负例关键词，导致虚假 100%；在主控审核中识别后清理词典并新增独立 `holdout` 评测集，真实区分 Mock 与 LLM 能力边界。
- **真实 LLM 幻觉拦截与对齐优化（Q4）**：接入真实 Dify Cloud + `Gemini 3.5 Flash-Lite` 后，模型在未拿到 `segment_id` 时编造了不存在的 UUID，被第③层守卫 100% 拦截；随后在**不放松硬约束（3 项 Invariant 仍为 `0`）**的前提下，增加 Markdown 归一化与召回集合内重绑定，将误拦从 **`14/36` 降至 `1/36`（下降 93%）**。
- **免费层限流与采样波动观测**：如实记录了 Q1 的 `15 RPM` 限流（8/36）以及 Q5 在 Dify 上不支持 `temperature=0` 带来的 `holdout` 消歧波动，并给出耗时拆分（L1 `< 1ms` vs L2 `~2.5s`）。

## 四、本地快速启动（任意一题）

```bash
cd q4-cs-kb-rag/app   # 可替换为任意题目目录
npm install
npm test              # 运行单元测试
npm run eval          # 运行 Mock 离线评测
npm run build && npx next start -p 3004   # 启动应用（默认端口 3001~3005）
```
