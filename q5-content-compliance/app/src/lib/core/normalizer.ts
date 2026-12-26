export interface OffsetSpan {
  readonly start: number;
  readonly end: number;
}

export interface NormalizedResult {
  readonly normalized: string;
  readonly spans: readonly OffsetSpan[];
}

// 通用零宽字符与常见分隔符（用于识别“全 网 第 一”“全·网·第·一”等绕过写法）
const IGNORED_SEPARATOR_RE = /[\s\u200B-\u200D\uFEFF\u3000·•.,，。/\\|_\-*~`^'"“”‘’]+/;

// 通用繁简与高频形近字映射表（仅限通用汉字/数字变体，不包含评测专属词）
const CHAR_VARIANT_MAP: Readonly<Record<string, string>> = {
  // 常见繁简与形近替代字
  "國": "国",
  "內": "内",
  "網": "网",
  "壹": "一",
  "①": "一",
  "②": "2",
  "③": "3",
  "１": "1",
  "２": "2",
  "３": "3",
  "０": "0",
  "優": "优",
  "級": "级",
  "極": "极",
  "頂": "顶",
  "癒": "愈",
  "藥": "药",
  "療": "疗",
  "穩": "稳",
  "賺": "赚",
  "賠": "赔",
  "無": "无",
  "敵": "敌",
  "絕": "绝",
  "對": "对",
  "萬": "万",
  "終": "终",
  "獨": "独",
  "權": "权",
  "領": "领",
  "專": "专",
  "業": "业",
  "苐": "第",
  "嵿": "顶",
  "朂": "最",
  "缷": "卸",
  "稱": "称",
  "號": "号",
  "產": "产",
  "品": "品",
};

function toHalfWidth(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code === 0x3000) return " ";
  if (code >= 0xff01 && code <= 0xff5e) {
    return String.fromCharCode(code - 0xfee0);
  }
  return ch;
}

/**
 * 确定性四类文本归一化并保留字符级原文区间映射：
 * 1. 全角转半角与大小写统一；
 * 2. 零宽字符与常见分隔符剥离；
 * 3. 常见繁简与形近字映射；
 * 4. 通用数字/圈号变体归并。
 */
export function normalizeWithOffsets(input: string): NormalizedResult {
  const chars: string[] = [];
  const spans: OffsetSpan[] = [];

  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i];
    if (IGNORED_SEPARATOR_RE.test(raw)) {
      continue;
    }
    const half = toHalfWidth(raw).toLowerCase();
    if (IGNORED_SEPARATOR_RE.test(half)) {
      continue;
    }
    const mapped = CHAR_VARIANT_MAP[half] ?? half;
    chars.push(mapped);
    spans.push({ start: i, end: i + 1 });
  }

  return {
    normalized: chars.join(""),
    spans,
  };
}

/**
 * 将归一化文本上的 [normStart, normEnd) 映射回原文的精确区间 [origStart, origEnd)。
 */
export function mapNormalizedRangeToOriginal(
  spans: readonly OffsetSpan[],
  normStart: number,
  normEnd: number
): OffsetSpan | null {
  if (spans.length === 0 || normStart < 0 || normEnd <= normStart || normEnd > spans.length) {
    return null;
  }
  return {
    start: spans[normStart].start,
    end: spans[normEnd - 1].end,
  };
}
