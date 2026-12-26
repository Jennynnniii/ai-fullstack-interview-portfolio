# 04: OpenAICompatibleProvider 与 DifyProvider 接入

**What to build:** 编写 `app/prompts/extract_crm_changes.md`（含版本号与独立虚构 few-shot）。实现 `OpenAICompatibleProvider`（使用 Vercel AI SDK `generateObject` + Zod）与 `DifyProvider`（读取 `DIFY_BASE_URL` 与 `DIFY_API_KEY_EXTRACT` 调用 Dify Workflow API），支持通过 `AI_PROVIDER=mock|openai|dify` 切换。所有外部输出统一经过 `app/` 的 Zod 校验与 `guardEvidenceAndDowngrade`。补充 `app/.env.example`。

**Blocked by:** 01-walking-skeleton

**Status:** ready-for-agent

- [ ] 未配置 Key 时调用 `openai` 或 `dify` 返回清晰诊断错误而非崩溃
- [ ] Mock 单测验证 `DifyProvider` 响应解析及非法/伪造输出的守卫拦截
- [ ] `app/prompts/extract_crm_changes.md` 与评测集实体完全不重叠
