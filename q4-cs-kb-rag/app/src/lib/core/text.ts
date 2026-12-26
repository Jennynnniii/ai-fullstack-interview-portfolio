/**
 * 文本归一化、分词、停用词过滤、同义词扩展与对外话术去角标工具。
 */

export function normalizeText(input: string): string {
  return input
    .replace(/\s+/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim()
    .toLowerCase();
}

/**
 * 面向引用子串比对的归一化：
 * - 忽略无害的 Markdown 格式符（**、__、`、行首标题 #、列表符 - / *、引用符 >）
 * - 统一中英文常见标点差异（逗号/句号/冒号/分号/括号/引号/问号/叹号）
 * - 折叠所有连续空白并转小写
 * 保留全部文字、数字、编号与词序，仍严格要求真实连续原文子串匹配。
 */
export function normalizeForSubstringMatch(input: string): string {
  return input
    .replace(/\r?\n/g, " ")
    .replace(/(^|\s)#{1,6}\s+/g, " ")
    .replace(/(^|\s)[-*+]\s+/g, " ")
    .replace(/(^|\s)>\s+/g, " ")
    .replace(/(\*\*|__|`|~~)/g, "")
    .replace(/[，]/g, ",")
    .replace(/[。]/g, ".")
    .replace(/[：]/g, ":")
    .replace(/[；]/g, ";")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[“”「」『』]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[？]/g, "?")
    .replace(/[！]/g, "!")
    .replace(/[、]/g, ",")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const STOP_WORDS = new Set([
  "的", "了", "吗", "呢", "啊", "吧", "呀", "和", "与", "或", "在", "是", "有",
  "我", "我们", "咱们", "你", "你们", "客户", "用户", "平台", "公司", "请问", "可以",
  "能", "能否", "能不能", "怎么", "怎样", "如何", "什么", "哪些", "多少",
  "是不是", "有没有", "是否", "需要", "满足", "条件", "应该", "如果", "要是",
  "时候", "遇到", "怎么办", "怎么处理", "如何处理", "可以吗", "支持吗", "行不行",
  "一下", "一个", "这种", "这个", "那个", "关于", "问题", "说明", "规则", "指引",
  "手册", "支持", "后", "后的", "多久", "几天", "为什么", "到底", "还是", "由谁",
  "谁来", "承担", "负责", "谁", "哪位", "请问一下",
]);

/**
 * 轻量领域同义词组：用于语义检索扩展与第②层要素等价匹配。
 */
const SYNONYM_GROUPS: string[][] = [
  ["退货", "退回", "退款", "不想要", "退掉", "无理由", "七天", "7天"],
  ["运费", "邮费", "快递费", "寄回费", "运费险"],
  ["发票", "开票", "红冲", "专票", "普票", "电子发票"],
  ["发货", "出库", "寄出", "多久发", "物流", "配送", "运输"],
  ["支付", "付款", "结账", "扣款", "买单"],
  ["错误码", "报错", "异常", "故障码"],
  ["换绑", "更换手机", "改手机号", "绑定手机"],
  ["会员", "黄金会员", "铂金会员", "VIP", "权益"],
  ["积分", "清零", "有效期", "过期"],
];

/**
 * 轻量领域词典：仅收录种子文档本身出现的术语，严禁收录评测负例或测试题专属词。
 */
const DOMAIN_LEXICON = Array.from(
  new Set([
    ...SYNONYM_GROUPS.flat(),
    "七天无理由",
    "无理由退货",
    "质量问题",
    "寄回",
    "增值税专用发票",
    "电子普通发票",
    "对公转账",
    "微信支付",
    "支付宝",
    "银联",
    "运费险",
    "实名认证",
    "手机号",
    "延迟发货",
    "偏远地区",
    "风控拦截",
    "资金安全",
    "二次销售",
    "吊牌",
    "配件",
    "赠品",
    "签收",
  ])
).sort((a, b) => b.length - a.length);

const SYNONYM_MAP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const key = term.toLowerCase();
    const existing = SYNONYM_MAP.get(key) ?? [];
    for (const alt of group) {
      if (alt.toLowerCase() !== key && !existing.includes(alt.toLowerCase())) {
        existing.push(alt.toLowerCase());
      }
    }
    SYNONYM_MAP.set(key, existing);
  }
}

export function getSynonyms(term: string): string[] {
  return SYNONYM_MAP.get(term.toLowerCase()) ?? [];
}

export function extractCodes(text: string): string[] {
  const matches = text.match(/\b[A-Za-z]{2,10}-[A-Za-z0-9]{2,10}\b/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

/**
 * 混合分词：保留英文/数字/错误码完整 token，对中文生成词典词 + bigram。
 */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const lower = text.toLowerCase();

  const asciiMatches = lower.match(/[a-z]+-[a-z0-9]+|[a-z0-9]+/g) ?? [];
  for (const m of asciiMatches) {
    tokens.push(m);
  }

  const zhChunks = lower.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const chunk of zhChunks) {
    if (chunk.length === 1) {
      tokens.push(chunk);
      continue;
    }
    for (let i = 0; i < chunk.length - 1; i++) {
      tokens.push(chunk.slice(i, i + 2));
    }
  }

  return tokens;
}

/**
 * 提取去停用词后的核心查询实词（同时供 BM25 归一化和第②层通用要素覆盖度判定使用）。
 */
export function extractQueryElements(query: string): string[] {
  const elements: string[] = [];
  const seen = new Set<string>();
  const add = (w: string) => {
    const clean = w.toLowerCase().trim();
    if (!clean || clean.length < 2) return;
    if (STOP_WORDS.has(clean)) return;
    if (!seen.has(clean)) {
      seen.add(clean);
      elements.push(clean);
    }
  };

  for (const code of extractCodes(query)) {
    add(code);
  }

  let cleaned = query
    .replace(
      /(请问|咱们平台|我们平台|咱们|我们|平台|公司|客户|用户|遇到了?|是不是|有没有|能不能|可不可以|需要满足什么条件|需要满足|什么条件|怎么处理|怎么办|买回来|了几天|几天|到底是|到底|还是|由谁来付|由谁|谁来付|谁承担|谁|怎么|怎样|如何|什么|哪些|多少|支持|可以|吗|呢|啊|吧|呀|的|了|和|与|或|后|在|是|有|？|\?|。|，|,|、|!|！)/g,
      " "
    )
    .trim();

  const parts = cleaned.split(/\s+/).filter(Boolean);
  for (const part of parts) {
    const ascii = part.match(/[A-Za-z]+-[A-Za-z0-9]+|[A-Za-z0-9]+/g) ?? [];
    for (const a of ascii) add(a);

    const zhChunks = part.match(/[\u4e00-\u9fff]+/g) ?? [];
    for (const zh of zhChunks) {
      let pos = 0;
      let unknownBuf = "";
      const flushUnknown = () => {
        if (unknownBuf.length >= 2) {
          for (let i = 0; i < unknownBuf.length - 1; i += 2) {
            const bi = unknownBuf.slice(i, i + 2);
            if (!STOP_WORDS.has(bi)) add(bi);
          }
          if (unknownBuf.length % 2 === 1) {
            const tail = unknownBuf.slice(unknownBuf.length - 2);
            if (!STOP_WORDS.has(tail)) add(tail);
          }
        }
        unknownBuf = "";
      };

      while (pos < zh.length) {
        let matchedWord: string | null = null;
        for (const word of DOMAIN_LEXICON) {
          if (zh.startsWith(word, pos)) {
            matchedWord = word;
            break;
          }
        }
        if (matchedWord) {
          flushUnknown();
          add(matchedWord);
          pos += matchedWord.length;
        } else {
          unknownBuf += zh[pos];
          pos += 1;
        }
      }
      flushUnknown();
    }
  }

  return elements;
}

/**
 * 对回答正文剥离 [1]、[2] 等内部引用角标与多余空白，生成可一键复制的对外话术。
 */
export function stripCitationsForCustomer(answer: string): string {
  return answer
    .replace(/\s*\[\d+\]\s*/g, "")
    .replace(/\s+([，。！？；：、,.!?;:])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
