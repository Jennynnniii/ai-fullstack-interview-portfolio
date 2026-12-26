请调用 `ai-interview-delivery` skill，按它定义的阶段 0 → 5 完成本项目。

- **工作区**：`/Users/jiani/AIcoding/q3-ops-rca-dispatch`。所有文件只写在这个目录内，所有命令都在这个目录（或其下的 `app/`）中执行。
- **需求来源**：`/Users/jiani/AIcoding/q3-ops-rca-dispatch/BRIEF.md`，开始前先完整读取。
- **目录结构**：严格按 skill 中的「目录结构」落位：文档放 `docs/`，Dify DSL 放 `dify/`，产品代码放 `app/`，评测数据和报告放 `eval/`；根目录只保留 PROMPT.md、BRIEF.md、README.md、AGENTS.md、GLOSSARY.md。
- **端口**：`3003`
- **Dify**：本题为可选。默认先用 `MockProvider` + `OpenAICompatibleProvider` 完整跑通并保留 `dify/` DSL 草案与 `DifyProvider` 接口，**无需在阶段 3 停下等我配置 Dify**（后续我需要时再接）。
- **Git**：只在本地 commit，不创建远端、不 push。

各阶段要调用的 skill 和两个暂停点（Gate 1：Spec 与原型；Gate 2：评测报告与演示）都以该 skill 为准。每进入一个阶段，先实际读取该阶段的 `SKILL.md`，并列出本阶段读取过的 skill 文件路径与即将产出的文件。

现在从阶段 0 开始。
