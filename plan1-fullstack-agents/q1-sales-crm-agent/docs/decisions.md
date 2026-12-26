# 需求澄清决策记录（docs/decisions.md）

基于 `BRIEF.md` 与 2026-12-26 grilling 确认结果定稿。

## Q1 - 变更提案的数据对象与粒度
- **决策**：统一抽象为「单商机 + 关联联系人/下一步动作」的字段级变更提案（`FieldChange`），每条包含 `target_object`、`field_path`、`old_value`、`new_value`、`evidence_type`（`explicit | inferred`）、`evidence_quote`、`speaker`、`timestamp`、`rationale`、`confidence`。
- **理由**：便于逐条 Diff 审批、左侧转写稿高亮定位、字段级乐观锁冲突检测和字段级 Precision / Recall 评测。

## Q2 - 明确项（`explicit`）的证据校验与自动降级规则
- **决策**：Dify 代码节点仅做初筛，`app/` 为最终权威。`app/` 采用确定性**归一化子串精确匹配**（去除首尾空白、合并连续空格、统一中英文标点后校验 `evidence_quote` 是否出现在转写稿中）。若 `evidence_type === 'explicit'` 但未命中原文，后端自动降级为 `inferred` 并写入 `downgrade_reason`，绝不静默丢弃或误标为明确项。
- **理由**：零幻觉、可单测、可复现，保证降级后「explicit 且不在原文中」的条目数恒为 0。

## Q3 - 审批操作与部分提交语义
- **决策**：支持逐条 `accept / edit / reject` 以及「一键采纳所有明确项」。允许仅提交已采纳/已编辑的条目（未处理的条目在提交时自动标为 `skipped` 并写入提案快照）。写 CRM 只能由人工点击「确认写入 CRM」这一显式动作触发，AI 侧完全无写 CRM 权限。
- **理由**：降低销售审核心智负担，同时严格守住「AI 零直接写 CRM」的硬约束。

## Q4 - 乐观锁冲突检测与解决策略
- **决策**：采用**字段级乐观锁**。提交时比对待写入字段的当前 CRM 版本/值与提案生成时的快照 `base_value`。只要任一待写入字段不一致，整次提交返回 `409 Conflict` 并标记冲突字段，UI 高亮展示「提案基准值 vs 当前线上值 vs 建议新值」，由人工逐条选择「保留线上值」或「强制覆盖」后重新提交，并写入审计日志。
- **理由**：不因无关字段变动产生误冲突，真冲突时提供完整上下文供人工裁决。

## Q5 - 本地存储与 Dify 混合边界
- **决策**：Demo 阶段采用本地 JSON 文件持久化（位于 `app/data/runtime/`，已在 `.gitignore` 中），提供一键重置预置场景种子数据功能。统一 `LLMProvider` 接口，支持 `AI_PROVIDER=mock|openai|dify` 切换。Dify Cloud Workflow 只负责结构化提取与摘录初筛，所有校验、降级、状态机、乐观锁、写 CRM 与审计日志全部落在 `app/`。
- **理由**：零外部数据库依赖即可跑通全部预置场景和评测，同时完整保留 Dify Cloud 混合架构与真模型切换能力。

## 附加要求（评测与 Mock 纪律）
- **禁止评测数据泄漏**：Mock 规则严禁按评测用例 ID 或专属词硬编码。
- **独立 Holdout 集**：单独设计不参与调参的 `holdout` 评测集，报告中将 `dev` 与 `holdout` 分开展示，并将 Mock 与真实模型/Dify 结果分开成表。
