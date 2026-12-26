# AI 全栈开发面试作品集（方案一：全栈交付 + 方案二：Multica 智能体）

本仓库按 **两个模块** 组织，完整呈现 5 道 AI 全栈开发面试测试题的交付成果：

- **[`plan1-fullstack-agents/`](./plan1-fullstack-agents)** — **方案一（工程级全栈交付）**：5 个独立可运行的对话式 AI 助手（`Next.js + TypeScript + Zod + Vitest + Playwright`），含代码级硬约束守卫、`dev/holdout` 评测报告、演示截图、Dify Cloud DSL 与完整 AI Native 研发对话记录。
- **[`plan2-multica-agents/`](./plan2-multica-agents)** — **方案二（公网 Multica 轻量化智能体）**：在公网 Multica 个人工作台搭建并上线的 5 个对应智能体，含全部 Prompt 配置与最终在线截图。

> 所有业务数据均已彻底脱敏（使用虚构品牌「星途智行」「星云数智平台 DataCloud」），不含任何 `.env.local` 或真实密钥。

---

## 模块一：`plan1-fullstack-agents/`（方案一 · 全栈交付）

| 题目 | 目录 | 核心硬约束与工程亮点 | 真实模型实测 | 快速入口 |
| :--- | :--- | :--- | :--- | :--- |
| **Q1** 销售会议纪要 → CRM | [`q1-sales-crm-agent/`](./plan1-fullstack-agents/q1-sales-crm-agent) | AI 只读快照 + `ChangeProposal` 状态机、原文归一化校验、字段级乐观锁 `409` | ✅ Dify + Gemini 3.5 Flash-Lite（2 项 Invariant = `0`） | [README](./plan1-fullstack-agents/q1-sales-crm-agent/README.md) · [评测](./plan1-fullstack-agents/q1-sales-crm-agent/eval/report.md) · [对话](./plan1-fullstack-agents/q1-sales-crm-agent/docs/conversation.md) |
| **Q2** 研发 PR 智能助手 | [`q2-pr-assistant/`](./plan1-fullstack-agents/q2-pr-assistant) | 双轨门禁（安全 `fail-closed` / AI `fail-open`）、Break-glass 豁免、CLI 脚本 | Mock + OpenAI | [README](./plan1-fullstack-agents/q2-pr-assistant/README.md) · [评测](./plan1-fullstack-agents/q2-pr-assistant/eval/report.md) · [对话](./plan1-fullstack-agents/q2-pr-assistant/docs/conversation.md) |
| **Q3** 运维分派 + 根因 | [`q3-ops-rca-dispatch/`](./plan1-fullstack-agents/q3-ops-rca-dispatch) | **Fast Path / Slow Path** 物理隔离、指纹去重、SSE 流式、`log_id` 白名单强校验 | Mock + OpenAI | [README](./plan1-fullstack-agents/q3-ops-rca-dispatch/README.md) · [评测](./plan1-fullstack-agents/q3-ops-rca-dispatch/eval/report.md) · [对话](./plan1-fullstack-agents/q3-ops-rca-dispatch/docs/conversation.md) |
| **Q4** 客服知识库问答 | [`q4-cs-kb-rag/`](./plan1-fullstack-agents/q4-cs-kb-rag) | 混合检索（BM25 + 语义 + RRF 仅排序）、版本过滤、三层拒答守卫 | ✅ Dify 知识库 + Gemini（误拦 `14/36 → 1/36`） | [README](./plan1-fullstack-agents/q4-cs-kb-rag/README.md) · [评测](./plan1-fullstack-agents/q4-cs-kb-rag/eval/report.md) · [对话](./plan1-fullstack-agents/q4-cs-kb-rag/docs/conversation.md) |
| **Q5** 运营内容合规检查 | [`q5-content-compliance/`](./plan1-fullstack-agents/q5-content-compliance) | 归一化 + Offset Map 反绕过、L1 规则兜底、L2 消歧（硬红线禁豁免）、FPR 看板 | ✅ Dify + Gemini 3.5 Flash-Lite（2 项 Invariant = `0`） | [README](./plan1-fullstack-agents/q5-content-compliance/README.md) · [评测](./plan1-fullstack-agents/q5-content-compliance/eval/report.md) · [对话](./plan1-fullstack-agents/q5-content-compliance/docs/conversation.md) |

---

## 模块二：`plan2-multica-agents/`（方案二 · 公网 Multica 智能体）

- **[查看 5 个智能体配置说明与在线截图 →](./plan2-multica-agents/README.md)**
- **[查看全部 5 份 Prompt 配置文件 →](./plan2-multica-agents/prompts/)**

![公网 Multica 5 个智能体在线截图](./plan2-multica-agents/screenshots/multica-agents-online.png)

---

## 本地快速启动（方案一任意题目）

```bash
cd plan1-fullstack-agents/q4-cs-kb-rag/app   # 可替换为任意题目目录
npm install
npm test
npm run eval
npm run build && npx next start -p 3004
```
