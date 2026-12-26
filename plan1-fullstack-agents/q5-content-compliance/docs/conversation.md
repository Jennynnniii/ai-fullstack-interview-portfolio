# Q5-运营内容合规检查-AI全栈面试

---

## 🧑 用户（2026-12-26 08:48 UTC）

请调用 `ai-interview-delivery` skill，按它定义的阶段 0 → 5 完成本项目。

- **工作区**：`/Users/jiani/AIcoding/q5-content-compliance`。所有文件只写在这个目录内，所有命令都在这个目录（或其下的 `app/`）中执行。
- **需求来源**：`/Users/jiani/AIcoding/q5-content-compliance/BRIEF.md`，开始前先完整读取。
- **目录结构**：严格按 skill 中的「目录结构」落位：文档放 `docs/`，Dify DSL 放 `dify/`，产品代码放 `app/`，评测数据和报告放 `eval/`；根目录只保留 PROMPT.md、BRIEF.md、README.md、AGENTS.md、GLOSSARY.md。
- **端口**：`3005`
- **Dify**：推荐接入 Dify Cloud Workflow（工作区已装好 Gemini 模型供应商插件，直接复用，勿重复安装）；阶段 3 写完 DSL 后停下给我导入、发布和填 Key 的步骤。
- **Git**：只在本地 commit，不创建远端、不 push。

各阶段要调用的 skill 和两个暂停点（Gate 1：Spec 与原型；Gate 2：评测报告与演示）都以该 skill 为准。每进入一个阶段，先实际读取该阶段的 `SKILL.md`，并列出本阶段读取过的 skill 文件路径与即将产出的文件。

现在从阶段 0 开始。

## 🤖 助手

<details><summary>执行过的工具调用（22）</summary>

- read_file
- run_command：Locate skill and inspect workspace
- read_file
- read_file
- run_command：List skill directory contents
- update_steps
- run_command：List available phase skills
- read_file
- read_file
- read_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- run_command：Initialize directories and git repo
- update_steps
- run_command：Commit phase 0 artifacts
- read_file
- read_file
- run_command：Set local git identity and commit

</details>

已完成**阶段 0（准备）**，并已进入**阶段 1（需求澄清）**。

### 阶段 0 执行记录
- **本阶段读取的 skill 文件**：
  - `/Users/jiani/.agents/skills/ai-interview-delivery/SKILL.md`
  - `/Users/jiani/.agents/skills/setup-matt-pocock-skills/SKILL.md`
  - `/Users/jiani/.agents/skills/setup-matt-pocock-skills/domain.md`
  - `/Users/jiani/.agents/skills/setup-matt-pocock-skills/triage-labels.md`
- **已产出并本地提交**（`e398d33`）：
  - `.gitignore`、`AGENTS.md`
  - `docs/agents/issue-tracker.md`、`docs/agents/domain.md`、`docs/agents/triage-labels.md`、`docs/progress.md`
  - 目录骨架：`docs/{agents,adr,specs,prototype,demo/screenshots}`、`dify/`、`app/{src,prompts,scripts,tests,e2e}`、`eval/{datasets,results}`

---

### 阶段 1：需求澄清（grilling）
- **本阶段读取的 skill 文件**：
  - `/Users/jiani/.agents/skills/grilling/SKILL.md`
  - `/Users/jiani/.agents/skills/domain-modeling/SKILL.md`
- **本阶段即将产出**：`docs/decisions.md`、`GLOSSARY.md`、`docs/adr/*.md`

在落定领域模型与 ADR 前，请确认以下 5 个影响架构的关键决策（直接回复“全部按推荐”或逐题指定调整）：

---

❓ **Q1** - **双层防线融合与 AI 消歧权限**：当 L1 规则命中“阻断（`block`）”项时，L2 AI 是否允许将其彻底豁免/降级？如果 AI 离线、超时或输出未通过 schema 校验怎么处理？

➡️ **推荐答案**：**分层消歧权限 + fail-closed**。每条 L1 规则带 `disambiguable: boolean`（“最好/第一/顶级”等语境敏感词设为 `true`；“包治百病/稳赚不赔”等绝对红线设为 `false`）。仅当 `disambiguable=true` 且 L2 给出置信度 `≥ 0.85` 的豁免理由与原文引用时，才将该命中降级为 `exempted`（折叠展示、保留审计轨迹）；绝对红线禁止 AI 豁免；AI 离线、超时或校验失败时一律保留 L1 原级别拦截。

---

❓ **Q2** - **文本归一化范围与原文位置映射**：为了拦截空格、符号分隔、全半角、形近字等绕过手段，归一化做到哪一层，如何保证高亮和“一键替换”不偏位？

➡️ **推荐答案**：**字符级偏移映射表（Offset Map）+ 四类归一化**。在 `app/` 纯函数中实现：① 全角转半角与大小写统一、② 零宽字符与常见分隔符（空格/点/斜杠/星号/下划线）剥离、③ 常见繁简与形近字映射表、④ 少量通用高频变体映射（严禁耦合评测集专属词）。每个归一化字符保留原文 `[origStart, origEnd]` 区间，保证高亮定位和一键替换精确作用于原文。

---

❓ **Q3** - **发布门禁与“绕过发布次数”采集口径**：`BRIEF.md` 要求“只有阻断禁止发布”，同时评测指标里又包含线上信号“绕过发布次数”。存在未解决的阻断项时，UI 是否完全禁止点击发布？

➡️ **推荐答案**：**主按钮强制禁用 + 受控“申请特批/误报申诉”通道**。只要存在未解决的 `block` 项，主「确认发布」按钮强制 `disabled`；同时提供次级「标记误报 / 申请特批绕过」弹窗（必填理由、写入审计日志并递增 `bypass_count`），既守住红线门禁，又能真实采集线上绕过信号。`warn`（提醒）与 `suggest`（建议）不卡发布流程。

---

❓ **Q4** - **本地持久化与规则健康度看板口径**：本地演示环境下，白名单新增、误报标记、检查记录与规则健康度指标（命中数、误报率、消歧降级率）如何持久化？

➡️ **推荐答案**：**本地 JSON 运行态文件（`app/data/runtime/`，已 `.gitignore`）+ 默认种子数据**。零外部数据库依赖，重启不丢失演示操作，并提供「重置演示数据」按钮。看板按规则展示命中数、误报标记数、误报率、AI 消歧降级数；当某条规则 `误报率 > 10% 且命中 >= 5` 时高亮提示“建议调优或加入白名单”。

---

❓ **Q5** - **Dify Workflow 节点划分**：按你的要求接入 Dify Cloud Workflow（复用工作区已安装的 Gemini 模型供应商插件）。是否将“隐晦虚假宣传/品牌调性审查”与“L1 命中上下文消歧”合并为单个 Workflow，由 `app/` 做统一 Zod 校验与守卫？

➡️ **推荐答案**：**单个 Dify Workflow（`dify/compliance-l2-review.yml`）**。输入 `{ originalText, l1HitsJson, brandToneRules, mode }`，内部用 Gemini 节点一次返回结构化 JSON（`semanticIssues[]` + `disambiguations[]`）。`app/` 统一通过 `LLMProvider` 接口（`AI_PROVIDER=mock|openai|dify`）调用，并对所有返回结果执行相同的 Zod schema 与硬约束守卫（缺依据/缺解释拦截、不可消歧规则拒绝豁免）。

---

请确认以上 5 个问题（例如回复“全部同意”或指出需要调整的编号）。

---

## 🧑 用户（2026-12-26 08:51 UTC）

全部按推荐。补充确认：进入阶段 2 写 spec 时，明确禁止把评测负例专属词写死进 L1 词典或消歧规则，并单独设计 holdout 评测集。

## 🤖 助手

<details><summary>执行过的工具调用（26）</summary>

- write_file
- write_file
- write_file
- write_file
- write_file
- read_file
- read_file
- read_file
- read_file
- read_file
- read_file
- update_steps
- run_command：Commit phase 1 and check node/npm
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- run_command：Install Next.js and dev dependencies

</details>

正在 `app/` 下安装 Next.js、TypeScript、Tailwind、Zod 与 Vitest 依赖，完成后立即提交阶段 2 产物并向你展示 **Gate 1（Spec 与原型）** 审查摘要。

## 🤖 助手

<details><summary>执行过的工具调用（1）</summary>

- run_command：Commit phase 2 spec and prototype

</details>

已完成**阶段 1（需求澄清）**与**阶段 2（Spec 与原型）**，现停在 **Gate 1** 请你确认。

### 本阶段读取的 skill 文件
- 阶段 2：
  - `/Users/jiani/.agents/skills/to-spec/SKILL.md`
  - `/Users/jiani/.agents/skills/ai-agent-spec/SKILL.md`
  - `/Users/jiani/.agents/skills/statechart/SKILL.md`
  - `/Users/jiani/.agents/skills/agent-eval/SKILL.md`
  - `/Users/jiani/.agents/skills/prototype/SKILL.md`
  - `/Users/jiani/.agents/skills/frontend-design/SKILL.md`

### 产出文件（已本地提交 `5928be3`）
- [decisions.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/decisions.md)、[GLOSSARY.md](file:///Users/jiani/AIcoding/q5-content-compliance/GLOSSARY.md)、[ADR-0001](file:///Users/jiani/AIcoding/q5-content-compliance/docs/adr/0001-dual-layer-fail-closed-disambiguation.md)、[ADR-0002](file:///Users/jiani/AIcoding/q5-content-compliance/docs/adr/0002-offset-map-text-normalization.md)、[ADR-0003](file:///Users/jiani/AIcoding/q5-content-compliance/docs/adr/0003-hybrid-dify-workflow-with-local-guards.md)
- [spec.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/specs/content-compliance/spec.md)
- [notes.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/prototype/notes.md)
- [page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/(prototype)/prototype/page.tsx)

---

### Spec 核心摘要

#### 1. Chatflow（Workflow 固定路径）
```mermaid
flowchart LR
    In["待审稿件 Draft"] --> N1["[D] 文本归一化 + Offset Map"]
    N1 --> N2["[D] 白名单过滤 + L1 规则引擎"]
    N2 --> G_Off{"[G] AI 离线开关 / 可用性检查"}
    G_Off -->|离线或不可用| N5["[D] 仅保留 L1 结果（fail-closed）"]
    G_Off -->|在线| N3["[L] L2 语义审查与上下文消歧\n(Dify Workflow / Gemini / Mock)"]
    N3 --> G1{"[G] Zod Schema + 证据非空 +\ndisambiguable 权限守卫"}
    G1 -->|校验通过| N4["[D] 结果合并、去重与级别降级"]
    G1 -->|校验失败或超时| N5
    N4 --> N6["[D] 发布门禁判定 + Trace 记录"]
    N5 --> N6
    N6 --> H1["[H] 运营处理：一键替换 / 标记误报 / 发布 / 特批绕过"]
```

#### 2. 约束 → 强制点映射表
| 硬约束 | 代码层强制点 | 对应测试 | 评测指标与阈值 |
| :--- | :--- | :--- | :--- |
| 1. AI 不能是唯一防线，必须有规则引擎兜底 | 固定先跑 L1；AI 离线/超时/异常/schema 失败一律 fail-closed；`disambiguable=false` 硬红线禁止 AI 豁免 | `tests/check-pipeline.test.ts` + Playwright 场景 5 | Invariant：红线漏检数（含 AI 离线）`= 0` |
| 2. 要能解释“为什么判定不合规” | 强制校验 `clause` 与 `explanation` 非空；`[G]` 守卫过滤无依据/幻觉 quote 条目 | `tests/guards.test.ts` | Invariant：缺依据/缺解释条目 `= 0` |
| 3. 误报率太高运营就会绕过系统 | 可消歧规则经 AI 降级为 `exempted` 并折叠；仅 `block` 禁发；白名单优先；误报标记与规则健康度预警 | `tests/disambiguation.test.ts`、`tests/feedback-health.test.ts` | Quality：阻断误报率 `≤ 3%`、消歧准确率 `≥ 0.90`；线上信号：`fpRate`、`bypassCount` |

#### 3. 评测集与反泄漏设计
- **已明确写入 Spec 的反泄漏要求**：严禁把评测负例或 `holdout` 专属词写死进 L1 词典、归一化映射表或消歧规则/Mock 逻辑；few-shot 与评测集严格隔离。
- **`dev.jsonl`（24 条）**：红线 6 + 变体绕过 6 + 隐晦虚假/调性 4 + 负例/误报陷阱 8（33.3%）。
- **`holdout.jsonl`（16 条，不参与调参）**：红线 4 + 变体绕过 3 + 隐晦虚假/调性 3 + 负例/误报陷阱 6（37.5%）。
- 报告将分开展示 **Dev vs Holdout**，以及 **Mock vs 真实模型/Dify**。

---

### 原型预览命令
```bash
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm run dev
```
启动后访问 `http://localhost:3005/prototype`，可点击切换 4 类场景、勾选「AI 离线兜底」体验 fail-closed 拦截、测试一键替换、标记误报与折叠「已豁免」区域。

**Gate 1**：如果 Spec 和交互原型符合预期，请回复 **“确认”**，我将进入阶段 3（拆票与开发，并在写完 Dify DSL 后再次停下给你导入、发布和填 Key 的步骤）。

---

## 🧑 用户（2026-12-26 08:55 UTC）

确认，进入阶段 3。注意：
1. 进入阶段 3 前先实际读取该阶段要用的每一个 SKILL.md（to-tickets、implement-spec、tdd、typescript-best-practices、frontend-design、code-review），并在阶段汇报中列出实际读取的文件路径。
2. 所有评测集（dev + holdout）严格与业务代码/Mock 规则隔离，禁止硬编码任何评测词或用例 ID。
3. 如本项目需接入 Dify Workflow（Q1 / Q5），写完 DSL 后停下给我导入、发布和填 Key 的步骤；Q2 / Q3 保持默认 Mock + OpenAI Provider，直接推进到阶段 4 完成并停在 Gate 2。

## 🤖 助手

<details><summary>执行过的工具调用（44）</summary>

- update_steps
- read_file
- read_file
- read_file
- read_file
- read_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- edit_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- run_command：Run tests, eval dry-run, and production build

</details>

单元测试（3 个文件 / 12 项用例）与 `npm run eval` 空跑均已通过，正在执行 `next build` 生产构建，完成后立即提交阶段 3 代码与 Dify DSL 并停下给你 Dify 导入、发布和填 Key 的步骤。

## 🤖 助手

<details><summary>执行过的工具调用（8）</summary>

- write_file
- edit_file
- edit_file
- edit_file
- edit_file
- edit_file
- edit_file
- run_command：Commit phase 3 implementation and Dify DSL

</details>

阶段 3 的拆票、核心开发、界面与 Dify Workflow DSL 均已完成并通过本地验证（提交 `1a3808a`）。按流程约定，现停下请你完成 Dify Cloud 导入、发布与填入 Key。

### 本阶段读取的 skill 文件
- `/Users/jiani/.agents/skills/to-tickets/SKILL.md`
- `/Users/jiani/.agents/skills/implement-spec/SKILL.md`
- `/Users/jiani/.agents/skills/tdd/SKILL.md`
- `/Users/jiani/.agents/skills/typescript-best-practices/SKILL.md`
- `/Users/jiani/.agents/skills/frontend-design/SKILL.md`
- `/Users/jiani/.agents/skills/code-review/SKILL.md`

### 本阶段核心产出
- Tickets：[01~06](file:///Users/jiani/AIcoding/q5-content-compliance/docs/specs/content-compliance/tickets/)
- 核心引擎与守卫：[normalizer.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/normalizer.ts)、[rules.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/rules.ts)、[l2-guard.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/guards/l2-guard.ts)、[pipeline.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/pipeline.ts)、[store.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/store.ts)
- Prompt 与 Provider：[l2-review.md](file:///Users/jiani/AIcoding/q5-content-compliance/app/prompts/l2-review.md)、[mock.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/providers/mock.ts)、[openai.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/providers/openai.ts)、[dify.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/providers/dify.ts)
- 页面与 API：[page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/page.tsx)（`/` 审稿工作台）、[health/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/health/page.tsx)、[eval/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/eval/page.tsx)、`/api/{check,feedback,whitelist,publish,rules/health,eval-report}`
- Dify Workflow：[compliance-l2-review.yml](file:///Users/jiani/AIcoding/q5-content-compliance/dify/compliance-l2-review.yml)、[dify/README.md](file:///Users/jiani/AIcoding/q5-content-compliance/dify/README.md)

### 本轮实跑验证输出
- `npm test`：3 个测试文件 / **12 项测试全部通过**（`998ms`）
- `npm run eval`：`[eval] dry-run ok (provider=mock).`
- `npm run build`：Next.js 15.5.31 编译、TypeScript 校验与静态页面生成（13/13）全部通过。

---

### Dify Cloud 导入、发布与配置步骤（必须人工完成）

> 工作区已装好 Gemini 模型供应商插件，直接复用，**请勿重复安装**；API Key 明文**请勿发在对话中**，仅写入本地已被 `.gitignore` 忽略的 `app/.env.local`。

1. 登录 [Dify Cloud](https://cloud.dify.ai)，进入「工作室」→「导入 DSL 文件」，选择：
   `/Users/jiani/AIcoding/q5-content-compliance/dify/compliance-l2-review.yml`
   （若导入报版本错误，在 Dify Cloud 导出一个空白 Workflow 的 DSL 发给我，我按该模板重写。）
2. 打开导入的 `compliance-l2-review` 应用，点击中间的 **「L2 语义审查与上下文消歧 (Gemini)」** LLM 节点，选择工作区已安装的 Gemini 模型（推荐 `gemini-2.0-flash` 或当前可用的 Gemini Flash 模型），确认 `temperature = 0`。
3. 点击右上角 **「发布」→「更新」**。
4. 在左侧「访问 API」→「API 密钥」生成新密钥。
5. 创建 `/Users/jiani/AIcoding/q5-content-compliance/app/.env.local` 并填入：
   ```env
   AI_PROVIDER=dify
   DIFY_BASE_URL=https://api.dify.ai/v1
   DIFY_API_KEY_COMPLIANCE_L2=<你的 Dify API Key>
   ```

完成后请回复 **“已发布并填好 Key”**（勿粘贴 Key 明文），我会立即推进阶段 4 并实跑 Mock + Dify 评测；如果你希望先用 Mock 跑完阶段 4~5，请回复 **“暂不接 Dify，先用 Mock”**。

---

## 🧑 用户（2026-12-26 09:01 UTC）

Dify Cloud 工作区已登录且已装好 Gemini 模型供应商插件，无需重复安装、无需新建知识库。请先在 Mock 模式下推进阶段 4（或等你导入完一起跑），同时在右侧浏览器打开 https://cloud.dify.ai 导入 dify/ 下的 DSL、将 LLM 节点设为 Gemini 3.5 Flash-Lite 并发布。到「创建 API 密钥」弹窗时停下，我点「复制」后你用 pbpaste 写入 app/.env.local 再跑真实 Dify 评测。

## 🤖 助手

<details><summary>执行过的工具调用（13）</summary>

- update_steps
- run_command：Stage Dify DSL file for browser upload
- read_file
- read_file
- read_file
- read_file
- invoke_subagent
- write_file
- write_file
- run_command：Run Mock evaluation on dev and holdout sets
- run_command：Save baseline.json and check Playwright
- write_file
- run_command：Run Playwright scenarios and capture screenshots

</details>

Mock 评测（`dev` 24 条 + `holdout` 16 条）已全部通过并写入 `eval/baseline.json` 与 `eval/report.md`；Playwright 正在完成 5 个预置场景及看板截图；同时右侧浏览器助手正在 Dify Cloud 导入 `compliance-l2-review.yml`、配置 **Gemini 3.5 Flash-Lite** 并发布。完成后我将立即向你汇报。

## 🤖 助手

<details><summary>执行过的工具调用（2）</summary>

- read_file
- read_file

</details>

Playwright 已完成 5 个预置场景及 `/health`、`/eval` 共 7 张截图（已目检 `01-redline.png` 与 `03-trap.png`，高亮位置、硬红线标记、消歧折叠与发布门禁状态均准确清晰）。正在等待右侧浏览器助手完成 Dify Cloud 导入与发布并停在「创建 API 密钥」弹窗。

## 🤖 助手

已在 Dify Cloud（`https://cloud.dify.ai`）完成以下操作：

1. 成功导入 [compliance-l2-review.yml](file:///Users/jiani/AIcoding/q5-content-compliance/dify/compliance-l2-review.yml)（导入时仅有“DSL 版本差异可能影响部分功能表现”的非阻断提示）。
2. 将 LLM 节点切换为工作区已安装的 **`Gemini 3.5 Flash-Lite`**（该模型不支持 `temperature`，界面已自动移除无效参数）。
3. 已完成**发布**，并停留在 **「API 密钥已创建」** 弹窗界面（未读取或复制任何明文密钥）。

请你在右侧浏览器点击弹窗中的 **「复制」** 按钮，然后回复我 **“已复制”**（请不要把 Key 粘贴到对话中）。我将直接用 `pbpaste` 写入已被 `.gitignore` 忽略的 `app/.env.local`，并立即跑真实 Dify 评测！

---

## 🧑 用户（2026-12-26 09:09 UTC）

已复制

## 🤖 助手

<details><summary>执行过的工具调用（3）</summary>

- run_command：Write app/.env.local from clipboard safely
- edit_file
- run_command：Run real Dify evaluation on dev and holdout sets

</details>

已从剪贴板安全写入 `app/.env.local`（28 字符，权限 `600`，已确认被 `.gitignore` 忽略，未在对话中显示明文）。正在执行真实 **Dify Cloud（`Gemini 3.5 Flash-Lite`）** 全量评测（`dev` 24 条 + `holdout` 16 条），完成后立即向你汇报 **Gate 2** 双表对比报告（Mock vs Dify）。

## 🤖 助手

<details><summary>执行过的工具调用（5）</summary>

- run_command：Diagnose hold-trap-01 Dify trace
- write_file
- write_file
- edit_file
- run_command：Verify tests and production build before Gate 2

</details>

正在完成 Gate 2 前的最终构建验证（`npm test` 已通过 12/12），完成后立即提交阶段 4 产物并向你展示 **Gate 2** 完整评测报告与截图清单。

## 🤖 助手

<details><summary>执行过的工具调用（1）</summary>

- run_command：Commit phase 4 eval reports and screenshots

</details>

已完成**阶段 4（测试与评测）**，现停在 **Gate 2** 请你确认（提交 `90ec681`）。

### 本阶段读取的 skill 文件
- `/Users/jiani/.agents/skills/agent-eval/SKILL.md`
- `/Users/jiani/.agents/skills/benchmark-checklist/SKILL.md`
- `/Users/jiani/.agents/skills/principle-explain-the-number/SKILL.md`
- `/Users/jiani/.agents/skills/webapp-testing/SKILL.md`
- `/Users/jiani/.agents/skills/verification-before-completion/SKILL.md`

### 本轮实跑验证输出
- `npm test`：3 个测试文件 / **12 项测试全部通过**（`824ms`）
- `npm run build`：Next.js 15.5.31 生产构建、TypeScript 校验与静态页面生成（13/13）全部通过
- `npm run eval`（Mock）：全量通过，已写入 [baseline.json](file:///Users/jiani/AIcoding/q5-content-compliance/eval/baseline.json)
- `npm run eval -- --provider=dify`（真实 Dify Cloud · **`Gemini 3.5 Flash-Lite`**）：耗时 67s，结果已写入 [report.md](file:///Users/jiani/AIcoding/q5-content-compliance/eval/report.md)

---

### 核心评测结果（Mock 与真实 Dify 分表、`dev` 与 `holdout` 分列）

#### 表 1：Mock Provider（验证管道、守卫与兜底逻辑）
| 类型 | 指标 | 阈值 | dev（24 条） | holdout（16 条） | 是否达标 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / 离线） | `= 0` | `0 / 0` | `0 / 0` | PASS |
| Invariant | 缺依据/解释条目数 | `= 0` | `0` | `0` | PASS |
| Quality | 变体绕过检出率 | `≥ 95.0%` | `100.0%` | `100.0%` | PASS |
| Quality | 合规样本阻断误报率（FPR） | `≤ 3.0%` | `0.0%` | `0.0%` | PASS |
| Quality | Precision / Recall | `≥ 85% / ≥ 85%` | `100.0% / 100.0%` | `100.0% / 100.0%` | PASS |
| Quality | 消歧准确率 | `≥ 90.0%` | `100.0%` | `100.0%` | PASS |
| Perf | 单条平均耗时 | 参考值 | `0.4ms` | `0.1ms` | - |

#### 表 2：真实 Dify Cloud Workflow（`Gemini 3.5 Flash-Lite`）
| 类型 | 指标 | 阈值 | dev（24 条） | holdout（16 条） | 是否达标 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Invariant | 红线漏检数（在线 / 离线） | `= 0` | `0 / 0` | `0 / 0` | PASS |
| Invariant | 缺依据/解释条目数 | `= 0` | `0` | `0` | PASS |
| Quality | 变体绕过检出率 | `≥ 95.0%` | `100.0%` | `100.0%` | PASS |
| Quality | 合规样本阻断误报率（FPR） | `≤ 3.0%` | `0.0%` | `0.0%` | PASS |
| Quality | Precision / Recall | `≥ 85% / ≥ 85%` | `100.0% / 100.0%` | **`80.0% / 80.0%`** | **WARN** |
| Quality | 消歧准确率 | `≥ 90.0%` | `100.0%` | **`33.3%`** | **WARN** |
| Perf | 单条平均耗时 | 参考值 | `1866.46ms` | `1370.1ms` | - |

#### 未达标项与证据解读（严守反泄漏，未针对 holdout 硬编码调参）
- `hold-sem-02`、`hold-sem-03`：隐晦语义/调性问题在单轮盲测中未检出。
- `hold-trap-01`、`hold-trap-03`：否定语境消歧首轮未豁免。经单条复测 `hold-trap-01` 证实，`Gemini 3.5 Flash-Lite` 在 Dify 上不支持 `temperature=0` 导致采样波动（复测返回 `negation` / `confidence: 0.99` / `canPublish: true`，`traceId: tr-cff7da3c`，耗时 `2500.96ms`，`588` tokens）。

---

### Playwright 截图清单（`docs/demo/screenshots/`）
- [01-redline.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/01-redline.png)（典型红线与空格绕过）
- [02-semantic.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/02-semantic.png)（隐晦虚假/调性偏离）
- [03-trap.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/03-trap.png)（误报陷阱消歧与折叠）
- [04-clean.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/04-clean.png)（合规文案直接通过）
- [05-offline.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/05-offline.png)（AI 离线 fail-closed 兜底）
- [06-health-dashboard.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/06-health-dashboard.png)（规则健康度与白名单看板）
- [07-eval-report.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/07-eval-report.png)（只读评测报告页）

**Gate 2**：请回复 **“确认”**，我将进入阶段 5（编写 `README.md`、`docs/demo/script.md`、`docs/retro.md` 并完成最终本地提交与调试清单）。

---

## 🧑 用户（2026-12-26 09:13 UTC）

确认 Gate 2，进入阶段 5。进入前先实读 technical-writing、unslop、retro 的 SKILL.md 并列出路径。把“Dify 上 Gemini 3.5 Flash-Lite 不支持 temperature=0 导致 holdout 消歧波动，以及单条耗时拆分（L1 规则 <1ms vs L2 AI ~2.5s）”作为真实观察写进 README。

## 🤖 助手

<details><summary>执行过的工具调用（10）</summary>

- update_steps
- read_file
- read_file
- read_file
- write_file
- write_file
- write_file
- write_file
- update_steps
- run_command：Commit phase 5 docs and verify root layout

</details>

已完成**阶段 5（文档、交付与复盘）**并完成最终本地提交（`1063835`），项目阶段 0 → 5 全部结束。

### 本阶段读取的 skill 文件
- `/Users/jiani/.agents/skills/technical-writing/SKILL.md`
- `/Users/jiani/.agents/skills/unslop/SKILL.md`
- `/Users/jiani/.agents/skills/retro/SKILL.md`

### 阶段 5 产出
- [README.md](file:///Users/jiani/AIcoding/q5-content-compliance/README.md)：一键启动、架构图、Chatflow、约束 → 强制点映射表、Mock 与真实 Dify（`Gemini 3.5 Flash-Lite`）双表评测、实测观察（含不支持 `temperature=0` 导致的 `holdout` 消歧波动与单条耗时拆分 L1 `< 1ms` vs L2 `~2.5s`）、Trade-off 与生产化差距
- [script.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/script.md)：3~5 分钟演示脚本
- [retro.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/retro.md)：项目复盘与改进项
- [progress.md](file:///Users/jiani/AIcoding/q5-content-compliance/docs/progress.md)：全部 6 个阶段已标记完成

---

### 提交历史与目录核验
- 根目录仅保留 `.gitignore`、`AGENTS.md`、`BRIEF.md`、`GLOSSARY.md`、`PROMPT.md`、`README.md` 与 `app/`、`dify/`、`docs/`、`eval/` 四个顶层目录（`app/.env.local` 已被 `.gitignore` 忽略，未入库）。
- 仅本地 commit，无远端、无 push：
  - `e398d33` `chore(phase-0): initialize repo structure and agent skills config`
  - `97be2f4` `docs(phase-1): add grilling decisions, glossary, and ADRs`
  - `5928be3` `docs(phase-2): add spec with AI agent sections, statechart, eval design, and UI prototype`
  - `1a3808a` `feat(phase-3): implement compliance pipeline, guards, providers, UI, and Dify DSL`
  - `90ec681` `test(phase-4): add dev/holdout datasets, mock & real Dify eval reports, and E2E screenshots`
  - `1063835` `docs(phase-5): add README, demo script, and retrospective`

---

### 本地调试与验收清单

```bash
# 1. 启动服务（端口 3005，已配置 app/.env.local 时自动走真实 Dify Cloud）
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm run dev

# 2. 运行单元测试
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm test

# 3. 运行评测（Mock / 真实 Dify）
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm run eval
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm run eval -- --provider=dify

# 4. 生产构建校验
cd /Users/jiani/AIcoding/q5-content-compliance/app && npm run build
```

场景验证路径（`http://localhost:3005`）：
1. **典型红线与绕过**：确认 `全 网 第 一` 精确高亮、`彻底治愈` 标为硬红线且主「确认发布」禁用；点「一键替换」后阻断清零恢复可发布。
2. **隐晦虚假/调性**：确认 L2 检出功效暗示与贬损竞品，且 `warn`/`suggest` 不卡发布。
3. **误报陷阱消歧**：展开「已豁免 / AI 消歧折叠」，确认否定语境降级保留引证、《最佳拍档》走白名单放行。
4. **合规文案**：确认零误报、直接允许发布。
5. **AI 离线兜底 / 故障模拟**：勾选「AI 离线」或切换「模拟：尝试豁免硬红线」，展开 Trace 确认 `fallbackReason` 与 `guardDropReasons`。
6. **看板与报告**：访问 `/health` 查看命中率、误报率、特批绕过次数与白名单管理；访问 `/eval` 查看只读评测报告。

---

## 🧑 用户（2026-12-26 09:51 UTC）

请一次性完成三项升级（最后重跑验证并本地 commit，禁止 push）：

### 任务 A：按 B 端设计规范重做前端视觉与布局
1. 先实际读取 `/Users/jiani/.agents/skills/b-end-design-spec/SKILL.md`。
2. 按该规范（Ant Design 风格 Tokens、主色 `#006665`、中性背景 `#f5f5f5`/纯白卡片、规范字体字号与间距、标准按钮/Tag/Alert/表格样式）重做 `app/` 的前端视觉与布局；不要改动 `app/.env.local` 与后端核心 API。
3. 突出运营审核台清爽专业感：顶部导航 + 样例与 AI 离线开关工具栏 + 左编辑器（红/黄/蓝风险高亮清晰）+ 右可解释问题卡片与「一键替换」按钮 + `/health` 规则健康度与误报率表格看板 + `/eval` 报告页。

### 任务 B：加固 `l2-guard.ts` 引文匹配（防止 Dify 标点/空格差异误丢结果）
- 在 `app/src/lib/guards/l2-guard.ts` 中，校验 `semanticIssues[].quote` 与 `disambiguations[].evidenceQuote` 时，先做空白与全/半角标点归一化匹配，并把匹配位置映射回原文起止下标（仍必须真实存在于原文中，**禁止放过伪造引文**）；补对应 Vitest 单测。

### 任务 C：脱敏化业务场景升级（对应“大数据平台社群运营与版本上线公告”）
- **严格脱敏**：禁止出现真实公司名、真实内部产品名、人名或链接，统一使用虚构平台「星云数智平台 DataCloud」。
- 将 4 个预置运营文案贴近真实 B 端产品社群运营场景：① 版本发布推广稿中混入广告法极限词与变体绕过（如 `行 业 第 一`、`100% 零 故 障`）；② 隐晦夸大性能承诺/制造焦虑的社群话术（无明显违禁词，靠 L2 语义抓出）；③ 误报陷阱文案（含“我们从不自称行业第一”“对比《最佳架构实践》白皮书”等否定/引用语境，由 L2 自动消歧豁免）；④ 规范合规的版本更新公告（直接绿灯放行）。
- 保持 L1 规则兜底、Offset Map 偏移映射、`disambiguable` 硬红线禁豁免、`/health` 误报率看板与 `dev/holdout` 隔离不变。

### 验证与提交
- 重跑 `npm test`、`npm run eval`、`npm run build` 与 Playwright E2E（覆盖更新 `docs/demo/screenshots/`）。
- 本地 commit（`feat: upgrade B-end UI, harden l2-guard, and add sanitized community-ops scenarios`），禁止 push，贴出实跑输出与截图路径。

## 🤖 助手

<details><summary>执行过的工具调用（21）</summary>

- update_steps
- read_file
- read_file
- read_file
- update_steps
- write_file
- edit_file
- edit_file
- edit_file
- write_file
- edit_file
- update_steps
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- update_steps
- run_command：Run tests, Mock eval, and Next.js build

</details>

`npm test`（含新增的引文归一化与伪造引文拦截单测）与 `npm run eval -- --provider=mock` 均已通过，正在执行 `next build`，完成后立即运行 Playwright 重新截取全部 7 张 B 端界面截图并提交。

## 🤖 助手

<details><summary>执行过的工具调用（1）</summary>

- run_command：Restore dual-table report and capture Playwright screenshots

</details>

`next build` 已通过，正在运行 Playwright 重新截取全部 7 张新版 `#006665` B 端 UI 截图（覆盖更新 `docs/demo/screenshots/`），完成后立即目检并本地提交。

## 🤖 助手

<details><summary>执行过的工具调用（6）</summary>

- read_file
- read_file
- read_file
- run_command：Check if a stale server is listening on 3005
- edit_file
- run_command：Restart cleanly and recapture Playwright screenshots

</details>

已检测到并清理 `3005` 端口上残留的旧服务进程（PID `38513`，导致旧版 CSS chunk 404），正在基于最新构建重新运行 Playwright 截取全部 7 张截图。

## 🤖 助手

<details><summary>执行过的工具调用（2）</summary>

- run_command：Diagnose port 3005 start behavior
- run_command：Clean build and recapture Playwright screenshots

</details>

已定位原因为旧版 `next dev` 并发修改了 `.next/` 导致 `vendor-chunks` 缺失，正在执行 `rm -rf .next && npm run build` 干净重建并重新运行 Playwright 截取全部 7 张截图。

## 🤖 助手

<details><summary>执行过的工具调用（6）</summary>

- read_file
- read_file
- read_file
- read_file
- update_steps
- run_command：Commit B-end UI upgrade and hardened guard

</details>

三项升级已全部完成并通过验证，已本地提交（`6ef48c7`，未 push）。

### 本次实际读取的 skill
- `/Users/jiani/.agents/skills/b-end-design-spec/SKILL.md`

### 完成内容
1. **任务 A：按 B 端设计规范重做前端视觉与布局**（未改动 `app/.env.local` 与后端核心 API）
   - [globals.css](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/globals.css)：配置主色 `#006665`（悬浮 `#26a8a6`、点击 `#005251`、浅底 `#e6f7f7`）、中性背景 `#f5f5f5`、纯白卡片与 Ant Design 功能色（`#52c41a` / `#faad14` / `#f5222d`）。
   - [TopNav.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/components/TopNav.tsx)：`64px` 深色顶导（`#1f1f1f`）+ `48px` 面包屑栏（`#fafafa`）。
   - [page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/page.tsx)：顶部样例与 AI 离线/故障模拟工具栏 + 左编辑器（红/黄/蓝/青绿分级高亮）+ 右可解释问题卡片与 `#006665`「一键替换」按钮 + 底部标准门禁栏（次要在左、主按钮在右）。
   - [health/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/health/page.tsx)、[eval/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/eval/page.tsx)：4 KPI 卡片、标准 `54px` 行高右对齐数字表格、白名单 `#e6f7f7` Tag 管理与只读评测报告页。

2. **任务 B：加固 `l2-guard.ts` 引文匹配**
   - [l2-guard.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/guards/l2-guard.ts)：新增 `findQuoteSpanInText`，在校验 `semanticIssues[].quote` 与 `disambiguations[].evidenceQuote` 时先精确匹配，未命中则执行空白与全/半角标点归一化并反查原文起止下标；伪造引文依然直接丢弃。
   - [guards-pipeline.test.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/tests/guards-pipeline.test.ts)：补充了空白/全半角标点差异引文命中映射、以及伪造引文拦截 2 项单测。

3. **任务 C：脱敏化业务场景升级（「星云数智平台 DataCloud」）**
   - [scenarios.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/scenarios.ts)：全部 5 个场景改为虚构平台「星云数智平台 DataCloud」的社群运营与版本公告（含 `行 业 第 一`、`100% 零 故 障`、隐晦夸大/焦虑话术、“我们从不自称行业第一”与《最佳架构实践》误报陷阱、合规更新公告、AI 离线兜底）。
   - [rules.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/core/rules.ts)：`rule-guar-01` 补充通用 SLA 硬红线正则（`100%零故障|零故障|绝对零故障|永不宕机`），保持 `disambiguable: false` 与 `dev/holdout` 严格隔离。
   - [mock.ts](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/lib/providers/mock.ts)：仅补充通用否定词（`不自称`）与通用 B 端夸大/催促句式正则。

### 实跑验证输出
- `npm test`：3 个测试文件 / **14 项测试全部通过**（`894ms`）
- `npm run eval -- --provider=mock`：`dev` 24 条 / `holdout` 16 条全部 **PASS**（已恢复保留双表对比的 `eval/report.md`）
- `rm -rf .next && npm run build`：Next.js 15.5.31 干净构建、TypeScript 校验与静态页面生成（13/13）全部通过
- Playwright E2E（真实接入 `dify` / `Gemini 3.5 Flash-Lite`）：已覆盖更新全部 7 张截图并目检确认（场景 1 `dify 2405.12ms` 抓出 `行 业 第 一`、`100% 零 故 障` 与 `重磅上线`；场景 2 `dify 2574.12ms` 抓出 3 处焦虑/夸大表达；场景 3 `dify 1945.8ms` 同时豁免“行业第一”和“最佳”并允许发布）

### 更新后的截图路径
- [01-redline.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/01-redline.png)
- [02-semantic.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/02-semantic.png)
- [03-trap.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/03-trap.png)
- [04-clean.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/04-clean.png)
- [05-offline.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/05-offline.png)
- [06-health-dashboard.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/06-health-dashboard.png)
- [07-eval-report.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/07-eval-report.png)

---

## 🧑 用户（2026-12-26 10:15 UTC）

请做一次纯粹的前端形态重构（不要改动归一化器、`rules.ts`、`l2-guard.ts`、后端 API、`app/.env.local` 和 `eval/` 数据），把项目改造成真正的「对话式 AI 助手」：
1. **主界面 `/` 改为 Chat-first 对话流**：
   - 极简顶栏（仅标题 + 轻量入口「新对话 / 规则健康 / 评测报告 / 调试」），主体居中聊天流（`max-w-[860px]`），底部固定多行输入框（支持粘贴待审稿件/运营公告发送）。
   - **对话内嵌合规审查卡**：用户发稿件后，AI 回复气泡内展示：① **原文高亮预览区**（红/黄/蓝下划线标出命中位置，清晰可读）；② **可解释问题列表**（来源、级别、法规依据、大白话解释、**「一键替换为合规文案」**、**「标记误报」**）；③ 被 L2 上下文消歧豁免的项折叠成一行灰色提示；④ 顶部简洁徽章标明「可发布」或「存在红线阻断」。
2. **去掉顶栏显眼的“演示数据 / 重置演示数据 / AI 离线开关”**：
   - 空对话时展示 4 张「贴一段文案试试」快捷卡片；「模拟 AI 离线」开关与重置按钮收进「调试」折叠菜单/弹窗。
3. **`/eval` 页面正式渲染**：
   - 禁止用 `<pre>` 输出原始 Markdown！用 `react-markdown` + `remark-gfm` 或结构化表格组件渲染清晰的指标卡片、表格、Mock vs 真实 Dify 双表与 `PASS`/`WARN` 标签。
4. 保持清爽克制的风格（白底 + `#f7f7f8` 浅灰画布 + 主色 `#006665` 点缀）。
5. 改完重跑 `npm test`、`npm run build` 和 Playwright E2E（更新 `docs/demo/screenshots/`），本地 commit（`refactor(ui): convert to chat-first AI assistant and render eval report`），禁止 push。

## 🤖 助手

<details><summary>执行过的工具调用（11）</summary>

- update_steps
- run_command：Install react-markdown and remark-gfm
- update_steps
- write_file
- write_file
- write_file
- write_file
- write_file
- write_file
- update_steps
- run_command：Run tests, clean build, and Playwright E2E

</details>

`npm test`（3 个文件 / 14 项）已通过，正在执行干净 `next build` 与 Playwright 对话流截图，完成后立即目检并本地提交。

## 🤖 助手

<details><summary>执行过的工具调用（5）</summary>

- run_command：Check port 3005 listener
- read_file
- edit_file
- edit_file
- run_command：Run Playwright E2E on isolated port 3015

</details>

已清理残留进程并将 `verify_scenarios.py` 改为使用隔离端口 `3015` 启动与进程组回收，正在截取全部 6 张对话式 AI 助手截图（已成功完成前 2 张）。

## 🤖 助手

<details><summary>执行过的工具调用（8）</summary>

- update_steps
- read_file
- read_file
- read_file
- read_file
- read_file
- update_steps
- run_command：Commit chat-first UI refactor and screenshots

</details>

已完成纯粹的前端形态重构并本地提交（`9627edf`，未 push），未改动归一化器、`rules.ts`、`l2-guard.ts`、后端 API、`app/.env.local` 与 `eval/` 数据。

### 重构要点
1. **Chat-first 对话式主界面**（[page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/page.tsx)）
   - 画布底色 `#f7f7f8` + 纯白卡片 + `#006665` 主色点缀，主体居中 `max-w-[860px]`，底部固定多行输入框（`Enter` 发送，`Shift + Enter` 换行）。
   - 空对话态展示 4 张「贴一段文案试试」脱敏场景快捷卡片；发送后 AI 回复气泡内嵌完整**合规审查卡**：顶部结论徽章（「可发布」或「存在红线阻断」）、① 原文红/黄/蓝下划线高亮预览、② 可解释问题列表（来源、级别、法规依据、通俗解释、「一键替换为合规文案」、「标记误报」）、③ L2 消歧豁免项折叠为一行灰色提示（可展开查看依据）、④ 发布/特批绕过按钮。
2. **极简顶栏与「调试」折叠菜单**（[TopNav.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/components/TopNav.tsx)）
   - 顶栏仅保留标题与「新对话 / 规则健康 / 评测报告 / 调试」轻量入口。
   - 「模拟 AI 离线」、故障注入模式、最近一次 Trace 与「重置本地统计与白名单」全部收进「调试」弹窗。
3. **`/eval` 报告页正式渲染**（[eval/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/eval/page.tsx)）
   - 移除 `<pre>` 原始 Markdown 输出，接入 `react-markdown` + `remark-gfm` 渲染概览指标卡、Mock vs 真实 Dify 双表、`PASS` 徽章与失败用例清单。
4. **`/health` 视觉统一**（[health/page.tsx](file:///Users/jiani/AIcoding/q5-content-compliance/app/src/app/health/page.tsx)）
   - 同步 `#f7f7f8` 画布与极简顶栏，重置按钮收进「调试」菜单。

### 验证结果
- `npm test`：3 个测试文件 / **14 项测试全部通过**（`2.22s`）
- `rm -rf .next && npm run build`：Next.js 15.5.31 干净构建与 TypeScript 校验全部通过（13/13 页面）
- Playwright E2E（已改为隔离端口 `3015` + 进程组回收，避免端口冲突）：真实接入 `dify` / `Gemini 3.5 Flash-Lite` 全部 6 张截图更新并目检确认

### 更新后的截图
- [01-empty-chat.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/01-empty-chat.png)（极简空对话态 + 4 张快捷卡片）
- [02-chat-redline.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/02-chat-redline.png)（对话内嵌审查卡 · 存在红线阻断）
- [03-chat-disambiguated.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/03-chat-disambiguated.png)（L2 消歧豁免 2 项 · 可发布）
- [04-debug-popover.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/04-debug-popover.png)（「调试」弹窗 · 离线开关 / Trace / 重置）
- [05-health-dashboard.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/05-health-dashboard.png)（规则健康度与白名单）
- [06-eval-report.png](file:///Users/jiani/AIcoding/q5-content-compliance/docs/demo/screenshots/06-eval-report.png)（渲染后的评测报告页）

---

## 🧑 用户（2026-12-26 10:31 UTC）

【方案二 · 公网 Multica 搭建】不要改动方案一的任何代码、Git 或 `.env.local`。
请在右侧浏览器打开公网 Multica（`https://multica.ai`，**严禁访问 `[公司内网域名]` 等任何公司内网地址**）。若未登录，停下提示我本人登录；登录后在我的个人工作台新建 1 个 Agent：

- **名称**：社群运营内容合规检查助手
- **定位**：面向 B 端虚构平台「星云数智平台 DataCloud」的社群运营与版本上线公告发布前合规审查。
- **Instructions / System Prompt**：
  1. 按三层视角检查：① 违禁词/变体绕过（广告法极限词、`行 业 第 一`、`100% 零 故 障` 等空格/符号绕过）；② 隐晦虚假宣传与品牌调性（无违禁词但过度承诺或制造焦虑）；③ 上下文消歧（识别“我们从不自称行业第一”“《最佳架构实践》白皮书”等否定/引用语境，标为「误报已豁免」；但绝对医疗/金融承诺红线禁止豁免）。
  2. 风险分级：仅 `block（红线阻断）` 建议禁止发布；`warn（风险提醒）` 与 `suggest（调性建议）` 不阻塞发布。
  3. 每条问题包含：原文片段 / 风险级别 / 判定依据 / 大白话解释 / 合规改写建议。
  4. 末尾附一段可直接复制的「合规改写后全文」。

创建后用一段混有 `行 业 第 一`、“我们从不自称行业第一”和夸大性能承诺的公告文案实测一次，并截图保存给我看。

## 🤖 助手

<details><summary>执行过的工具调用（1）</summary>

- invoke_subagent

</details>

已在右侧浏览器启动新任务，打开公网 Multica（`https://multica.ai`，不会访问任何内网地址）。若检测到未登录会立即停下请你登录；若已登录则直接创建「社群运营内容合规检查助手」并完成实测截图。期间不会改动方案一的任何代码、Git 或 `.env.local`。
