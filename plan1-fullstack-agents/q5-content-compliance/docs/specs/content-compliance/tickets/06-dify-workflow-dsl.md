# 06: Dify Cloud Workflow DSL 与接入文档

**What to build:** 产出 `dify/compliance-l2-review.yml`（Dify Cloud Workflow，复用工作区已安装的 Gemini 模型供应商插件）与 `dify/README.md`（导入、绑定 Gemini 模型、发布、获取 API Key 并填入 `app/.env.local` 的步骤及版本兼容回退方案）。完成后停下等待用户操作。

**Blocked by:** 03-l2-providers-guards-pipeline

**Status:** done

- [ ] DSL 输入输出与 `L2ReviewOutputSchema` 严格对齐
- [ ] `dify/README.md` 明确说明不重复安装 Gemini 插件、Key 不进 git 或对话
