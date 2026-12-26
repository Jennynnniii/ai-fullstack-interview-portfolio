# 01 - Walking Skeleton & 核心数据模型

- **Status**: `ready-for-agent`
- **Blocked by**: none

## 目标

搭建 `app/` 独立 Next.js (App Router) + TypeScript + Tailwind + Zod + Vitest 项目骨架，端口 `3004`；实现种子知识库（8 篇文档含新旧版本对照 + 结构化精确查找表）、版本过滤 `selectActiveVersions`、`askQuestion` 端到端主路径与 `MockProvider`，并跑通第一个空跑版 `npm run eval`。

## 验收标准

- `cd app && npm test` 与 `npm run eval` 可执行。
- 种子语料包含至少 8 篇客服文档、1 组同 `docId` 的新旧版本示例与结构化错误码/权益表。
- `selectActiveVersions(docs, today)` 正确过滤未生效、已过期与被替代版本。
