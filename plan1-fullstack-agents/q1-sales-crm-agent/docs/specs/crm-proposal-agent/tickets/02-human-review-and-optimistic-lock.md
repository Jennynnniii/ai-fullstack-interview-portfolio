# 02: 人工审批状态机、字段级乐观锁与审计日志

**What to build:** 完成 `Proposal` 与 `FieldChange` 完整审批状态机：逐条 `accept / edit / reject`、一键采纳所有明确项、部分提交（未裁决项标为 `skipped`）、字段级乐观锁冲突检测（`409 Conflict` 返回基准值 / 线上值 / 建议值）、人工冲突裁决（`keep_live / force_overwrite`）、不可变 `AuditLog`、以及供场景 3 使用的 `POST /api/crm/simulate-concurrent-edit`。

**Blocked by:** 01-walking-skeleton

**Status:** ready-for-agent

- [ ] 缺失 `triggeredBy: 'human_review'` 的提交请求被拒绝（403）
- [ ] 修改无关字段时不触发乐观锁冲突；修改同一待写入字段时返回 409 并附带三方对比
- [ ] 人工选择 `keep_live` 或 `force_overwrite` 后可成功提交并记录完整 `AuditLog`
- [ ] 单测覆盖全部状态转换与冲突路径
