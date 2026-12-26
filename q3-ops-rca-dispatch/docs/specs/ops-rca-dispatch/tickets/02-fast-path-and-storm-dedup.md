# 02: Fast Path 分派引擎与告警风暴去重

**What to build:** 实现完整的确定性 Fast Path：按 `service + alert_type + env` 生成指纹，5 分钟滚动窗口内合并到未关闭 Incident（`resolved`/`closed` 不合并）；按服务归属表和值班表确定性定级与分派，记录模拟通知；确保全程零 LLM 调用，P0 分派耗时 < 100ms。

**Blocked by:** 01: Walking Skeleton

**Status:** done

- [ ] 同指纹 5 分钟窗口内的重复告警合并到同一未关闭 Incident 并递增 `alert_count`
- [ ] 已 `resolved` 或 `closed` 的工单不再合并，后续同类告警新建 Incident
- [ ] 注入一个必然抛错的 `LLMProvider` 时，Fast Path 仍正常毫秒级返回 `201`
- [ ] 模拟通知记录准确包含目标团队、值班工程师与级别
