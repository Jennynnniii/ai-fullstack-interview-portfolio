# 0003：Demo 阶段使用本地 JSON 文件持久化

为了零外部依赖、单命令 `npm run dev` 启动并完整演示审批状态机、乐观锁冲突与审计日志，我们决定将运行时数据持久化到 `app/data/runtime/*.json`（已在 `.gitignore` 中忽略），并提供一键重置预置场景接口。生产化时只需替换 Repository 实现为 Postgres/事务型数据库，核心领域逻辑与守卫保持不变。
