# 本次开发复盘（docs/retro.md）

按照 `retro` skill 的检查维度，记录本次工程交付中可改进的环境与自动化护栏项。

## 1. Automated checks（最高优先级）
- **发现**：`app/` 目前有 `npm test`、`npm run build` 和 `npm run eval:ci`，但本地没有 git pre-commit hook 强制检查类型与测试。
- **建议**：在 `app/` 引入轻量 pre-commit 检查（运行 `vitest run` 与 `tsc --noEmit`），防止类型错误或守卫回归进入提交。
- **发现**：`npm run eval:ci` 默认读取 `.env.local` 中的 `AI_PROVIDER=dify`，若本地配置了 Dify Key，误跑 CI 命令会消耗免费配额并触发 `15 RPM` 限流。
- **建议**：将 `eval:ci` 显式固定为 `tsx scripts/eval.ts --provider=mock --ci`，另设 `eval:dify` 专门用于手动真模型评测并内置请求节流（>= 4.5s/请求）。

## 2. Coding standards
- **发现**：在阶段 3 的自查中发现两处小问题：
  1. `mock-provider.ts` 中模糊量词正则 `约` 误命中 `签约`（已通过 TDD 单测捕获并修复）。
  2. `proposal-service.ts` 中存在一处冗余的 `as unknown as ReviewDecision` 类型断言（已在提交前移除）。
- **建议**：将「禁止 `as unknown as` 断言」纳入 ESLint 规则（机械规则用工具拦截，不靠人工记忆）。

## 3. Eval 设计与真实模型观察
- **发现**：在真实 Dify Cloud（`Gemini 3.5 Flash-Lite`）评测中，`eval.ts` 将所有“不在最小期望集里的提取字段”统一计入无中生有率，无法区分“完全编造的字段”与“模型顺带提取的合理辅助字段”。
- **建议**：下一步扩展评测集 schema，增加 `optional_fields` 字段列表，分别报告「真幻觉字段率」与「辅助字段冗余率」。

## 4. Tool economy & 导航
- **表现良好**：根目录保持精简，文档/代码/Dify DSL/评测数据严格分离；`browser` 子代理一次性完成 Dify Cloud 导入、模型切换与发布，零多余往返。
- **可改进**：`dify/extract-crm-changes.yml` 导入时有 DSL 版本差异提示（`0.1.5` vs 云端最新版本），下次可先在云端导出一份空白 Workflow DSL 作为项目模板存放。
