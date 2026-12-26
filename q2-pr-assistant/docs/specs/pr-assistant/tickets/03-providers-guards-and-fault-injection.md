# 03: 三 Provider、Prompt/Zod 守卫、故障注入与 Dify 草案

**What to build:** 实现 `LLMProvider` 抽象及 `MockProvider` / `OpenAICompatibleProvider` / `DifyProvider`，落盘 `app/prompts/*.md`，用 Zod Schema + 5000ms 硬超时守卫保证 `AI Review` 任何异常/畸形输出均 `fail-open`，支持故障注入开关，并编写 `dify/*.yml` DSL 草案与 `dify/README.md`。

**Blocked by:** 01-walking-skeleton

**Status:** done

- [ ] `AI_PROVIDER=mock|openai|dify` 通过统一工厂切换，默认 `mock` 零配置可用。
- [ ] `timeout`、`error`、`malformed` 故障注入均被守卫捕获为 `degraded` / `failed_open`，不抛异常、不阻断合并。
- [ ] `app/prompts/pr-description.md` 与 `app/prompts/code-review.md` 含版本号，few-shot 与评测集完全隔离。
- [ ] `dify/pr-description.yml`、`dify/code-review.yml`、`dify/README.md` 完整产出。
- [ ] Vitest 单测验证超时熔断、畸形 JSON 降级、部分分块失败保留其余结果。
