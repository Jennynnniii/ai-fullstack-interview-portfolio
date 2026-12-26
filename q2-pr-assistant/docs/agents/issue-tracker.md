# Issue Tracker (Other)

本项目不使用远端 Issue 平台，也不创建远端仓库。

- spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`。
- 票与票之间的阻塞关系写在每张票的 `Blocked by` 字段中（例如 `Blocked by: 01-walking-skeleton` 或 `Blocked by: none`）。
- 状态字段直接维护在票文件顶部（`pending` / `in_progress` / `done`）。
