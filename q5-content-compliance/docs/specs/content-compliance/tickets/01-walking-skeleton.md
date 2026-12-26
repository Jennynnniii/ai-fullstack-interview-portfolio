# 01: Walking Skeleton（端到端骨架）

**What to build:** 打通端到端最小可运行骨架：定义领域类型与 Zod schema、统一 `LLMProvider` 接口与零配置 `MockProvider`、`POST /api/check` 路由、`app/scripts/eval.ts` 空跑骨架，以及 Vitest 冒烟测试。

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] `npm test` 通过
- [ ] `npm run eval` 能空跑并输出占位 JSON/报告
- [ ] `POST /api/check` 返回符合 Zod 契约的 `CheckResult` 与 `CheckTrace`
