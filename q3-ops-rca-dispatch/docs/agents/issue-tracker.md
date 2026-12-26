# Issue Tracker

Type: **Other** (local markdown files under `docs/specs/`)

## Workflow

本项目不依赖远端 issue tracker（不创建 GitHub/GitLab 远端，不执行 push）。

- spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`。
- 阻塞关系写在每张票的 `Blocked by` 字段（例如 `Blocked by: 01-walking-skeleton` 或 `Blocked by: None`）。
- 状态通过票面元数据或 `docs/progress.md` 跟踪。
- 完成后仅在本地执行 `git commit`。
