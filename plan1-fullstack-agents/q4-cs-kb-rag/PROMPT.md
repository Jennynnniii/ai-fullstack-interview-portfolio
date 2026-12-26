请调用 `ai-interview-delivery` skill，按它定义的阶段 0 → 5 完成本项目。

- **工作区**：`/Users/jiani/AIcoding/q4-cs-kb-rag`。所有文件只写在这个目录内，所有命令都在这个目录（或其下的 `app/`）中执行。
- **需求来源**：`/Users/jiani/AIcoding/q4-cs-kb-rag/BRIEF.md`，开始前先完整读取。
- **目录结构**：严格按 skill 中的「目录结构」落位：文档放 `docs/`，Dify DSL 放 `dify/`，产品代码放 `app/`，评测数据和报告放 `eval/`；根目录只保留 PROMPT.md、BRIEF.md、README.md、AGENTS.md、GLOSSARY.md。
- **端口**：`3004`
- **Dify**：使用 Dify Cloud；需要我在 Dify 上导入、发布或填写 Key 时，停下来给我明确的操作步骤。
- **Git**：只在本地 commit，不创建远端、不 push。

各阶段要调用的 skill 和两个暂停点（Gate 1：Spec 与原型；Gate 2：评测报告与演示）都以该 skill 为准。每进入一个阶段，先告诉我本阶段会调用哪些 skill、产出哪些文件。

现在从阶段 0 开始。
