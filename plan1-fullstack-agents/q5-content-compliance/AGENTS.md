# AGENTS.md

本项目是「运营内容合规检查助手」（端口 `3005`）：在运营内容发布前，通过“文本归一化 + L1 规则引擎兜底 + L2 AI 语义审查与上下文消歧”的双层防线检查广告法违禁词、虚假宣传与品牌调性，给出可解释依据、一键改写及误报反馈闭环。

## 核心入口

- 需求单一来源：[BRIEF.md](BRIEF.md)
- 领域术语表：[GLOSSARY.md](GLOSSARY.md)（阶段 1 产出）
- 需求与设计文档：`docs/`（决策记录、阶段进度、ADR、Spec 与 Tickets、原型与演示）
- Dify 工作流：`dify/`（DSL 与导入发布说明）
- 产品代码：`app/`（独立的 Next.js 项目，所有 `npm` 命令均在 `app/` 下执行）
- 评测数据与报告：`eval/`（数据集、基线、实跑报告）

## 目录结构

```
/Users/jiani/AIcoding/q5-content-compliance/
├── PROMPT.md  BRIEF.md  README.md  AGENTS.md  GLOSSARY.md   # 根目录只保留这几个文件和 .gitignore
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

## 开发与评测约定

- 所有 `npm` 命令在 `app/` 目录下执行；`eval runner` 位于 `app/scripts/eval.ts`，读写 `../eval/`。
- 三种 Provider（`mock` / `openai` / `dify`）统一实现 `LLMProvider` 接口，通过 `AI_PROVIDER` 环境变量切换。
- 硬约束必须在代码层有强制点、单元测试和评测指标三件套；`app/` 对 Dify 输出同样执行 Zod schema 与守卫校验。
- 严禁把评测集专属词或用例 ID 写死进业务代码、词典或 `MockProvider`；报告中区分 `dev` / `holdout` 及 Mock / 真实模型。
- 仅本地 `git commit`，不创建远端、不 `push`。

## Agent skills

### Issue tracker

Spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 和 `docs/specs/<feature>/tickets/NN-<slug>.md`，阻塞关系写在每张票的 `Blocked by` 字段。See `docs/agents/issue-tracker.md`.

### Triage labels

使用默认的 5 个 canonical triage 标签词表。See `docs/agents/triage-labels.md`.

### Domain docs

single-context（根目录 `GLOSSARY.md` + `docs/adr/`）。See `docs/agents/domain.md`.
