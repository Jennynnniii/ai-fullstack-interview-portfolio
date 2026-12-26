# 销售会议纪要 → CRM 自动更新

本术语表定义「销售会议纪要 → CRM 自动更新」领域的规范用语。所有文档、代码命名、测试用例与界面文案应统一使用以下术语，避免使用 `_Avoid_` 中列出的近义词。

## Language

**Transcript（会议转写稿）**:
带说话人与时间戳的结构化销售会议发言记录，是生成 **Proposal** 的唯一事实来源。
_Avoid_: 纪要原文, 录音文本, chat log

**Opportunity（商机）**:
CRM 中正在跟进的单一销售交易记录，包含阶段、金额、预计成交日、决策人、竞品与下一步动作等字段，以及对应的字段级版本号。
_Avoid_: Deal, 单子, 项目

**Proposal（变更提案）**:
AI 根据 **Transcript** 生成的待人工审核的 **Opportunity** 变更建议集合，保存生成时的字段快照，本身不直接修改 CRM。
_Avoid_: 修改建议, 草稿更新, auto-update

**FieldChange（字段级变更）**:
**Proposal** 中的最小审批单元，描述某个目标对象的单个字段从基准值变更为建议新值，并附带 **Evidence**、**EvidenceType**、推断理由与置信度。
_Avoid_: diff item, patch

**Evidence（原文证据）**:
从 **Transcript** 中摘录的支撑某条 **FieldChange** 的原话，包含说话人、时间戳与摘录文本。
_Avoid_: 引用, 出处, source

**EvidenceType（证据类型）**:
标识一条 **FieldChange** 是否有 **Transcript** 直接明文支撑的二元分类：明确项（`explicit`）或推断项（`inferred`）。
_Avoid_: 置信等级, 来源类型

**AutoDowngrade（自动降级）**:
当某条 **FieldChange** 被模型标记为 `explicit`，但其 **Evidence** 未通过后端归一化子串校验时，系统强制将其改为 `inferred` 并记录降级原因的安全守卫。
_Avoid_: 修正, 过滤, 丢弃

**ReviewDecision（审批裁决）**:
人工对单条 **FieldChange** 作出的动作：`accept`（采纳）、`edit`（编辑后采纳）、`reject`（拒绝），以及未处理直接提交时自动赋予的 `skipped`。
_Avoid_: 确认, 勾选, 审核结果

**OptimisticLockConflict（乐观锁冲突）**:
提交 **Proposal** 写入 CRM 时，待写入字段的当前线上版本/值与生成提案时的基准快照不一致，导致本次写入被拦截并交由人工裁决的异常状态。
_Avoid_: 并发报错, 覆盖失败, sync error

**AuditLog（审计日志）**:
记录提案创建、**AutoDowngrade**、人工审批裁决、冲突拦截与解决、以及最终 CRM 写入结果的不可变追加记录。
_Avoid_: 操作历史, debug log
