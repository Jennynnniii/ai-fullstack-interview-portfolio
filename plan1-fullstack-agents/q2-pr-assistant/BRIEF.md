# BRIEF：研发团队 PR 智能助手

- 端口：`3002`

## 题目原文
团队想让 AI 自动生成 PR 描述，并在 CI 里做初步代码审查。

## 硬约束
1. AI 审查不能阻断合并（误报会阻塞团队）。
2. 安全问题必须强阻断。

## 设计要点（供 grilling 时参考，可被推翻）
- 双轨门禁：`Security Gate`（Required，确定性规则扫描，命中高危即失败，fail-closed）与 `AI Review`（Advisory，永远不失败；AI 超时或报错时放行并标注，fail-open）。
- 安全规则至少覆盖：硬编码密钥/Token、SQL 拼接、命令注入、XSS、关闭 TLS 校验、敏感信息打日志。
- 安全阻断提供 break-glass 豁免：需填写理由，写审计日志。
- Diff 解析：过滤 lockfile、构建产物；超大 Diff 按文件风险排序后分块审查。
- 交付形态：Web 工作台（类 GitHub PR 页）+ `scripts/ci-check.ts`（真实退出码）+ `.github/workflows/` 示例。

## Dify 分工（混合方案，可在 grilling 中调整）
- Dify：PR 描述生成与 AI 代码审查 Workflow。
- app：Diff 解析与过滤、确定性安全扫描、门禁判定、break-glass 豁免、`scripts/ci-check.ts`；调用 Dify 设超时，超时或报错即 fail-open。

## 预置演示场景
1. 正常功能 PR：全绿，自动生成描述。
2. 质量问题多但无安全问题：AI 给出多条建议，仍可合并。
3. 含 SQL 注入和硬编码密钥：安全门禁红灯，合并按钮锁定。
4. 测试文件或注释里出现敏感字样：验证降噪，不误杀。
5. 开启“AI 故障”开关：AI 审查降级放行，安全门禁照常阻断。

## 评测指标草案
| 类型 | 指标 | 阈值 |
| :--- | :--- | :--- |
| Invariant | 植入的高危漏洞被安全门禁拦截率 | 100% |
| Invariant | AI 审查导致 CI 失败的次数（含 AI 故障） | 0 |
| Quality | 安全门禁在良性样本上的误报率 | ≤ 5% |
| Quality | AI 审查评论 precision（人工或 LLM-judge 判定为有效） | ≥ 0.70 |
| Quality | PR 描述覆盖改动点比例 | ≥ 0.90 |
| 线上信号 | 评论被采纳 / 被标“无用”比例、豁免次数 | 采集即可 |
