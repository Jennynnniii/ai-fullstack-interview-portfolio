# Dify Cloud Workflow 导入与发布指南

本应用只承担 AI 流程中的**「结构化提取 FieldChange（LLM） + 原文摘录初筛（Code）」**，不持有任何写 CRM 权限；最终 Zod 校验、权威原文子串校验与自动降级、提案状态机、乐观锁与审计日志均在 `app/` 内闭环。

> **重要**：你的 Dify Cloud 工作区已安装好 Gemini 模型供应商插件，请**直接复用**，不要重复安装。

## 1. 导入 DSL
1. 打开并登录 [Dify Cloud](https://cloud.dify.ai)。
2. 进入「工作室（Studio）」→ 点击 **「导入 DSL 文件」**。
3. 选择本仓库的 `dify/extract-crm-changes.yml` 并导入。

## 2. 配置模型（复用已装好的 Gemini 插件）
1. 在画布中点击 **「结构化提取 FieldChange（LLM）」** 节点。
2. 在右侧模型下拉列表中，选择工作区已配置好的 **Gemini** 模型（例如 `gemini-2.5-flash` 或你当前可用的 Gemini 模型）。
3. 保持 `temperature = 0.1`。

## 3. 发布与获取 API Key
1. 点击画布右上角 **「发布」→「更新」**。
2. 左侧菜单进入 **「访问 API」**。
3. 点击 **「API 密钥」→「创建密钥」**，复制生成的 Key（形如 `app-xxxxxxxx`）。

## 4. 填入本地环境变量（禁止提交 Git）
在 `/Users/jiani/AIcoding/q1-sales-crm-agent/app/.env.local` 中写入（该文件已被 `.gitignore` 忽略，**切勿**将明文 Key 贴入对话或 commit）：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_EXTRACT=你的_API_KEY
```

保存后在 `app/` 下重启 `npm run dev`，或运行真模型评测：

```bash
cd /Users/jiani/AIcoding/q1-sales-crm-agent/app
npm run eval -- --provider=dify
```

## 5. 若导入报 DSL 版本不兼容
1. 在 Dify Cloud 新建一个空白 **Workflow** 应用。
2. 右上角菜单选择 **「导出 DSL」** 作为你当前 Dify Cloud 版本的模板。
3. 把导出的文件告诉助手，即可按该版本字段结构重新生成 `dify/extract-crm-changes.yml`。
