# ADR-0003：混合 Dify Cloud Workflow 与本地 Zod 守卫架构

- **状态**：已接受（2026-12-26）

## 背景
项目需要接入 Dify Cloud Workflow（复用工作区已安装的 Gemini 模型供应商插件）承担 L2 语义审查与上下文消歧，同时必须保证离线可演示、自动化测试确定性可重跑，以及硬约束在代码层强制执行。

## 决策
1. `dify/` 仅承载 L2 语义审查与上下文消歧的单个 Workflow（`dify/compliance-l2-review.yml`）。
2. `app/` 定义统一 `LLMProvider` 接口，支持 `AI_PROVIDER=mock|openai|dify` 切换。
3. 文本归一化、L1 规则引擎、白名单、Zod schema 校验、证据非空守卫、不可消歧保护、发布门禁与规则健康度统计全部留在 `app/`。
4. Dify 返回结果与任何模型输出一样，必须在 `app/` 经过相同的 schema 与守卫校验。

## 权衡与后果
- **收益**：业务硬约束不依赖云端 Prompt 稳定性，Mock 模式零配置可跑通完整场景与评测。
- **代价**：需要在 `app/` 与 `dify/` 之间维护一致的输入/输出 JSON 契约。
- **替代方案**：把规则引擎与门禁全写进 Dify（否决：Dify 不可用时无法兜底，违反硬约束 1）。
