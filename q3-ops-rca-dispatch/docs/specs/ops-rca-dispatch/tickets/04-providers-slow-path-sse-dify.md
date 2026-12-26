# 04: Providers、Slow Path 防抖调度、SSE 与 Dify 草案

**What to build:** 实现统一的 `LLMProvider` 接口及三种实现（基于通用日志特征的 `MockProvider`、`OpenAICompatibleProvider`、`DifyProvider`），编写带版本号的 `app/prompts/rca-analysis.md`，实现 Slow Path 1.5s 防抖 + 单事件并发锁调度器、故障注入开关（`normal`/`slow_10s`/`down`）、SSE 实时推送接口，以及 `dify/rca-workflow.yml` 与 `dify/README.md`。

**Blocked by:** 02: Fast Path 分派引擎与告警风暴去重, 03: 日志降噪器与证据白名单校验器

**Status:** done

- [ ] 连续涌入同事件告警时，防抖器合并触发且同一时间最多运行一个 Slow Path 任务
- [ ] 开启 `slow_10s` 或 `down` 开关时，Fast Path P0 分派耗时仍 < 100ms，Slow Path 异步等待或降级为 `failed`
- [ ] 每次 Slow Path 运行生成完整 `TraceRecord` 并通过 SSE 推送状态与结果
- [ ] `dify/rca-workflow.yml` 与 `dify/README.md` 就绪，明确 Dify 返回值仍经过 `app/` 证据校验器
