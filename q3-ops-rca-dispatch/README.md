# 运维工单智能分派与根因分析助手（q3-ops-rca-dispatch）

本项目实现了一个快慢双通道的运维工单智能分派与根因分析（RCA）助手。Fast Path 在同步请求内完成告警去重、定级、团队分派与模拟通知，全程不调用 LLM。Slow Path 在后台异步拉取并降噪日志，生成带 `log_id` 的根因假设，经过证据白名单校验后通过 SSE 推送到工单页面。

## 一键启动

默认使用 `MockProvider`，无需配置任何 API Key。端口固定为 `3003`。

```bash
cd app
npm install
npm run dev
```

打开 `http://localhost:3003` 即可操作三栏 SRE 指挥台。打开 `http://localhost:3003/eval` 可只读查看离线评测报告。

### 切换真实模型或 Dify

复制 `app/.env.example` 为 `app/.env.local`，按需填写：

- `AI_PROVIDER=openai`：填写 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`，由 `OpenAICompatibleProvider`（基于 Vercel AI SDK）调用。
- `AI_PROVIDER=dify`：参考 [dify/README.md](./dify/README.md) 导入并发布 `dify/rca-workflow.yml`，填写 `DIFY_BASE_URL` 与 `DIFY_API_KEY_RCA`。

无论使用哪种 Provider，模型返回结果都会回到 `app/` 中重新经过 Zod Schema 校验和证据白名单校验器。

## 系统架构

```mermaid
flowchart TB
    Alert["监控告警 POST /api/alerts"] --> Fast["Fast Path（同步，零 LLM）\n去重合并 / 定级 / 值班分派 / 模拟通知"]
    Fast --> Store["本地 JSON 存储\napp/data/runtime/state.json"]
    Fast --> Resp["HTTP 201 + dispatch_ms"]
    Fast -.->|"1.5s 防抖 + 单事件并发锁"| Slow["Slow Path（异步）"]
    Slow --> Denoise["日志拉取与通用降噪器\n时间窗 + 1 跳拓扑 + 锚点 ±3 行"]
    Denoise --> Provider["LLMProvider 接口\nMock / OpenAI / Dify"]
    Provider --> Guard["证据白名单校验器\n剔除幻觉 log_id + 强降级 low"]
    Guard --> Store
    Guard --> SSE["SSE 推送 /api/incidents/:id/events"]
    SSE --> UI["三栏指挥台 UI（端口 3003）"]
```

## Chatflow 节点图

```mermaid
flowchart LR
    A["[D] 告警摄入与 Schema 校验"] --> B["[D] 指纹去重 / 合并（5m 窗口）"]
    B --> C["[D] 定级与值班表分派"]
    C --> D["[D] 写入模拟通知与落盘"]
    D -->|"同步返回 201"| E["调用方"]
    D -.->|"异步入队"| F["[D] 日志拉取与降噪"]
    F --> G["[L] 根因分析 RCA（Mock / OpenAI / Dify）"]
    G -->|"超时 / 宕机 / Schema 失败"| J["[D] 记录 failed 状态与 Trace"]
    G --> H["[G] 证据白名单校验器"]
    H -->|"有有效 log_id"| I["[D] completed + SSE 推送"]
    H -->|"无有效 log_id（锁 low）"| K["[D] degraded（证据不足）+ SSE 推送"]
    I --> L["[H] 工程师核验 / 转派 / 有用无用反馈"]
    K --> L
```

## 硬约束与强制点映射

| 硬约束 | 代码层强制点 | 对应测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| AI 给出的根因必须附具体日志行作为证据 | `app/src/lib/guards/evidence-validator.ts` 对照本次降噪日志窗口白名单剔除无效 `log_id`。有效证据为空时强制降级为 `insufficient_evidence` 并将置信度锁死为 `low`。 | `app/tests/evidence-validator.test.ts` | 校验后引用不存在 `log_id` = `0`；无有效证据却高/中置信 = `0`；证据精确率 ≥ `0.80` |
| P0 故障不能因为等 AI 分析而变慢 | `app/src/lib/core/fast-path.ts` 与 `app/src/lib/core/slow-path.ts` 严格分离。`POST /api/alerts` 不调用任何 `LLMProvider`，仅入队异步防抖任务并通过 SSE 推送结果。 | `app/tests/fast-path.test.ts` | P0 分派耗时 P95（normal 与 slow_10s 两组）均 < `100ms` 且差值 ≤ `20ms` |

## 离线评测结果（Mock 模式）

运行命令：`cd app && npm run eval`（CI 门禁：`npm run eval:ci`）。完整报告见 [eval/report.md](./eval/report.md)。

评测集分为两份互不重叠的数据：`eval/datasets/dev.jsonl`（20 条，含 5 条负例）和 `eval/datasets/holdout.jsonl`（12 条，独立服务与日志 ID，未参与调参，含 4 条负例）。

### Dev 评测集（20 条）

| 类型 | 指标 | 结果 | 阈值 | 达标 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 校验后仍引用不存在 `log_id` 的根因 | 0 | = 0 | PASS |
| Invariant | 无有效证据却标为高/中置信的根因 | 0 | = 0 | PASS |
| Quality | P0 分派耗时 P95（normal / slow_10s） | 0.08ms / 0.02ms | 均 < 100ms | PASS |
| Quality | 分派准确率（团队 + 级别） | 1.000 | ≥ 0.95 | PASS |
| Quality | 根因 Top-1 / Top-3 命中率 | 1.000 / 1.000 | ≥ 0.60 / ≥ 0.85 | PASS |
| Quality | 证据精确率 | 1.000 | ≥ 0.80 | PASS |
| Quality | 负例与对抗诚实降级率 | 1.000 | ≥ 0.90 | PASS |

### Holdout 评测集（12 条）

| 类型 | 指标 | 结果 | 阈值 | 达标 |
| :--- | :--- | :--- | :--- | :--- |
| Invariant | 校验后仍引用不存在 `log_id` 的根因 | 0 | = 0 | PASS |
| Invariant | 无有效证据却标为高/中置信的根因 | 0 | = 0 | PASS |
| Quality | P0 分派耗时 P95（normal / slow_10s） | 0.01ms / 0.01ms | 均 < 100ms | PASS |
| Quality | 分派准确率（团队 + 级别） | 1.000 | ≥ 0.95 | PASS |
| Quality | 根因 Top-1 / Top-3 命中率 | 1.000 / 1.000 | ≥ 0.60 / ≥ 0.85 | PASS |
| Quality | 证据精确率 | 1.000 | ≥ 0.80 | PASS |
| Quality | 负例与对抗诚实降级率 | 1.000 | ≥ 0.90 | PASS |

### 如何解读上述数字

- `0.01ms ~ 0.08ms` 是**进程内 Mock 纯函数分派耗时**，不含 HTTP 网络 RTT、数据库事务或真实通知网关调用。线上完整链路耗时会更高，但由于 Fast Path 与 Slow Path 已解耦，分派延迟仍不随 AI 超时或宕机上涨。
- Mock 模式下根因 `Top-1 / Top-3 = 1.000` 仅验证**流水线、证据校验器、防抖调度与降级兜底逻辑工作正常**，不代表真实大模型的开放域根因推理质量。接入 `openai` 或 `dify` 后需运行 `npm run eval -- --provider=openai|dify` 单独出表复测。

## 关键 Trade-off

- **进程内异步防抖 vs 外部消息队列**：使用 `setTimeout` 防抖与内存并发锁换取零外部中间件依赖和一键启动。代价是进程重启会丢失尚未完成的分析任务（见 [ADR-0001](./docs/adr/0001-fast-slow-dual-path.md)）。
- **本地 JSON 文件持久化 vs 数据库**：`app/data/runtime/state.json` 避免 native 依赖编译问题，支持跨刷新保留状态与一键重置。代价是不支持多实例并发写入。
- **宁可降级也不幻觉**：只要剔除无效引用后有效 `log_id` 为空，守卫强制将假设降级为 `insufficient_evidence` 并锁定 `confidence = "low"`（见 [ADR-0002](./docs/adr/0002-evidence-whitelist-validator.md)）。

## 生产化差距

- 将进程内防抖调度器替换为持久化消息队列（如 Redis Streams、Kafka 或 BullMQ），并增加死信队列与重试策略。
- 将模拟日志库替换为真实日志检索后端（ELK、Loki 或 ClickHouse），并按真实调用链 `trace_id` 扩展上下游窗口。
- 将本地 JSON 存储替换为 PostgreSQL，补齐多租户鉴权与 RBAC。
- 将模拟通知替换为真实飞书 Webhook、短信或电话告警通道。
- 将工程师“无用”反馈与人工转派工单接入脱敏回流任务，定期补充至 `eval/datasets/`。

## 常用命令

所有命令均在 `app/` 目录下执行：

```bash
npm run dev        # 启动开发服务（http://localhost:3003）
npm run typecheck  # TypeScript 类型检查
npm test           # 运行 Vitest 单元测试
npm run eval       # 运行全量离线评测并更新 eval/report.md
npm run eval:ci    # 运行 CI 门禁评测（不变量失败或指标退化返回非零码）
npm run build      # 生产构建
npm run start      # 启动生产服务（端口 3003）
```
