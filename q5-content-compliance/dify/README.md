# Dify Cloud Workflow 导入与发布指南

本目录提供运营内容合规检查助手的 L2 语义审查与上下文消歧工作流：`compliance-l2-review.yml`。

> **重要**：你的 Dify Cloud 工作区已安装好 Gemini 模型供应商插件，直接复用即可，**请勿重复安装插件**。API Key 严禁出现在对话记录或提交到 git 仓库。

## 1. 导入 DSL

1. 打开浏览器登录 [Dify Cloud](https://cloud.dify.ai)。
2. 点击「工作室」→「导入 DSL 文件」，选择本目录下的 `dify/compliance-l2-review.yml`。
3. 导入后打开应用 `compliance-l2-review`。

### 若导入报版本不兼容错误
1. 在 Dify Cloud 新建一个空白「工作流（Workflow）」应用；
2. 菜单中导出该空白应用的 DSL YAML 作为模板；
3. 将其 `version` 字段与节点结构发给我，我会按你的工作区版本重写 `compliance-l2-review.yml`。

## 2. 绑定已安装的 Gemini 模型

1. 点击中间的 **「L2 语义审查与上下文消歧 (Gemini)」** LLM 节点；
2. 在右侧模型下拉框中选择工作区已配置好的 Gemini 模型（推荐 `gemini-2.0-flash` 或当前可用的 Gemini Flash 模型）；
3. 确认 `temperature = 0`（保证合规判定尽可能稳定）。

## 3. 发布并获取 API Key

1. 点击右上角 **「发布」→「更新」**；
2. 在左侧菜单点击 **「访问 API」** → **「API 密钥」** → 创建新密钥并复制；
3. 记录 API Base URL（Dify Cloud 默认为 `https://api.dify.ai/v1`）。

## 4. 填入 `app/.env.local`（已被 `.gitignore` 忽略）

在 `/Users/jiani/AIcoding/q5-content-compliance/app/.env.local` 中写入：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_COMPLIANCE_L2=<你在 Dify 生成的 API Key>
```

完成后回复我 **“已发布并填好 Key”**（请不要粘贴 Key 明文），我会立即用 `AI_PROVIDER=dify` 跑评测并推进阶段 4；如暂不接入 Dify，也可回复 **“暂不接 Dify，先用 Mock”**。
