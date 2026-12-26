# AGENTS.md

本项目是「销售会议纪要 → CRM 自动更新」AI Agent：读取会议转写稿，生成带证据标注与置信度的待确认 CRM 变更提案，经人工审批后通过乐观锁写入 CRM 并记录审计日志。

## 关键入口

- **需求单一来源**：`BRIEF.md`
- **领域术语表**：`GLOSSARY.md`（阶段 1 生成）
- **需求与设计文档**：`docs/`（含决策记录 `docs/decisions.md`、进度 `docs/progress.md`、ADR `docs/adr/`、Spec 与票 `docs/specs/`、演示脚本 `docs/demo/`）
- **Dify 应用 DSL**：`dify/`
- **产品代码**：`app/`（独立的 Next.js 项目，端口 `3001`，所有 npm 命令在 `app/` 下执行）
- **评测数据与报告**：`eval/`（`app/scripts/eval.ts` 读写 `../eval/`）

## 目录结构

```
/Users/jiani/AIcoding/q1-sales-crm-agent/
├── PROMPT.md  BRIEF.md  README.md  AGENTS.md  GLOSSARY.md   # 根目录只放这几个文件和 .gitignore
├── docs/                      # 需求与设计（人读）
│   ├── agents/                # setup-matt-pocock-skills 的配置
│   ├── decisions.md           # grilling 结论
│   ├── progress.md            # 阶段进度
│   ├── adr/                   # 架构决策记录
│   ├── specs/<feature>/       # spec.md + tickets/NN-*.md
│   ├── prototype/             # 原型结论与截图
│   ├── demo/                  # script.md + screenshots/
│   └── retro.md
├── dify/                      # Dify 应用 DSL（<节点>.yml）+ README.md
├── app/                       # 产品代码，独立的 Next.js 项目（package.json 在这里）
│   ├── src/                   # app/ 路由、components/、lib/（core、providers、guards）
│   ├── prompts/               # 各 LLM 节点的 Prompt
│   ├── scripts/               # eval runner、CI 脚本等
│   ├── tests/                 # Vitest
│   └── e2e/                   # Playwright
└── eval/                      # 评测数据与报告（人读）
    ├── datasets/  results/  baseline.json  report.md
```

## Agent skills

### Issue tracker

spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`，阻塞关系写在每张票的 `Blocked by` 字段。See `docs/agents/issue-tracker.md`.

### Triage labels

使用默认的五个规范角色标签（`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`）。See `docs/agents/triage-labels.md`.

### Domain docs

single-context（根目录 `GLOSSARY.md` + `docs/adr/`）。See `docs/agents/domain.md`.
