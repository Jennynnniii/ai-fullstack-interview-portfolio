# 05: PR 双轨门禁工作台 UI、Trace 面板、/eval 页与 CI Workflow

**What to build:** 实现主工作台（顶部 5 场景切换 + 故障注入开关 + 放大双轨门禁横幅 + 左栏 PR 描述/Diff 高亮 + 右栏安全门禁/豁免弹窗/AI 建议采纳与无用按钮/Trace 调试抽屉），构建只读 `/eval` 评测报告页，并补充 `.github/workflows/pr-assistant.yml` 示例。

**Blocked by:** 02-security-gate-and-denoising, 03-providers-guards-and-fault-injection, 04-waiver-audit-feedback-and-store

**Status:** done

- [ ] 5 个预置场景一键切换与重跑顺畅，合并按钮状态严格跟随 `Gate Verdict`。
- [ ] `Security Gate` 阻断时展示每条高危详情与 Break-Glass 豁免入口，豁免后显式标注“已豁免合并”。
- [ ] Trace 面板展示各节点耗时、Provider、模型、守卫拦截与降级原因。
- [ ] `/eval` 只读页展示最新评测指标、`dev` 与 `holdout` 分表以及线上信号统计。
- [ ] `.github/workflows/pr-assistant.yml` 将 `security-gate`（required）与 `ai-review`（`continue-on-error: true`）拆分为独立 job。
