# 项目复盘（docs/retro.md）

基于本次 Q5（阶段 0 → 5）实际开发、Dify Cloud 导入与真实评测过程整理，按优先级排序。

## 1. 评测运行器的环境变量加载（自动化检查）
- **现象**：`app/scripts/eval.ts` 最初未加载 `app/.env.local`，直接运行 `npm run eval -- --provider=dify` 会缺失 `DIFY_API_KEY_COMPLIANCE_L2`。
- **处理**：已在 `eval.ts` 顶部加入零依赖 `.env.local` 解析器。
- **建议**：后续模板项目在 walking skeleton 阶段直接内置 `.env.local` 加载或使用 `node --env-file=.env.local`。

## 2. Dify 模型参数兼容性（信息获取与约束）
- **现象**：导入 `compliance-l2-review.yml` 时默认带有 `temperature: 0`，切换到 `Gemini 3.5 Flash-Lite` 后 Dify 自动移除了该参数，导致单轮 `holdout` 盲测中出现采样波动。
- **建议**：在 `dify/README.md` 与 `eval/report.md` 明确记录模型是否支持确定性参数；对于无法设置 `temperature=0` 的模型，评测脚本增加多轮（`n=3~5`）方差报告。

## 3. 代码检查与重复模式（自动化检查）
- **现象**：`normalizer.ts` 初稿中 `CHAR_VARIANT_MAP` 出现 3 个重复字面量键，由人工审阅发现后清理。
- **建议**：在 `app/package.json` 增加 `npm run lint`（ESLint / `tsc --noEmit`）并配置本地 pre-commit hook，把此类机械问题交给静态检查拦截。

## 4. `holdout` 样本量与统计显著性（评测设计）
- **现象**：`holdout` 中 `trap` 仅 3 条，单条随机波动即导致准确率从 `66.7%` 跳变到 `33.3%`。
- **建议**：后续真实迭代中将 `holdout` 扩充至每类至少 10 条，使单个样本波动不超过 10%。

## 5. 反泄漏与真实/Mock 分表纪律（保留）
- 本次坚持先跑 Mock 基线，再接真实 Dify Cloud（`Gemini 3.5 Flash-Lite`）盲测 `holdout`，且未针对失败用例修改词典或 Prompt。这真实暴露了模型采样波动与两类隐晦语义漏检，证明了 `dev` / `holdout` 隔离机制的价值。
