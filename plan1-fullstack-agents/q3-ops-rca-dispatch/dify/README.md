# Dify Workflow 接入说明（dify/README.md）

本项目采用**混合分工**方案：
- **Dify**：可选，仅承担 `[L]` 异步根因分析节点（`dify/rca-workflow.yml`）。
- **`app/`**：承担全部确定性与硬约束逻辑——Fast Path（去重、定级、分派、通知，零 LLM）、日志降噪、**证据白名单校验器 `[G]`** 与 SSE 推送。Dify 返回的 JSON 回到 `app/` 后，仍会重新执行 Zod Schema 校验与证据白名单守卫。

## 环境变量

在 `app/.env.local` 中配置（**严禁提交 Key 到 git**）：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_RCA=<你的 Dify Workflow API Key>
```

## 导入与发布步骤

1. 登录 [Dify Cloud](https://cloud.dify.ai)，点击 **创建应用 → 导入 DSL 文件**，选择 `dify/rca-workflow.yml`。
2. 在 **LLM 根因分析** 节点中选择你已配置的模型（如 `gpt-4o-mini` / DeepSeek / Qwen）。
3. 点击右上角 **发布 → 更新**，在左侧 **访问 API** 页面生成并复制 API Key。
4. 将 Key 填入 `app/.env.local` 的 `DIFY_API_KEY_RCA`，设置 `AI_PROVIDER=dify`，重启 `npm run dev` 或运行 `npm run eval -- --provider=dify`。

## 若导入报 DSL 版本错误

Dify Cloud 偶尔升级 DSL schema 版本号。此时请：
1. 在 Dify Cloud 新建一个空白 Workflow，导出其 DSL YAML 作为模板；
2. 将 `dify/rca-workflow.yml` 中 `start`、`llm`、`end` 三个节点的 `prompt_template` 与变量名复制到新模板里后重新导入。
