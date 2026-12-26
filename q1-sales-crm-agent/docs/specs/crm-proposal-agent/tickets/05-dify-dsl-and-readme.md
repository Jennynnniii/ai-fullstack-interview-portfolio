# 05: Dify Cloud Workflow DSL 与导入发布文档

**What to build:** 在 `dify/extract-crm-changes.yml` 编写可导入 Dify Cloud 的 Workflow DSL（Start → LLM 节点结构化提取，复用工作区已安装的 Gemini 模型供应商插件占位 → Code 节点做原文摘录初筛 → End），并编写 `dify/README.md` 说明导入、配置 Gemini 模型、发布、获取 API Key 及填入 `app/.env.local` 的完整步骤与版本不兼容时的模板重写方案。

**Blocked by:** 04-openai-and-dify-provider

**Status:** ready-for-agent

- [ ] `dify/extract-crm-changes.yml` 语法合法、节点结构与 spec Chatflow 一致
- [ ] `dify/README.md` 包含完整步骤且明确提醒不重复安装 Gemini 插件、不提交明文 Key
