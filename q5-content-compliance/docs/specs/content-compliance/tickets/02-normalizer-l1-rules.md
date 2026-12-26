# 02: 文本归一化（Offset Map）与 L1 规则引擎

**What to build:** 实现纯函数四类文本归一化（全半角/大小写、零宽与分隔符剥离、常见繁简与形近字映射、通用高频变体映射）及字符级原文偏移映射表；实现白名单优先跳过与声明式 L1 规则引擎（区分 `disambiguable: true/false` 硬红线）。严禁硬编码评测集专属词。

**Blocked by:** 01-walking-skeleton

**Status:** done

- [ ] 绕过写法（如 `全 网 第 一`、全角字符、分隔符）能准确反查原文 `[start, end]`
- [ ] 白名单命中的区间不会被规则引擎拦截
- [ ] 硬红线规则标记 `disambiguable: false`
- [ ] Vitest 覆盖归一化位置映射、白名单、硬红线与可消歧规则
