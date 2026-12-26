# 03: 日志降噪器与证据白名单校验器

**What to build:** 实现内置模拟日志库、纯通用规则日志降噪器（时间窗 + 1 跳上下游拓扑 + ERROR/WARN 锚点前后 ±3 行上下文 + 80 行截断上限）和确定性证据白名单校验器（剔除幻觉 `log_id`，无有效证据强降级为 `insufficient_evidence` 且置信度硬锁为 `low`）。严禁按用例 ID 或评测专属词硬编码。

**Blocked by:** 01: Walking Skeleton

**Status:** done

- [ ] 降噪器准确筛选 `[alert_ts - 5min, alert_ts + 1min]` 与 1 跳上下游依赖服务日志
- [ ] 以 `ERROR`/`WARN` 为锚点保留前后 ±3 行上下文，超过 80 行时截断并返回统计
- [ ] 证据校验器精准剔除不在本次日志窗口白名单内的 `log_id` 并记录 `dropped_log_ids`
- [ ] 无有效 `log_id` 的假设强制标记 `insufficient_evidence` 且置信度锁定为 `low`
- [ ] 全部假设无有效证据时整单降级为 `insufficient_evidence`
