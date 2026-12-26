# Dify Cloud 导入与配置指南

本项目采用混合分工架构：
- **Dify Cloud**：承担知识库切分、混合检索、Rerank 与问答 Chatflow（并返回 `metadata.retriever_resources`）。
- **`app/`**：承担 `retriever_resources` 映射、读取端过期版本二次过滤、第③层引用合法性守卫（`chunkId` + `quote` 子串双校验）、知识缺口工单闭环与客服工作台。

## 步骤 1：在 Dify Cloud 创建知识库

1. 登录 [Dify Cloud](https://cloud.dify.ai/)，进入 **知识库 (Knowledge)** → **创建知识库**。
2. 将 `app/data/seed/documents.json` 中 **仅生效版本** 的文档（注意排除 `doc-return-policy@v1.0`）逐篇上传，并在文档命名中保留约定后缀 `[docId@version]`，例如：
   - `七天无理由退货规则 [doc-return-policy@v2.1]`
   - `支付与订单异常错误码排障手册 [doc-error-codes@v1.4]`
3. 索引方式选择 **高质量**，检索设置选择 **混合检索** 并开启引用归属（Citation）。

## 步骤 2：导入 Chatflow DSL

1. 进入 **工作室 (Studio)** → **导入 DSL 文件** → 选择本目录的 [`cs-kb-rag.yml`](./cs-kb-rag.yml)。
2. 若导入时提示 DSL 版本不兼容，可在 Dify Cloud 新建一个空白 Chatflow 并导出其 YAML 模板，告知助手按该模板重写 `cs-kb-rag.yml`。
3. 打开 **混合检索** 节点，绑定步骤 1 创建的知识库。
4. 打开 **LLM** 节点，选择你已配置的模型（如 `gpt-4o-mini` / `deepseek-chat` / 通义千问等），温度设为 `0`。
5. 确认右侧「特性」中 **引用和归属 (Retriever Resource)** 已开启。
6. 点击右上角 **发布 (Publish)**。

## 步骤 3：获取 API Key 并填入 `app/.env.local`

1. 在已发布应用的左侧菜单点击 **访问 API (API Access)** → **API 密钥** → 创建密钥。
2. 在 `app/` 目录下复制 `.env.example` 为 `.env.local`：

```bash
cp app/.env.example app/.env.local
```

3. 修改以下变量：

```env
AI_PROVIDER=dify
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY_QA=app-xxxxxxxxxxxxxxxx

# 可选：若希望在线新增文档自动同步至 Dify 知识库，再填写以下两项
DIFY_DATASET_ID=
DIFY_DATASET_API_KEY=
```

4. 重启 `cd app && npm run dev` 或运行 `cd app && npm run eval -- --provider=dify` 即可切换到 Dify Cloud。
