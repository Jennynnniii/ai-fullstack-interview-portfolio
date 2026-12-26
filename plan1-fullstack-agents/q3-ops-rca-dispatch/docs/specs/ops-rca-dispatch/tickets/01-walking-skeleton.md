# 01: Walking Skeleton（端到端最小骨架）

**What to build:** 初始化独立 Next.js + TypeScript + Tailwind + Zod + Vitest 项目（端口 `3003`），端到端打通一条最小可验证链路：接收一条 P0 告警，经 Fast Path 建单返回 `dispatch_ms`，运行 `MockProvider` 与最简证据校验，并在 `eval.ts` 空跑中验证工具链可用。

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] `app/` 可执行 `npm test`、`npm run eval`、`npm run build` 且退出码为 0
- [ ] `POST /api/alerts` 返回 `201` 且包含 `incident` 与 `dispatch_ms`
- [ ] `GET /api/incidents` 可查询到刚创建的工单
- [ ] 本地 JSON 持久化写入 `app/data/runtime/state.json`（已被 `.gitignore` 忽略）
