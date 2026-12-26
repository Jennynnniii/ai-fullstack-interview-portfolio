# 0001：Dify 混合分工与 app 侧强制守卫

我们决定采用混合架构：Dify Cloud Workflow 只承担「结构化字段提取 + 原文摘录初筛」，而权限边界、schema 校验、原文子串校验与自动降级、提案状态机、乐观锁、写 CRM 与审计日志全部落在 `app/` 侧。这样做的代价是需要同时维护 Dify DSL 和 `app/` 的 `LLMProvider` 适配器，但换来硬约束完全由确定性代码强制执行、Dify 输出不可直接信任也不会破坏 CRM 一致性，且能通过 `AI_PROVIDER=mock|openai|dify` 零配置回退与对比评测。

## Considered Options
- **全 Dify 方案**（在 Dify 内直接调用 CRM 写接口）：拒绝，因为无法把“零直接写 CRM”“降级权威校验”“字段级乐观锁”等硬约束收口到可单测的代码层。
- **纯 app 方案**（不接 Dify）：拒绝，不利于复用工作区已装好的 Gemini Dify 插件和可视化编排能力。
