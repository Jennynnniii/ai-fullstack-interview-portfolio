# 04: 持久化存储、反馈闭环与全部 API 路由

**What to build:** 实现基于 `app/data/runtime/store.json` 的本地持久化存储（含默认种子与一键重置）；实现 `/api/check`、`/api/feedback`（标记误报）、`/api/whitelist`（新增/删除/列表）、`/api/rules/health`（命中数、误报率、消歧降级数、高误报预警）、`/api/publish`（门禁校验 + 特批绕过记录 `bypassCount`）、`/api/reset`、`/api/eval-report`。

**Blocked by:** 03-l2-providers-guards-pipeline

**Status:** done

- [ ] 存在未解决 `block` 项时直接发布接口返回 409 拒绝
- [ ] 提交特批绕过必须带非空理由并递增 `bypassCount`
- [ ] 标记误报与新增白名单可持久化并影响后续检查与规则健康度看板
- [ ] `fpRate > 10% && hitCount >= 5` 时自动标出“建议调优或加入白名单”
