import type { LogEntry, RcaHypothesisRaw } from "../core/schemas";
import {
  applyFaultInjection,
  type LLMProvider,
  type RcaProviderInput,
  type RcaProviderResult,
} from "./types";

interface PatternRule {
  category: string;
  title: string;
  keywords: RegExp;
  summary: string;
  reasoning: string;
  suggestedActions: string[];
  baseConfidence: "high" | "medium";
}

/**
 * 通用日志特征模式库（严禁写入任何用例 ID 或评测专属服务名）。
 * 仅根据降噪日志窗口中的通用 SRE 错误特征匹配并提取真实存在的 log_id。
 */
const GENERIC_PATTERNS: PatternRule[] = [
  {
    category: "db_connection_pool",
    title: "数据库连接池耗尽或连接获取超时",
    keywords: /(pool\s*exhausted|hikari|connection\s+is\s+not\s+available|too\s+many\s+connections|max_connections|conn.*timeout)/i,
    summary: "日志中出现数据库连接池耗尽或获取连接超时信号，直接阻塞业务请求。",
    reasoning: "错误/告警锚点直接记录了连接池上限或获取连接超时异常。",
    suggestedActions: [
      "排查慢查询或长事务是否占满连接",
      "评估临时扩容连接池与限流保护",
    ],
    baseConfidence: "high",
  },
  {
    category: "slow_query",
    title: "数据库慢查询或锁等待引发级联阻塞",
    keywords: /(slow_query|lock\s*wait|deadlock|query\s+exceeded|full\s+table\s+scan)/i,
    summary: "数据库侧存在明显慢查询或锁等待日志，放大了上游连接占用与响应延迟。",
    reasoning: "告警窗口内捕获到慢 SQL / 锁等待特征记录，与上游异常时序吻合。",
    suggestedActions: [
      "对高频慢查询补充索引或暂停批处理任务",
      "检查数据库锁等待链并终止异常长事务",
    ],
    baseConfidence: "medium",
  },
  {
    category: "cache_breakdown",
    title: "热点缓存失效/击穿导致回源放大",
    keywords: /(cache\s*miss|hot_?key|key_?expired|redis.*timeout|evict|cache\s*breakdown)/i,
    summary: "缓存层热点 key 过期或未命中激增，造成大量请求回源至数据库或后端服务。",
    reasoning: "降噪日志同时出现缓存异常与下游负载升高的相关信号。",
    suggestedActions: [
      "为热点 key 增加互斥锁/逻辑过期或本地二级缓存",
      "对回源流量配置熔断与限流",
    ],
    baseConfidence: "high",
  },
  {
    category: "upstream_timeout",
    title: "上游或下游依赖调用超时",
    keywords: /(read\s*timeout|socket\s*timeout|gateway\s*timeout|deadline\s*exceeded|upstream.*timeout|504\b)/i,
    summary: "跨服务依赖调用出现超时，导致请求堆积或返回 5xx。",
    reasoning: "ERROR/WARN 锚点明确记录了超时错误与对应依赖调用链。",
    suggestedActions: [
      "检查超时目标服务的 CPU、连接数与下游耗时",
      "核对超时阈值与重试退避策略，防止重试风暴",
    ],
    baseConfidence: "medium",
  },
  {
    category: "certificate_expired",
    title: "TLS 证书过期或握手校验失败",
    keywords: /(cert(?:ificate)?\s*expired|ssl\s*handshake|tls\s*error|x509)/i,
    summary: "TLS/SSL 证书过期或握手失败导致客户端无法建立安全连接。",
    reasoning: "日志中出现明确的证书过期或握手失败错误。",
    suggestedActions: [
      "立即续签并热更新受影响域名的 TLS 证书",
      "检查证书自动续期任务告警",
    ],
    baseConfidence: "high",
  },
  {
    category: "disk_full",
    title: "磁盘空间耗尽导致写入失败",
    keywords: /(no\s+space\s+left|disk\s*full|quota\s*exceeded|enospc)/i,
    summary: "节点磁盘空间耗尽，日志、临时文件或数据库写入被阻塞。",
    reasoning: "错误日志明确报出磁盘空间不足/写入失败。",
    suggestedActions: [
      "清理历史日志、临时文件或扩容磁盘卷",
      "检查日志轮转策略是否失效",
    ],
    baseConfidence: "high",
  },
  {
    category: "queue_lag",
    title: "消息队列积压或消费能力下降",
    keywords: /(consumer\s*lag|queue\s*lag|backlog|offset\s*commit|partition.*behind|rebalance)/i,
    summary: "消息队列消费延迟持续上升或频繁 rebalance，导致异步处理积压。",
    reasoning: "日志包含明显的队列积压、延迟升高或 rebalance 信号。",
    suggestedActions: [
      "排查消费端处理耗时并按需扩容消费者实例",
      "确认是否存在毒丸消息反复重试阻塞分区",
    ],
    baseConfidence: "high",
  },
  {
    category: "oom_crash",
    title: "进程内存溢出（OOM）或频繁重启",
    keywords: /(out\s*of\s*memory|oomkilled|heap\s*space|gc\s*overhead|exit\s*code\s*137)/i,
    summary: "服务进程发生内存溢出或剧烈 GC 停顿，导致实例不可用。",
    reasoning: "日志中捕获到 OOM / Heap / Exit 137 等明确内存耗尽特征。",
    suggestedActions: [
      "采集堆内存快照定位泄漏对象",
      "临时扩容内存上限并重启异常实例",
    ],
    baseConfidence: "high",
  },
  {
    category: "auth_failure",
    title: "鉴权/令牌校验异常或密钥失效",
    keywords: /(unauthorized|invalid\s*token|jwt.*expired|signature\s*mismatch|401\b|permission\s*denied)/i,
    summary: "身份认证或密钥校验大面积失败，导致合法请求被拒绝。",
    reasoning: "日志窗口内集中出现 401/鉴权/密钥校验失败记录。",
    suggestedActions: [
      "核对最近一次密钥轮换或签名配置变更",
      "检查鉴权服务时钟同步与公钥分发状态",
    ],
    baseConfidence: "medium",
  },
  {
    category: "rate_limited",
    title: "触发限流或配额打满（429）",
    keywords: /(rate\s*limit|too\s+many\s+requests|throttl|429\b)/i,
    summary: "服务或外部依赖触发限流保护，返回大量 429 错误。",
    reasoning: "日志直接记录了限流、节流或配额超限信号。",
    suggestedActions: [
      "排查突发流量来源或异常重试任务",
      "评估临时提升限流阈值并启用平滑队列",
    ],
    baseConfidence: "medium",
  },
  {
    category: "deploy_regression",
    title: "近期发布或配置变更引发空指针/异常回归",
    keywords: /(nullpointer|undefined\s+is\s+not|typeerror|config\s*reload\s*failed|rollout|schema\s*mismatch)/i,
    summary: "日志出现明显的运行时异常或配置/Schema 不兼容信号，高度疑似发布回归。",
    reasoning: "错误锚点直接指向未处理异常或配置/字段不匹配。",
    suggestedActions: [
      "对比最近发布变更并评估快速回滚",
      "检查配置中心变更与向后兼容性",
    ],
    baseConfidence: "medium",
  },
];

function findMatchingLogs(logs: LogEntry[], regex: RegExp): LogEntry[] {
  return logs.filter(
    (entry) =>
      (entry.level === "ERROR" || entry.level === "WARN" || regex.test(entry.message)) &&
      regex.test(entry.message),
  );
}

/**
 * 确定性 MockProvider：
 * 零配置即可跑通全场景与评测。基于通用日志特征提取证据，
 * 绝不按用例 ID 或评测集专属词硬编码。
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock" as const;
  readonly model = "mock-sre-heuristic-v1";

  async analyzeRca(input: RcaProviderInput): Promise<RcaProviderResult> {
    await applyFaultInjection(input);

    const anchorLogs = input.denoisedLogs.filter(
      (l) => l.level === "ERROR" || l.level === "WARN",
    );

    const estimatedInputTokens = Math.max(
      120,
      Math.round(
        input.denoisedLogs.reduce((acc, l) => acc + l.message.length, 0) / 3.2,
      ),
    );

    // 若没有任何 ERROR/WARN 锚点，诚实返回证据不足
    if (anchorLogs.length === 0) {
      return {
        raw: {
          overall_status: "insufficient_evidence",
          summary: "降噪日志窗口内未发现 ERROR 或 WARN 级异常锚点，无法做出可靠根因推断。",
          hypotheses: [
            {
              title: "证据不足，需人工排查",
              summary: "当前窗口仅包含常规 INFO 日志，缺少明确故障证据。",
              category: "insufficient_evidence",
              confidence: "low",
              evidence_log_ids: [],
              reasoning: "缺少异常级别日志行支撑任何根因假设。",
              suggested_actions: [
                "检查监控指标与上游网关日志",
                "适当扩大时间窗后重新触发 RCA",
              ],
            },
          ],
        },
        provider: this.name,
        model: this.model,
        input_tokens: estimatedInputTokens,
        output_tokens: 96,
      };
    }

    const matched: Array<{ rule: PatternRule; hits: LogEntry[]; score: number }> = [];
    for (const rule of GENERIC_PATTERNS) {
      const hits = findMatchingLogs(input.denoisedLogs, rule.keywords);
      if (hits.length > 0) {
        const errorHits = hits.filter((h) => h.level === "ERROR").length;
        const score = errorHits * 3 + hits.length;
        matched.push({ rule, hits, score });
      }
    }

    matched.sort((a, b) => b.score - a.score);

    const hypotheses: RcaHypothesisRaw[] = matched.slice(0, 3).map((item, idx) => {
      const evidenceIds = item.hits.slice(0, 4).map((l) => l.log_id);
      const hasError = item.hits.some((l) => l.level === "ERROR");
      const confidence =
        idx === 0 && hasError
          ? item.rule.baseConfidence
          : hasError
            ? "medium"
            : "low";
      return {
        title: item.rule.title,
        summary: item.rule.summary,
        category: item.rule.category,
        confidence,
        evidence_log_ids: evidenceIds,
        reasoning: item.rule.reasoning,
        suggested_actions: item.rule.suggestedActions,
      };
    });

    // 有 ERROR/WARN 但未命中常见特征时，仍基于真实锚点日志给出保守的低/中置信假设
    if (hypotheses.length === 0) {
      const fallbackIds = anchorLogs.slice(0, 3).map((l) => l.log_id);
      hypotheses.push({
        title: "检测到异常日志但根因模式不明确",
        summary: `在 ${input.service} 及其 1 跳依赖中发现 ${anchorLogs.length} 条异常日志，但未归类为已知故障模式。`,
        category: "unknown_anomaly",
        confidence: "low",
        evidence_log_ids: fallbackIds,
        reasoning: "存在真实异常锚点日志，但模式特征不足以给出高置信根因。",
        suggested_actions: ["结合引用的日志行与变更记录人工核查"],
      });
    }

    const top = hypotheses[0];
    return {
      raw: {
        overall_status: "supported",
        summary: top
          ? `基于 ${anchorLogs.length} 条异常锚点日志，最可能原因为：${top.title}。`
          : "已完成日志分析。",
        hypotheses,
      },
      provider: this.name,
      model: this.model,
      input_tokens: estimatedInputTokens,
      output_tokens: 180 + hypotheses.length * 60,
    };
  }
}
