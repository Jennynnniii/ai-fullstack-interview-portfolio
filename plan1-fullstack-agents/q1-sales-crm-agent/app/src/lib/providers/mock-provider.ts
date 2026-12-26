import { FIELD_LABELS, type FieldChangeCandidate, type TranscriptSegment } from '@/lib/core/schema';
import type { ExtractionRequest, LLMProvider, ProviderExtractionResult } from '@/lib/providers/types';

/**
 * 通用规则 MockProvider（确定性夹具）：
 * - 严禁按评测用例 ID、客户专属名或专属词硬编码规则；
 * - 仅使用通用的中文销售会议句式正则提取（金额、日期、阶段信号、决策人、竞品、下一步动作）。
 * - 供零配置启动、单元测试、以及验证管道/守卫/兜底逻辑使用。
 */

const AMOUNT_RE = /(?:预算|报价|金额|合同额|控制在|定在|大约|大概|估计|差不多|左右|谈到)?[^。；\n]{0,12}?(\d+(?:\.\d+)?)\s*(万|万元|w|W)/;
const APPROX_AMOUNT_RE = /(大概|大约|估计|差不多|左右|可能|也许|区间|之间|约\s*\d|约莫|上下|出头|多一点|不到)/;

const DATE_EXACT_RE = /(Q[1-4]|第[一二三四]季度|\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?|\d{1,2}月\d{1,2}[日号]|下周[一二三四五六日天]|下个月[初底中]|\d{1,2}月底)/;
const NEGATIVE_ONLY_RE = /(寒暄|天气|周末|球赛|咖啡|吃饭|取消会议|改期|先聊到这里|今天先不谈|纯内部|闲聊)/;
const STAGE_NEGOTIATION_RE = /(?:进入|推进到)?(?:法务|合同条款|商务谈判|盖章|审批流程|正式报价阶段)/;
const STAGE_EVAL_RE = /(?:POC|方案评估|技术评审|产品演示|试用|安全评估|小范围.*测试)/;
const STAGE_DISCOVERY_RE = /(首次拜访|第一次沟通|初步了解|需求摸底|刚接触|意向阶段)/;
const COMPETITOR_RE = /(?:对标|也在看|也在评估|同时评估|对比|另一家|竞品|备选)[：:是为]?\s*([\u4e00-\u9fa5A-Za-z0-9]{2,12}(?:数据|科技|软件|云|信息|网络|智能|系统)?)/;
const NEXT_STEP_RE = /(下周[一二三四五六日天][^。！!]*|明天[^。！!]*|周五前[^。！!]*|月底前[^。！!]*|我这边拉[^。！!]*|会后我发[^。！!]*|安排一次[^。！!]*)/;
const DECISION_MAKER_RE = /((?:CFO|CTO|CIO|VP|总经理|总监|董事长|副总裁|负责人)(?:[^\s，。；]{0,6})?(?:来拍板|审批|批了|确认|签字|最终决定))/;

function extractQuoteClause(text: string, matched: string): string {
  const clauses = text.split(/[。；！!\n]/).map((c) => c.trim()).filter(Boolean);
  const hit = clauses.find((c) => c.includes(matched));
  return (hit ?? text.trim()).slice(0, 80);
}

function isPureNoiseTranscript(segments: TranscriptSegment[]): boolean {
  const full = segments.map((s) => s.text).join(' ');
  const hasBusinessSignal =
    AMOUNT_RE.test(full) ||
    STAGE_NEGOTIATION_RE.test(full) ||
    STAGE_EVAL_RE.test(full) ||
    STAGE_DISCOVERY_RE.test(full) ||
    COMPETITOR_RE.test(full) ||
    NEXT_STEP_RE.test(full) ||
    DECISION_MAKER_RE.test(full);
  return !hasBusinessSignal && NEGATIVE_ONLY_RE.test(full);
}

export class MockProvider implements LLMProvider {
  readonly name = 'mock' as const;

  async extractCrmChanges(request: ExtractionRequest): Promise<ProviderExtractionResult> {
    if (request.faultMode === 'timeout') {
      throw new Error('MOCK_FAULT_TIMEOUT: 模拟模型请求超时（15000ms）');
    }
    if (request.faultMode === 'outage') {
      throw new Error('MOCK_FAULT_OUTAGE: 模拟模型服务不可用（503 Service Unavailable）');
    }

    const changes: FieldChangeCandidate[] = [];
    const seenFields = new Set<string>();

    const pushIfNew = (item: FieldChangeCandidate) => {
      const key = `${item.target_object}:${item.field_path}`;
      if (seenFields.has(key)) return;
      seenFields.add(key);
      changes.push(item);
    };

    if (!isPureNoiseTranscript(request.transcript)) {
      for (const seg of request.transcript) {
        const text = seg.text;

        // 1. 预计金额
        const amountMatch = text.match(AMOUNT_RE);
        if (amountMatch && /(预算|报价|金额|合同|万|采购|价)/.test(text)) {
          const isApprox = APPROX_AMOUNT_RE.test(text);
          const quote = extractQuoteClause(text, amountMatch[0]);
          const val = `${amountMatch[1]} 万`;
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'amount',
            field_label: FIELD_LABELS.amount,
            proposed_value: val,
            evidence_type: isApprox ? 'inferred' : 'explicit',
            evidence_quote: quote,
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: isApprox
              ? '发言中包含模糊量词（如约/大概/左右），推断为预计金额范围参考。'
              : '发言中明确提及具体金额/预算数值。',
            confidence: isApprox ? 0.68 : 0.94,
          });
        }

        // 2. 预计成交日
        const dateMatch = text.match(DATE_EXACT_RE);
        if (dateMatch && /(签署|签约|成交|上线|采购|敲定|合同|结束前|落地)/.test(text)) {
          const isFuzzy = /(可能|争取|希望|看情况|大概|也许|如果)/.test(text);
          const quote = extractQuoteClause(text, dateMatch[0]);
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'close_date',
            field_label: FIELD_LABELS.close_date,
            proposed_value: dateMatch[1],
            evidence_type: isFuzzy ? 'inferred' : 'explicit',
            evidence_quote: quote,
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: isFuzzy
              ? '客户对时间表达带条件/不确定性，标记为推断项。'
              : '发言中明确给出了签约/成交时间节点。',
            confidence: isFuzzy ? 0.64 : 0.92,
          });
        }

        // 3. 商机阶段
        if (STAGE_NEGOTIATION_RE.test(text)) {
          const hit = text.match(STAGE_NEGOTIATION_RE)![0];
          const isExplicitStage = /(进入商务谈判|推进到商务谈判|正式报价阶段)/.test(text);
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'stage',
            field_label: FIELD_LABELS.stage,
            proposed_value: '商务谈判',
            evidence_type: isExplicitStage ? 'explicit' : 'inferred',
            evidence_quote: extractQuoteClause(text, hit),
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: isExplicitStage
              ? '发言中明确确认已进入商务谈判阶段。'
              : '提及法务/合同/报价流程，结合阶段定义推断推进至「商务谈判」。',
            confidence: isExplicitStage ? 0.93 : 0.8,
          });
        } else if (STAGE_EVAL_RE.test(text)) {
          const hit = text.match(STAGE_EVAL_RE)![0];
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'stage',
            field_label: FIELD_LABELS.stage,
            proposed_value: '方案评估',
            evidence_type: 'inferred',
            evidence_quote: extractQuoteClause(text, hit),
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: '提及 POC / 方案评审 / 测试等活动，推断处于「方案评估」阶段。',
            confidence: 0.78,
          });
        } else if (STAGE_DISCOVERY_RE.test(text)) {
          const hit = text.match(STAGE_DISCOVERY_RE)![0];
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'stage',
            field_label: FIELD_LABELS.stage,
            proposed_value: '初步接洽',
            evidence_type: 'inferred',
            evidence_quote: extractQuoteClause(text, hit),
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: '首次沟通/需求摸底阶段，推断商机处于「初步接洽」。',
            confidence: 0.72,
          });
        }

        // 4. 关键决策人
        const dmMatch = text.match(DECISION_MAKER_RE);
        if (dmMatch) {
          const quote = extractQuoteClause(text, dmMatch[1]);
          const isExplicitDm = /(拍板|签字|审批|批了|最终决定)/.test(dmMatch[1]);
          pushIfNew({
            target_object: 'opportunity',
            field_path: 'decision_maker',
            field_label: FIELD_LABELS.decision_maker,
            proposed_value: dmMatch[1],
            evidence_type: isExplicitDm ? 'explicit' : 'inferred',
            evidence_quote: quote,
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: '发言中提及最终决策/审批角色。',
            confidence: isExplicitDm ? 0.9 : 0.68,
          });
        }

        // 5. 主要竞品
        const compMatch = text.match(COMPETITOR_RE);
        if (compMatch) {
          const compName = compMatch[1].replace(/[，。；、]$/, '');
          if (compName.length >= 2 && !/(我们|你们|他们|这个|那个|目前)/.test(compName)) {
            pushIfNew({
              target_object: 'opportunity',
              field_path: 'competitor',
              field_label: FIELD_LABELS.competitor,
              proposed_value: compName,
              evidence_type: 'explicit',
              evidence_quote: extractQuoteClause(text, compName),
              speaker: seg.speaker,
              timestamp: seg.timestamp,
              rationale: '发言中直接提及正在评估或对标的竞品名称。',
              confidence: 0.91,
            });
          }
        }

        // 6. 下一步动作
        const nextMatch = text.match(NEXT_STEP_RE);
        if (nextMatch && /(拉|发|评审|合同|演示|测试|沟通|会议|方案|报价|对齐|对接)/.test(nextMatch[1])) {
          const isFuzzy = /(可能|看情况|也许|到时候再说)/.test(nextMatch[1]);
          const cleaned = nextMatch[1].replace(/[，。；]+$/, '');
          pushIfNew({
            target_object: 'next_step',
            field_path: 'next_step',
            field_label: FIELD_LABELS.next_step,
            proposed_value: cleaned,
            evidence_type: isFuzzy ? 'inferred' : 'explicit',
            evidence_quote: extractQuoteClause(text, cleaned.slice(0, 12)),
            speaker: seg.speaker,
            timestamp: seg.timestamp,
            rationale: isFuzzy
              ? '后续动作尚不明确，标记为推断待办。'
              : '发言中明确约定了具体的下一步动作与时间安排。',
            confidence: isFuzzy ? 0.6 : 0.93,
          });
        }
      }
    }

    // 故障开关：模拟模型幻觉（标为 explicit 但摘录不在原文中，验证 app 侧自动降级守卫）
    if (request.faultMode === 'fake_explicit') {
      const firstSeg = request.transcript[0];
      changes.push({
        target_object: 'opportunity',
        field_path: 'budget_status',
        field_label: FIELD_LABELS.budget_status,
        proposed_value: '已全额锁死无需再审',
        evidence_type: 'explicit',
        evidence_quote: '客户明确承诺无条件批准全部预算并跳过采购流程',
        speaker: firstSeg?.speaker ?? '未知说话人',
        timestamp: firstSeg?.timestamp ?? '00:00',
        rationale: '【故障注入】模型伪造了不存在的原文摘录并误标为 explicit。',
        confidence: 0.89,
      });
    }

    const summary =
      changes.length === 0
        ? '未检测到需要更新的 CRM 商机字段变更。'
        : `从会议转写稿中识别出 ${changes.length} 条待确认字段变更（明确 ${changes.filter((c) => c.evidence_type === 'explicit').length} 条，推断 ${changes.filter((c) => c.evidence_type === 'inferred').length} 条）。`;

    return {
      rawOutput: { summary, changes },
      modelName: 'mock-rule-extractor-v1',
      provider: 'mock',
      promptTokens: 0,
      completionTokens: 0,
      tokenNote: 'MockProvider 本地确定性规则，不消耗 token',
    };
  }
}
