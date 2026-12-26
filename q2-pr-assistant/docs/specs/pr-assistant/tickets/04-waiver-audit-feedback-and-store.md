# 04: Break-Glass 豁免、审计日志、评论反馈与本地持久化

**What to build:** 实现 PR 级与单条 Finding 级 **Break-Glass Waiver**（必填 ≥ 10 字理由与豁免人角色）、撤销复锁、追加式不可变审计日志、AI 评论采纳/无用反馈信号聚合、5 个预置演示场景夹具与本地 JSON 持久化（含一键重置）。

**Blocked by:** 02-security-gate-and-denoising, 03-providers-guards-and-fault-injection

**Status:** done

- [ ] 理由少于 10 字或缺少豁免人角色时拒绝创建豁免。
- [ ] 覆盖全部 `blocking` 发现后状态变为 `waived`，撤销任一关键豁免后立即退回 `blocked`。
- [ ] 每次豁免、撤销与评论反馈均持久化至 `app/data/runtime/`。
- [ ] 预置场景完整覆盖 `BRIEF.md` 中 5 个演示场景。
- [ ] Vitest 单测验证状态机转换与审计日志追加语义。
