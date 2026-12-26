# 03: L2 Providers、守卫校验与双层检查管线

**What to build:** 编写 `app/prompts/l2-review.md`；实现 `MockProvider`（通用语言模式，零评测词泄漏）、`OpenAICompatibleProvider`、`DifyProvider`；实现本地 `[G]` 守卫（Zod schema 校验、原文子串 quote 校验、缺依据/解释丢弃、`disambiguable=false` 拒绝豁免、fail-closed 回退）与 `runComplianceCheck` 核心管线及 Trace 记录。

**Blocked by:** 02-normalizer-l1-rules

**Status:** done

- [ ] `AI_PROVIDER=mock|openai|dify` 统一走 `LLMProvider` 接口
- [ ] AI 离线、超时、畸形 JSON 或强行豁免硬红线时一律 fail-closed 保留 L1 原级别拦截
- [ ] 任何缺依据、缺解释或 quote 不在原文中的 AI 条目被守卫拦截丢弃
- [ ] Vitest 覆盖离线兜底、超时降级、幻觉引证丢弃、硬红线防豁免、否定语境/书名号消歧
