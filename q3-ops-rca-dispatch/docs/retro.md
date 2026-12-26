# 本轮复盘（docs/retro.md）

本复盘基于 `q3-ops-rca-dispatch` 从阶段 0 到阶段 4 的真实执行记录，按严重度列出环境与流程改进项。

## 1. Automated checks：缺少自动化泄漏检查脚本（高）
- **现象**：本轮通过手工 `grep` 检查 `app/src/` 中是否泄漏 `dev-01..20` / `holdout-01..12` 等用例 ID。该检查未固化进 `package.json`。
- **改进建议**：在 `app/scripts/` 增加 `check-leak.ts` 并接入 `npm run eval:ci`，机械化扫描 `app/src/`，防止后续迭代误将评测 ID 写入业务规则。

## 2. Information access：Playwright 对 SSE 长连接页面误用 `networkidle`（中）
- **现象**：`app/e2e/verify_scenarios.py` 首轮使用 `wait_until="networkidle"`，由于首页挂载了常驻 `EventSource` SSE 连接，导致 30 秒超时。
- **改进建议**：在 `webapp-testing` 或项目 `AGENTS.md` 中提示：含 SSE / WebSocket 的页面必须使用 `wait_until="domcontentloaded"` 并显式等待关键 DOM 节点。

## 3. Data isolation：演示模拟日志共处于同一时间戳造成跨场景污染（中）
- **现象**：首轮截图目视检查发现 `P2 短信回执延迟` 场景被 1 跳拓扑拉入了 `payment-service` 与 `order-service` 同秒爆发的 ERROR 日志，导致原本应诚实降级的 P2 工单显示为 `RCA 已完成`。
- **改进建议**：预置演示场景应自带独立日志窗口或错开时间窗；每次 UI 交付前必须通过截图人工目视复核所有演示场景，不能只看单元测试全绿。

## 4. Automated checks：TypeScript `noUncheckedIndexedAccess` 提前捕获潜在空值（低，正向经验）
- **现象**：`OpsConsole.tsx` 中 `CONF_LABEL[hyp.confidence] ?? CONF_LABEL.low` 在 `npm run typecheck` 时被拦截。
- **改进建议**：保持严格模式 `strict: true` 与 `noUncheckedIndexedAccess: true`，并在提交前串联 `typecheck && test && eval:ci && build`。

## 5. Navigation：根目录与文档结构清晰（保持）
- **现状**：`AGENTS.md` 中的目录树、`GLOSSARY.md` 与 `docs/adr/` 保持了清晰的单一来源，整个开发过程中未发生路径查找困惑。
