# Issue tracker: Other (Custom Local Markdown)

spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`，阻塞关系写在每张票的 `Blocked by` 字段。

## Conventions

- 每个特性一个目录：`docs/specs/<feature>/`
- Spec 文件：`docs/specs/<feature>/spec.md`
- 拆票文件：`docs/specs/<feature>/tickets/NN-<slug>.md`（从 `01` 编号，每票一文件）
- 阻塞关系：在每张票顶部用 `Blocked by: NN, NN`（或 `Blocked by: none`）声明
- 状态字段：在每张票顶部用 `Status:` 记录（标签值见 `triage-labels.md` 或 `todo` / `in-progress` / `resolved`）
- 评论与变更记录追加在票据文件末尾 `## Comments` 下

## When a skill says "publish to the issue tracker"

在 `docs/specs/<feature>/` 下创建或更新对应的 markdown 文件。

## When a skill says "fetch the relevant ticket"

直接读取 `docs/specs/<feature>/tickets/NN-<slug>.md`。
