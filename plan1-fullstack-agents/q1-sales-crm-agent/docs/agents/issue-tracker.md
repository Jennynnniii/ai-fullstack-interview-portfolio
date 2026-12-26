# Issue Tracker

本项目使用 **Other**（本地 Markdown 文件）作为 issue tracker，不依赖 GitHub/GitLab 远端。

## 约定

- 每个功能的 Spec 存放在：`docs/specs/<feature>/spec.md`
- 拆分后的票存放在：`docs/specs/<feature>/tickets/NN-<slug>.md`（`NN` 为两位序号，如 `01-walking-skeleton.md`）
- 阻塞关系写在每张票顶部的 `Blocked by` 字段（例如 `Blocked by: 01-walking-skeleton` 或 `Blocked by: none`）
- 票的状态（`todo` / `in-progress` / `done`）直接在该票文件中维护
