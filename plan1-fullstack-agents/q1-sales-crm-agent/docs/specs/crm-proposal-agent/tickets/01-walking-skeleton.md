# 01: Walking Skeleton（端到端最小闭环与评测空跑）

**What to build:** 初始化独立的 Next.js (App Router) + TypeScript + Tailwind + Zod + Vitest 项目于 `app/`（端口 `3001`）。建立核心领域 Schema、只读商机快照与本地 JSON 持久化（`app/data/runtime/`）、`LLMProvider` 接口与通用规则 `MockProvider`（严禁任何评测用例 ID 或专属实体硬编码）、确定性归一化子串校验与 `AutoDowngrade` 守卫、`POST /api/proposals/generate`、`GET /api/scenarios`、最小 `/` 页面以及 `app/scripts/eval.ts` 空跑骨架。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `cd app && npm test` 运行 Vitest 通过，覆盖归一化子串校验、`AutoDowngrade` 与零写 CRM 不变量
- [ ] `POST /api/proposals/generate` 返回合规 `Proposal` 且不改变 `Opportunity` 字段或版本号
- [ ] `npm run eval` 能在 Mock 模式下空跑并输出报告路径
- [ ] `npm run build` 构建通过
