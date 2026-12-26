# 06 - 评测集、Eval Runner（含阈值敏感度与基线）与 Dify DSL

- **Status**: `ready-for-agent`
- **Blocked by**: 05

## 目标

构建 `eval/datasets/cs-kb-eval.jsonl`（24 条，含 7 条负例及结构化精确查找、过期版本边界用例），完善 `app/scripts/eval.ts` 输出 `eval/report.md`（区分 Mock 与真实模型/Dify 表、含 P95 延迟与阈值敏感度分析表）与 `eval/baseline.json`；编写 `dify/cs-kb-rag.yml` 与 `dify/README.md`。

## 验收标准

- `npm run eval` 与 `npm run eval:ci` 全绿退出 0。
- `dify/cs-kb-rag.yml` 与 `dify/README.md` 可指导用户在 Dify Cloud 完成导入、配置模型、发布与填写 `.env.local`。
