# Domain Docs

本仓库采用 **single-context**（单一限界上下文）布局。

## Before exploring, read these

- **`GLOSSARY.md`**（仓库根目录）：统一领域术语定义
- **`docs/adr/`**：架构决策记录，涉及相关区域前先阅读

如果上述文件尚未创建，静默继续，由 `domain-modeling` 阶段按需创建。

## File structure

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-*.md
│   └── 0002-*.md
└── app/
```

## Use the glossary's vocabulary

在需求、票据、测试名与代码注释中统一使用 `GLOSSARY.md` 定义的术语，避免同义词漂移。

## Flag ADR conflicts

如果新方案与已有 ADR 冲突，必须显式指出并说明重开理由，不得静默覆盖。
