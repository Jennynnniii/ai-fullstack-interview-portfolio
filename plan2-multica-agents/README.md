# 方案二：公网 Multica 5 个智能体（轻量化 Agent 配置）

与方案一（完整全栈代码 + 确定性守卫 + 离线评测）互补，**方案二展示了用现成 Agent 平台（公网 Multica）快速配置和上线 5 个对应智能体的轻量做法**，核心资产为 **指令（Prompt）+ 约束 + 脱敏知识/流程**。

## 一、5 个智能体配置与详情截图（`Jenny‘s work` 个人工作台）

| 序号 | 智能体名称 | 运行时 | 配置文件 | 配置截图 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `门店销售纪要转CRM提案` | `Antigravity (MacBook-Air.local)` | [01-sales-crm-proposal.md](./prompts/01-sales-crm-proposal.md) | [查看截图](./screenshots/01-sales-crm-config.png) |
| 2 | `研发PR智能审查` | `Antigravity (MacBook-Air.local)` | [02-pr-review-assistant.md](./prompts/02-pr-review-assistant.md) | [查看截图](./screenshots/02-pr-review-config.png) |
| 3 | `数智平台工单分派与诊断` | `Antigravity (MacBook-Air.local)` | [03-datacloud-ticket-rca.md](./prompts/03-datacloud-ticket-rca.md) | [查看截图](./screenshots/03-ticket-triage-config.png) |
| 4 | `数智平台知识库问答` | `Antigravity (MacBook-Air.local)` | [04-datacloud-kb-qa.md](./prompts/04-datacloud-kb-qa.md) | [查看截图](./screenshots/04-kb-qa-config.png) |
| 5 | `社群运营内容合规检查` | `Antigravity (MacBook-Air.local)` | [05-community-compliance.md](./prompts/05-community-compliance.md) | [查看截图](./screenshots/05-community-compliance-config.png) |

### 1. 门店销售纪要转CRM提案（对应 Q1）
![门店销售纪要转CRM提案配置截图](./screenshots/01-sales-crm-config.png)

### 2. 研发PR智能审查（对应 Q2）
![研发PR智能审查配置截图](./screenshots/02-pr-review-config.png)

### 3. 数智平台工单分派与诊断（对应 Q3）
![数智平台工单分派与诊断配置截图](./screenshots/03-ticket-triage-config.png)

### 4. 数智平台知识库问答（对应 Q4）
![数智平台知识库问答配置截图](./screenshots/04-kb-qa-config.png)

### 5. 社群运营内容合规检查（对应 Q5）
![社群运营内容合规检查配置截图](./screenshots/05-community-compliance-config.png)

## 二、工作区在线总览

![公网 Multica 5 个智能体在线总览](./screenshots/multica-agents-online.png)

> 所有配置严格脱敏，仅使用虚构品牌「星途智行」「星云数智平台 DataCloud」。

## 三、方案一 vs 方案二定位对比

| 维度 | 方案一（`plan1-fullstack-agents/`） | 方案二（`plan2-multica-agents/`） |
| :--- | :--- | :--- |
| **定位** | 工程级全栈交付（可验证硬约束） | 平台级快速装配（开箱即用对话） |
| **硬约束保障** | 代码层强制（守卫/状态机/退出码/乐观锁/异步隔离） | Prompt 指令约束 |
| **评测验证** | `dev`/`holdout` 分离 + Playwright E2E + Dify 实测 | 人工实测对话 |
| **适用阶段** | 正式上线、生产稳定性要求高 | 快速验证、团队协作试水 |
