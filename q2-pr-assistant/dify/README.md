# Dify Workflow 接入说明（可选）

本项目默认使用 `AI_PROVIDER=mock`（零配置即可完整跑通全部 5 个演示场景与评测），也支持 `AI_PROVIDER=openai`。若后续需要接入 Dify Cloud 可视化编排，可按以下步骤导入：

## 1. 导入 DSL
1. 登录 Dify Cloud（`https://cloud.dify.ai`）或自托管 Dify。
2. 依次点击「创建应用」→「导入 DSL 文件」，导入：
   - [pr-description.yml](./pr-description.yml)（PR 描述生成）
   - [code-review.yml](./code-review.yml)（AI 代码审查分块）
3. 若提示 DSL 版本不兼容，可在 Dify 中新建一个空白 Workflow 并导出 DSL 作为模板，仅替换 `graph.nodes` 中的 `variables` 与 `prompt_template`。

## 2. 配置模型与发布
1. 在两个应用的 LLM 节点中选择你已配置的模型 Provider。
2. 点击右上角「发布」→「更新」。
3. 进入左侧「访问 API」，分别为两个应用创建 API Key。

## 3. 配置本地环境变量（切勿提交到 git）
在 `app/.env.local` 中写入：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_PR_DESC=app-xxxxxxxxxxxxxxxx
DIFY_API_KEY_AI_REVIEW=app-yyyyyyyyyyyyyyyy
```

## 4. 切换验证
```bash
cd app
npm run dev          # 工作台自动走 DifyProvider
npm run eval -- --provider=dify
```

> 安全说明：Dify 仅承担 AI 描述生成与审查建议；Diff 解析、确定性 `Security Gate`、5000ms 超时与 Zod Schema 守卫、`Break-Glass Waiver` 审计仍全部留在 `app/` 内，Dify 超时或返回畸形 JSON 时会自动 `fail-open` 放行。
