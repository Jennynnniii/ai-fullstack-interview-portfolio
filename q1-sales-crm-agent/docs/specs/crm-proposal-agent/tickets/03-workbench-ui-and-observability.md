# 03: 双栏证据联动工作台 UI、故障开关与可观测面板

**What to build:** 按 Gate 1 确认的 Variant A 与 `frontend-design` 规范构建完整前端：顶部 3 个预置场景切换与一键重置、左栏 `Transcript`（点击证据高亮并滚动定位）、右栏 `FieldChange` Diff 卡片（徽章、置信度、降级原因、编辑弹窗、逐条裁决、一键采纳明确项、冲突裁决面板）、故障开关（模拟超时/宕机/伪造 explicit 摘录）、Trace 与 `AuditLog` 抽屉、只读 `/eval` 报告页面。

**Blocked by:** 02-human-review-and-optimistic-lock

**Status:** ready-for-agent

- [ ] 点击任意 `FieldChange` 证据可高亮定位左侧对应转写片段
- [ ] 3 个预置场景均可在 UI 一键切换并完整走通生成、审批、并发冲突拦截与提交
- [ ] 故障开关触发伪造 explicit 摘录时，界面明确显示 `已自动降级` 与原因
- [ ] Trace 与 `AuditLog` 面板可读，`/eval` 页面正常展示最新报告
