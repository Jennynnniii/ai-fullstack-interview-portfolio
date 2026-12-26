# 02: Security Gate 6类规则、通用降噪与风险分块

**What to build:** 实现确定性 `Security Gate` 完整 6 类高危规则（硬编码密钥/Token、SQL 拼接、命令注入、XSS、关闭 TLS 校验、敏感信息打日志）与通用上下文降噪（测试文件/注释/占位符降为 `suppressed`，高置信真实密钥前缀与私钥块永不降噪），同时实现超大 Diff 风险排序与 AI 分块。

**Blocked by:** 01-walking-skeleton

**Status:** done

- [ ] 6 类高危规则对真实代码新增行 100% 标记为 `blocking`。
- [ ] 降噪逻辑仅使用通用路径/注释/占位符特征，不包含任何评测用例词或 ID。
- [ ] 测试文件中的高置信真实密钥前缀（如 `AKIA`、`sk-`、`ghp_`、私钥块）仍强制 `blocking`。
- [ ] 超大 Diff 中 `AI Review` 按风险排序分块，但 `Security Gate` 始终全量扫描不截断。
- [ ] Vitest 单测逐类验证拦截、降噪与分块优先级。
