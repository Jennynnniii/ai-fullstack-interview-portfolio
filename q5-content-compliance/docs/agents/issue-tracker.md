# Issue Tracker

This repository uses local Markdown files as its issue tracker (no remote Git host).

## Convention

- Spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`。
- 阻塞关系写在每张票的 `Blocked by` 字段（例如 `Blocked by: 01-walking-skeleton` 或 `Blocked by: none`）。
- 票据状态直接在对应 ticket 文件顶部元信息中维护（`Status: todo | in-progress | done`）。
- 不创建远端仓库，不调用 `gh` / `glab`。
