# 阶段 5 复盘（Retro）

## 本轮真实遇到的问题与处理

1. **Git 首次提交缺少本地身份**：新初始化的仓库未配置 `user.name` 与 `user.email`，导致 commit 失败。处理：仅在当前仓库设置本地身份（不修改全局配置）。
2. **XSS 清空空字符串误报（`dev-19`）**：首轮 `npm run eval` 检出 `el.innerHTML = "";` 被判为 `blocking`（dev 集 FPR 为 9.1%）。根因是负向前瞻前的 `\s*` 在回溯后绕过了引号断言。处理：收紧通用正则边界为 `/\.innerHTML[ \t]*=[ \t]*(?!(?:""|''|``)[ \t]*(?:;|$))\S/`，未修改 `holdout.jsonl`，复跑后 `dev` 与 `holdout` 均为 `0%` 误报。
3. **E2E 验证发现的状态隔离细节**：场景 3 执行豁免后，右上角全局“生效豁免”计数立即更新，证明审计与状态同步正常；脚本在入口处先执行 **重置演示数据** 保证多次运行结果一致。

## 改进建议（按优先级）

### 1. Automated checks（高）
- 当前 `app/package.json` 已有 `typecheck`、`test`、`eval:ci` 和 `build`，但缺少统一的 ESLint / Prettier 与 pre-commit hook。建议增加 `.github/workflows/ci.yml` 在每次 PR 上自动执行 `npm run typecheck && npm test && npm run eval:ci && npm run build`。
- 当前 `app/e2e/verify_scenarios.py` 未接入 CI workflow，建议在 CI 中补充 Playwright headless 跑批检查。

### 2. Coding standards（中）
- 在 `app/src/lib/core/security-scanner.ts` 这类正则密集模块中，每新增一条规则都必须配套至少 1 条负例（如清空赋值、注释、测试占位符），建议把该要求写进 `tests/pipeline.test.ts` 的表驱动测试约定。
- `app/src/lib/store.ts` 当前使用同步文件读写，若后续并发写入增加，需迁移到 SQLite 或 Postgres 事务。

### 3. Navigation & tool economy（低）
- 仓库根目录严格保持了 `PROMPT.md`、`BRIEF.md`、`README.md`、`AGENTS.md`、`GLOSSARY.md`，文档、代码、Dify 草案和评测数据分离清晰，定位文件成本低。
- 阶段 3 的实现与阶段 4 的评测脚本高度复用 `runReviewPipeline`，避免了两套逻辑漂移。
