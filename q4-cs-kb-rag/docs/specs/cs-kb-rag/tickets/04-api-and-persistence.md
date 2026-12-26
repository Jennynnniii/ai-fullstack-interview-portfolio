# 04 - API 路由、本地持久化（文档/缺口/反馈/Trace）与状态机

- **Status**: `ready-for-agent`
- **Blocked by**: 03

## 目标

实现原子 JSON 存储层与全部 REST API：`/api/ask`、`/api/docs`（在线新增 Markdown 文档即时入库 + Dify 可选同步状态）、`/api/gaps`（一键上报与状态机流转）、`/api/feedback`（点赞/点踩/复制话术信号）、`/api/traces`、`/api/eval`。

## 验收标准

- 新增生效文档后立刻可被 `/api/ask` 检索到；新增过期文档不会参与检索。
- GapTicket 严格按 `open -> triaged -> resolved / dismissed` 状态机流转。
- 每次 `/api/ask` 记录 Trace 并持久化。
