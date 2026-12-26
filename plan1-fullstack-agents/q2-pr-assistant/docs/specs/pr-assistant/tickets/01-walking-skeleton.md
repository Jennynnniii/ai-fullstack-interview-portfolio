# 01: Walking Skeleton（端到端最小闭环）

**What to build:** 打通“输入统一 Diff → 解析过滤 → 安全扫描 → MockProvider 生成 PR 描述与建议 → 门禁判定 → CI 脚本退出码 → 最小评测空跑”的完整垂直链路，并提供最小 API 与页面路由。

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] `parseDiff` 能解析 unified diff、提取新增行与行号、过滤 lockfile/构建产物/二进制文件。
- [ ] `runReviewPipeline` 串联核心步骤并产出含 `Trace` 的完整 `ReviewResult`。
- [ ] `scripts/ci-check.ts` 复用核心管道并输出真实退出码（`0`/`1`）。
- [ ] `scripts/eval.ts` 可通过 `npm run eval` 空跑并读取 `../eval/datasets/`。
- [ ] Vitest 单测覆盖端到端最小闭环并通过。
