# 05: 三栏指挥台 UI、反馈闭环与评测只读页

**What to build:** 按 Variant A（经典三栏 SRE 指挥台）使用 Next.js + Tailwind 实现前端界面，包含顶部 4 场景一键触发、AI 故障注入开关、实时 P95 徽章与重置按钮；左侧工单队列；中间 Fast Path 分派卡、RCA 假设、证据标签、调试 Trace 折叠面板、转派与有用/无用反馈、手动重跑；右侧降噪日志窗口（点击 `log_id` 高亮联动）；以及 `/eval` 只读评测报告页。

**Blocked by:** 04: Providers、Slow Path 防抖调度、SSE 与 Dify 草案

**Status:** done

- [ ] 支持点击 4 个预置演示场景一键触发并实时通过 SSE 更新 RCA 结果
- [ ] 点击根因假设上的 `log_id` 标签可高亮定位到右侧日志窗口对应行
- [ ] 被剔除的无效引用与“证据不足”降级状态有清晰视觉区分
- [ ] 转派团队与“有用/无用”反馈持久化并更新顶部统计指标
- [ ] `/eval` 页面可只读查看最新 `eval/report.md`
