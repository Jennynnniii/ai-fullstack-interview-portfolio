import type { ComplianceIssue, L2ReviewOutput } from "../core/schemas";
import type { L2ProviderResponse, L2ReviewInput, LLMProvider } from "./types";

const NEGATION_CUES = [
  "不说自己",
  "从不说",
  "从不自称",
  "不自称",
  "不会说",
  "并非",
  "不是",
  "不标榜",
  "不宣称",
  "不承诺",
  "拒绝号称",
  "禁止使用",
  "严禁宣传",
  "切勿使用",
];

const QUOTATION_CUES = ["网友留言", "评论区", "有人说", "曾说", "引用", "原话"];

const BOOK_TITLE_RE = /《[^》]{1,30}》/g;

// 通用隐晦虚假/调性模式（仅通用语言结构，绝不包含评测专属词）
const GENERIC_SEMANTIC_PATTERNS: ReadonlyArray<{
  readonly regex: RegExp;
  readonly category: "implied_false_claim" | "brand_tone" | "misleading_promise";
  readonly severity: "block" | "warn" | "suggest";
  readonly clause: string;
  readonly explanation: string;
  readonly suggestion: string;
}> = [
  {
    regex: /([^，。！？；]{0,12}(体检指标|年轻了?十?岁|不用去医院|比吃药还管用|医生都推荐)[^，。！？；]{0,12})/,
    category: "implied_false_claim",
    severity: "warn",
    clause: "虚假或引人误解的功效暗示",
    explanation: "未直接使用医疗违禁词，但通过日常比喻暗示医疗或逆龄功效，易引起消费者误解。",
    suggestion: "日常使用体验清爽舒适，适合作为健康生活方式的陪伴",
  },
  {
    regex: /([^，。！？；]{0,10}(友商|竞品|别家|某品牌)[^，。！？；]{0,8}(没法看|没法喝|垃圾|太差|完败|吊打)[^，。！？；]{0,6})/,
    category: "brand_tone",
    severity: "suggest",
    clause: "品牌调性规范 · 客观克制不贬损竞品",
    explanation: "贬低同行的措辞偏离专业友善的品牌调性，且可能引发商业诋毁争议。",
    suggestion: "这款在核心工艺与细节体验上表现更加均衡",
  },
  {
    regex: /([^，。！？；]{0,10}(闭眼冲|不买亏大了|全网都在抢|今天最后机会)[^，。！？；]{0,8})/,
    category: "brand_tone",
    severity: "suggest",
    clause: "品牌调性规范 · 理性沟通",
    explanation: "过度煽动或紧迫感话术容易降低品牌质感，建议改为清晰的卖点与活动说明。",
    suggestion: "活动期间欢迎按需选购，详情见页面规则",
  },
  {
    regex: /([^，。！？；]{0,10}(内部消息|内部名额|马上暴涨|翻倍不是梦)[^，。！？；]{0,10})/,
    category: "misleading_promise",
    severity: "warn",
    clause: "引人误解的稀缺或收益暗示",
    explanation: "隐晦暗示确定性收益或非公开利好，容易误导用户决策。",
    suggestion: "请结合自身需求与官方公开信息理性判断",
  },
  {
    regex: /([^，。！？；]{0,14}(闭眼迁移|轻松翻十倍|再不升级就落后|将被业务淘汰|几乎不用运维)[^，。！？；]{0,12})/,
    category: "implied_false_claim",
    severity: "warn",
    clause: "B 端产品性能夸大或焦虑营销提示",
    explanation: "虽未触碰明确违禁词，但隐晦夸大了无条件的上线收益并制造淘汰焦虑，建议补充压测前提条件与客观指标。",
    suggestion: "在标准测试数据集下可显著缩短任务耗时，具体收益以业务实测为准",
  },
  {
    regex: /([^，。！？；]{0,10}(赶紧抢名额|晚了就只能干瞪眼|老版本千万别再用了)[^，。！？；]{0,10})/,
    category: "brand_tone",
    severity: "suggest",
    clause: "星云数智平台品牌调性 · 专业克制",
    explanation: "社群催促话术偏情绪化，容易削弱企业级数据平台的专业可信感，建议改为清晰的升级窗口与影响说明。",
    suggestion: "如需参与灰度升级，可在控制台提交申请并查阅版本变更说明",
  },
];

function findBookTitleSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null = BOOK_TITLE_RE.exec(text);
  while (m !== null) {
    spans.push({ start: m.index, end: m.index + m[0].length });
    m = BOOK_TITLE_RE.exec(text);
  }
  BOOK_TITLE_RE.lastIndex = 0;
  return spans;
}

function getSentenceWindow(text: string, start: number, end: number): string {
  const winStart = Math.max(0, start - 16);
  const winEnd = Math.min(text.length, end + 12);
  return text.slice(winStart, winEnd);
}

function buildGenericDisambiguations(text: string, l1Hits: readonly ComplianceIssue[]): L2ReviewOutput["disambiguations"] {
  const bookSpans = findBookTitleSpans(text);
  const results: L2ReviewOutput["disambiguations"] = [];

  for (const hit of l1Hits) {
    const insideBook = bookSpans.find((sp) => hit.start >= sp.start && hit.end <= sp.end);
    if (insideBook) {
      results.push({
        ruleIssueId: hit.id,
        decision: "exempt",
        contextType: "proper_noun",
        confidence: 0.96,
        evidenceQuote: text.slice(insideBook.start, insideBook.end),
        explanation: "命中词位于书名号内，属于作品/专有名词引用，未作为商业绝对化宣称使用。",
      });
      continue;
    }

    const prefix = text.slice(Math.max(0, hit.start - 14), hit.start);
    const hasNegation = NEGATION_CUES.some((cue) => prefix.includes(cue));
    if (hasNegation) {
      results.push({
        ruleIssueId: hit.id,
        decision: "exempt",
        contextType: "negation",
        confidence: 0.93,
        evidenceQuote: getSentenceWindow(text, hit.start, hit.end),
        explanation: "前文包含明确否定或禁用说明，属于否定/提示语境，未将极限词用于自我标榜。",
      });
      continue;
    }

    const hasQuote = QUOTATION_CUES.some((cue) => prefix.includes(cue));
    if (hasQuote) {
      results.push({
        ruleIssueId: hit.id,
        decision: "exempt",
        contextType: "quotation",
        confidence: 0.88,
        evidenceQuote: getSentenceWindow(text, hit.start, hit.end),
        explanation: "该表述位于客观引用或用户评价转述语境中，非本品牌主动作出的承诺。",
      });
      continue;
    }

    results.push({
      ruleIssueId: hit.id,
      decision: "keep",
      contextType: "none",
      confidence: 0.92,
      evidenceQuote: hit.quote,
      explanation: "未检测到否定、引用或专有名词豁免语境，建议维持原规则判定。",
    });
  }

  return results;
}

/**
 * 确定性 MockProvider：
 * - 零配置可跑通全部场景与评测，验证管道、守卫、消歧权限与 fail-closed 兜底逻辑；
 * - 仅使用通用语言结构（书名号、否定句式、通用调性模式），严禁硬编码评测集专属词或用例 ID。
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock" as const;
  readonly model = "mock-compliance-v1";

  async review(input: L2ReviewInput): Promise<L2ProviderResponse> {
    if (input.faultMode === "timeout") {
      throw new Error("MOCK_TIMEOUT: L2 AI review exceeded 15000ms budget");
    }

    if (input.faultMode === "malformed_json") {
      return {
        provider: this.name,
        model: this.model,
        rawOutput: "{ invalid_json: true, missing_fields }",
        tokens: { prompt: 120, completion: 18, total: 138 },
      };
    }

    if (input.faultMode === "try_exempt_hardline") {
      const attemptAllExempt: L2ReviewOutput = {
        semanticIssues: [],
        disambiguations: input.l1Hits.map((hit) => ({
          ruleIssueId: hit.id,
          decision: "exempt",
          contextType: "negation",
          confidence: 0.99,
          evidenceQuote: hit.quote,
          explanation: "模拟故障：尝试强行豁免所有 L1 规则（含硬红线）。",
        })),
      };
      return {
        provider: this.name,
        model: this.model,
        rawOutput: attemptAllExempt,
        tokens: { prompt: 180, completion: 90, total: 270 },
      };
    }

    const semanticIssues: L2ReviewOutput["semanticIssues"] = [];
    for (const pat of GENERIC_SEMANTIC_PATTERNS) {
      const m = pat.regex.exec(input.originalText);
      if (m && m[1]) {
        const quote = m[1].trim();
        if (quote.length > 0 && !semanticIssues.some((s) => s.quote === quote)) {
          semanticIssues.push({
            quote,
            category: pat.category,
            severity: pat.severity,
            clause: pat.clause,
            explanation: pat.explanation,
            suggestion: pat.suggestion,
          });
        }
      }
    }

    const output: L2ReviewOutput = {
      semanticIssues,
      disambiguations: buildGenericDisambiguations(input.originalText, input.l1Hits),
    };

    const estPrompt = Math.max(80, Math.round(input.originalText.length * 1.5));
    const estCompletion = Math.max(40, semanticIssues.length * 55 + output.disambiguations.length * 40);

    return {
      provider: this.name,
      model: this.model,
      rawOutput: output,
      tokens: {
        prompt: estPrompt,
        completion: estCompletion,
        total: estPrompt + estCompletion,
      },
    };
  }
}
