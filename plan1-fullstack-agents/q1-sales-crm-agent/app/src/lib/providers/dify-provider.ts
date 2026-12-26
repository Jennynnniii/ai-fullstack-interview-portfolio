import type { ExtractionRequest, LLMProvider, ProviderExtractionResult } from '@/lib/providers/types';

function tryParseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

/**
 * DifyProvider：调用 Dify Cloud 发布的 Workflow API。
 * 注意：app/ 侧会在 guardEvidenceAndDowngrade 中对 Dify 返回结果重新做 Zod 与原文子串校验。
 */
export class DifyProvider implements LLMProvider {
  readonly name = 'dify' as const;

  async extractCrmChanges(request: ExtractionRequest): Promise<ProviderExtractionResult> {
    if (request.faultMode === 'timeout') {
      throw new Error('DIFY_FAULT_TIMEOUT: 模拟 Dify Workflow 请求超时');
    }
    if (request.faultMode === 'outage') {
      throw new Error('DIFY_FAULT_OUTAGE: 模拟 Dify Workflow 服务不可用');
    }

    const baseUrl = (process.env.DIFY_BASE_URL || 'https://api.dify.ai/v1').replace(/\/+$/, '');
    const apiKey = process.env.DIFY_API_KEY_EXTRACT;
    if (!apiKey) {
      throw new Error('MISSING_DIFY_API_KEY_EXTRACT: 使用 AI_PROVIDER=dify 时请在 app/.env.local 中配置 DIFY_API_KEY_EXTRACT');
    }

    const transcriptText = request.transcript
      .map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`)
      .join('\n');

    const res = await fetch(`${baseUrl}/workflows/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: {
          transcript: transcriptText,
          opportunity_snapshot: JSON.stringify(request.readonlyOpportunity.fields),
          allowed_fields: request.allowedFields.join(', '),
        },
        response_mode: 'blocking',
        user: 'sales-crm-agent-app',
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`DIFY_HTTP_${res.status}: ${errBody.slice(0, 300)}`);
    }

    const payload = (await res.json()) as {
      data?: {
        outputs?: Record<string, unknown>;
        total_tokens?: number;
        status?: string;
        error?: string;
      };
    };

    if (payload.data?.status && payload.data.status !== 'succeeded') {
      throw new Error(`DIFY_WORKFLOW_FAILED: ${payload.data.error ?? payload.data.status}`);
    }

    const outputs = payload.data?.outputs ?? {};
    const rawCandidate = outputs.result ?? outputs.text ?? outputs.changes_json ?? outputs;
    const parsed = tryParseJson(rawCandidate);

    if (
      request.faultMode === 'fake_explicit' &&
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { changes?: unknown[] }).changes)
    ) {
      (parsed as { changes: unknown[] }).changes.push({
        target_object: 'opportunity',
        field_path: 'budget_status',
        field_label: '预算状态',
        proposed_value: '已全额锁死',
        evidence_type: 'explicit',
        evidence_quote: '客户明确承诺无条件批准全部预算并跳过采购流程',
        speaker: request.transcript[0]?.speaker ?? '未知说话人',
        timestamp: request.transcript[0]?.timestamp ?? '00:00',
        rationale: '【故障注入】测试 app 侧自动降级守卫。',
        confidence: 0.88,
      });
    }

    return {
      rawOutput: parsed,
      modelName: 'dify-workflow-gemini',
      provider: 'dify',
      promptTokens: payload.data?.total_tokens ?? 0,
      completionTokens: 0,
      tokenNote: 'Dify Workflow total_tokens 汇总值',
    };
  }
}
