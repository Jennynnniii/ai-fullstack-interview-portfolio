# 研发团队 PR 智能助手（q2-pr-assistant）

一个基于双轨门禁（确定性 Security Gate 强阻断 + Advisory AI Review 永不阻断）的 PR 描述自动生成与 CI 初步代码审查工作台。

## 核心入口

- 需求与约束单一来源：[BRIEF.md](./BRIEF.md)
- 领域术语表：[GLOSSARY.md](./GLOSSARY.md)（阶段 1 产出）
- 需求与设计文档：`docs/`（含决策记录 `docs/decisions.md`、进度 `docs/progress.md`、架构决策 `docs/adr/`、Spec 与票 `docs/specs/<feature>/`、原型结论 `docs/prototype/`、演示材料 `docs/demo/`、复盘 `docs/retro.md`）
- Dify 工作流 DSL：`dify/`
- 产品代码（独立 Next.js 项目，所有 `npm` 命令在此执行）：`app/`
- 评测数据集、结果与报告：`eval/`

## 目录结构

```
q2-pr-assistant/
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

使用默认五类规范化角色标签。See `docs/agents/triage-labels.md`.

### Domain docs

single-context（根目录 `GLOSSARY.md` + `docs/adr/`）。See `docs/agents/domain.md`.
