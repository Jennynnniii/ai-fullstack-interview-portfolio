# q3-ops-rca-dispatch

运维工单智能分派 + 根因分析 AI 助手：基于快慢双通道架构，Fast Path 毫秒级完成告警去重、定级、分派与 P0 通知（全程不调用 LLM），Slow Path 异步拉取降噪日志并生成带 `log_id` 证据校验的根因假设，通过 SSE 推送到工单页。

## 关键入口

- 需求单一来源：[BRIEF.md](./BRIEF.md)
- 领域术语表：[GLOSSARY.md](./GLOSSARY.md)（阶段 1 创建）
- 需求、决策、Spec 与 ADR：`docs/`
- Dify Workflow DSL 与接入说明：`dify/`
- 产品代码（独立 Next.js 项目，端口 `3003`）：`app/`
- 评测数据集、基线与报告：`eval/`

## 目录结构

```
q3-ops-rca-dispatch/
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

所有 `npm` 命令在 `app/` 下执行；`eval` runner 位于 `app/scripts/eval.ts`，读写 `../eval/`。

## 硬约束

1. AI 给出的根因必须附具体日志行（`log_id`）作为证据，经证据校验器剔除无效引用，无有效证据时降级为“证据不足，需人工排查”。
2. P0 故障不能因为等 AI 分析而变慢（Fast Path 全程零 LLM 调用）。

## Agent skills

### Issue tracker

Spec 与 tickets 以 markdown 文件存放在 `docs/specs/<feature>/spec.md` 与 `docs/specs/<feature>/tickets/NN-<slug>.md`（`Blocked by` 字段记录阻塞关系）。See `docs/agents/issue-tracker.md`.

### Triage labels

使用默认的五个 canonical triage labels（`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`）。See `docs/agents/triage-labels.md`.

### Domain docs

Single-context（根目录 `GLOSSARY.md` + `docs/adr/`）。See `docs/agents/domain.md`.
