# 06: 独立评测集（dev + holdout）与 Eval Runner

**What to build:** 创建严格隔离的 `eval/datasets/dev.jsonl`（20 条，含 5 条负例 = 25%）和 `eval/datasets/holdout.jsonl`（12 条，含 4 条负例 = 33%），完善 `app/scripts/eval.ts` 与 `eval:ci` 脚本，复用产品代码公共入口跑全量评测，输出 `eval/results/<ts>.json`、`eval/report.md`（`dev` 与 `holdout` 分表）与 `eval/baseline.json`。

**Blocked by:** 04: Providers、Slow Path 防抖调度、SSE 与 Dify 草案

**Status:** done

- [ ] `dev` 与 `holdout` 评测集服务名/日志 ID/场景互不重叠，负例占比均 ≥ 25%
- [ ] `npm run eval` 支持 `--provider=mock|openai|dify` 并输出完整 Markdown 报告
- [ ] 报告将 `dev` 与 `holdout` 分表展示，包含两个 Invariant 指标与全部 Quality 指标
- [ ] `npm run eval:ci` 在 Invariant 失败或 Quality 退化超容差时返回非零退出码
