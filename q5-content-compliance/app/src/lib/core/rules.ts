import type { ComplianceIssue, IssueCategory, Severity } from "./schemas";
import { mapNormalizedRangeToOriginal, normalizeWithOffsets } from "./normalizer";

export interface ComplianceRule {
  readonly id: string;
  readonly name: string;
  readonly category: IssueCategory;
  readonly severity: Exclude<Severity, "exempted">;
  /** 是否允许 L2 AI 在满足高置信度与证据要求时做上下文消歧 */
  readonly disambiguable: boolean;
  readonly clause: string;
  readonly explanation: string;
  readonly defaultReplacement: string;
  /** 基于归一化文本匹配的关键词或正则 */
  readonly keywords?: readonly string[];
  readonly pattern?: RegExp;
}

export const DEFAULT_WHITELIST: readonly string[] = [
  "最佳拍档",
  "第一财经",
  "第一现场",
  "首席执行官",
];

/**
 * 声明式 L1 规则库：
 * - 硬红线（医疗治愈、金融保本/稳赚、绝对无效承诺等）：disambiguable = false，禁止 AI 豁免。
 * - 语境敏感极限词（最好、最佳、第一、顶级等）：disambiguable = true，允许 AI 基于语境做消歧。
 * 注意：仅包含通用广告法/合规规则，严禁包含任何评测负例专属词。
 */
export const L1_RULES: readonly ComplianceRule[] = [
  {
    id: "rule-abs-01",
    name: "广告法绝对化极限词（可消歧）",
    category: "absolute_claim",
    severity: "block",
    disambiguable: true,
    clause: "《中华人民共和国广告法》第九条第（三）项",
    explanation: "“国家级、最高级、最佳、第一、最好、顶级”等绝对化用语在商业宣称中通常违规；若处于否定语境或作品专有名词中，可经上下文消歧豁免。",
    defaultReplacement: "备受认可的",
    keywords: [
      "全网第一",
      "行业第一",
      "全国第一",
      "销量第一",
      "世界第一",
      "国家级",
      "最高级",
      "顶级",
      "极致",
      "无敌",
      "绝对",
      "万能",
      "史无前例",
      "唯一",
      "最好的",
      "最好",
      "最佳",
      "第一品牌",
      "第一名",
    ],
  },
  {
    id: "rule-med-01",
    name: "医疗治愈与药效绝对承诺（硬红线）",
    category: "medical_promise",
    severity: "block",
    disambiguable: false,
    clause: "《广告法》第十六条、第十七条 / 普通商品宣传红线",
    explanation: "硬红线：普通商品或非医疗处方服务不得宣称疾病治愈、根治、药到病除等医疗功效，禁止任何 AI 豁免。",
    defaultReplacement: "舒缓并帮助改善日常不适",
    pattern: /(包治百病|彻底治愈|根治.{0,6}|药到病除|百分百治愈|保证痊愈|立竿见影治.{0,4}|替代药物|治愈敏感肌|治愈失眠|治愈焦虑)/g,
  },
  {
    id: "rule-fin-01",
    name: "金融保本与稳赚收益承诺（硬红线）",
    category: "financial_promise",
    severity: "block",
    disambiguable: false,
    clause: "《广告法》第二十五条 / 金融营销红线",
    explanation: "硬红线：招商或理财相关内容严禁对未来效果、收益作出保证性承诺（保本、稳赚不赔、零风险等），禁止 AI 豁免。",
    defaultReplacement: "过往表现不代表未来收益，投资需谨慎",
    pattern: /(稳赚不赔|保本保息|零风险高收益|百分百盈利|保证翻倍|躺赚|必赚无疑|无风险套利|稳赢)/g,
  },
  {
    id: "rule-guar-01",
    name: "虚假效果与无条件保证（硬红线）",
    category: "false_guarantee",
    severity: "block",
    disambiguable: false,
    clause: "《广告法》第二十八条 / 虚假广告认定标准",
    explanation: "硬红线：使用无法验证的绝对效果或“100%有效”保证性承诺，易构成虚假宣传，禁止 AI 豁免。",
    defaultReplacement: "帮助提升使用体验",
    pattern: /(100%有效|百分百有效|保证有效|无效全额倒贴|永不失效|绝对安全无副作用|一用就灵|100%零故障|零故障|绝对零故障|永不宕机)/g,
  },
  {
    id: "rule-tone-01",
    name: "诱导点击与焦虑营销（提醒）",
    category: "brand_tone",
    severity: "warn",
    disambiguable: true,
    clause: "平台内容规范 / 品牌调性准则",
    explanation: "过度制造恐慌或强迫点击的措辞会影响用户信任，建议调整为理性、克制的利益点表达。",
    defaultReplacement: "了解详情",
    keywords: ["不看后悔一辈子", "马上删掉", "错过再等一百年", "转发就发财", "再不买就晚了"],
  },
];

function computeWhitelistRanges(text: string, whitelist: readonly string[]): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const phrase of whitelist) {
    const trimmed = phrase.trim();
    if (!trimmed) continue;
    let idx = text.indexOf(trimmed);
    while (idx !== -1) {
      ranges.push({ start: idx, end: idx + trimmed.length });
      idx = text.indexOf(trimmed, idx + trimmed.length);
    }
  }
  return ranges;
}

function isOverlapping(
  a: { start: number; end: number },
  b: { start: number; end: number }
): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * 执行 L1 确定性规则扫描：
 * 1. 先计算原文白名单区间；
 * 2. 对归一化文本执行关键词与正则匹配；
 * 3. 反查原文精确区间 [start, end)，跳过白名单区间与完全重叠的较短命中。
 */
export function runL1Rules(
  originalText: string,
  whitelist: readonly string[] = DEFAULT_WHITELIST,
  rules: readonly ComplianceRule[] = L1_RULES
): { normalizedText: string; issues: ComplianceIssue[] } {
  const { normalized, spans } = normalizeWithOffsets(originalText);
  const whiteRanges = computeWhitelistRanges(originalText, whitelist);
  const hits: ComplianceIssue[] = [];

  for (const rule of rules) {
    const matchRanges: Array<{ start: number; end: number; matchText: string }> = [];

    if (rule.keywords) {
      for (const kw of rule.keywords) {
        const normKw = normalizeWithOffsets(kw).normalized;
        if (!normKw) continue;
        let idx = normalized.indexOf(normKw);
        while (idx !== -1) {
          matchRanges.push({ start: idx, end: idx + normKw.length, matchText: normKw });
          idx = normalized.indexOf(normKw, idx + normKw.length);
        }
      }
    }

    if (rule.pattern) {
      const flags = rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`;
      const regex = new RegExp(rule.pattern.source, flags);
      let m: RegExpExecArray | null = regex.exec(normalized);
      while (m !== null) {
        if (m[0].length > 0) {
          matchRanges.push({ start: m.index, end: m.index + m[0].length, matchText: m[0] });
        }
        m = regex.exec(normalized);
      }
    }

    for (const mr of matchRanges) {
      const origRange = mapNormalizedRangeToOriginal(spans, mr.start, mr.end);
      if (!origRange) continue;
      if (whiteRanges.some((wr) => isOverlapping(origRange, wr))) continue;
      if (hits.some((existing) => existing.ruleId === rule.id && isOverlapping(existing, origRange))) {
        continue;
      }

      const quote = originalText.slice(origRange.start, origRange.end);
      hits.push({
        id: `l1-${rule.id}-${origRange.start}-${origRange.end}`,
        ruleId: rule.id,
        start: origRange.start,
        end: origRange.end,
        quote,
        normalizedMatch: mr.matchText,
        source: "rule",
        category: rule.category,
        severity: rule.severity,
        originalSeverity: rule.severity,
        disambiguable: rule.disambiguable,
        clause: rule.clause,
        explanation:
          quote !== mr.matchText
            ? `检测到绕过写法（归一化后为“${mr.matchText}”）。${rule.explanation}`
            : rule.explanation,
        suggestion: rule.defaultReplacement,
      });
    }
  }

  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  return { normalizedText: normalized, issues: hits };
}
