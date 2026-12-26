import { describe, expect, it, vi } from 'vitest';
import { DifyProvider } from '@/lib/providers/dify-provider';
import { OpenAICompatibleProvider } from '@/lib/providers/openai-provider';

const BASE_REQ = {
  transcript: [
    { id: 't1', speaker: '客户', timestamp: '00:10', text: '预算控制在 100 万以内。' },
  ],
  readonlyOpportunity: {
    id: 'opp-1',
    name: '测试',
    account_name: '测试公司',
    fields: { amount: '80 万' },
  },
  allowedFields: ['amount', 'stage'],
};

describe('providers', () => {
  it('未配置 LLM_API_KEY 时 OpenAICompatibleProvider 抛出明确诊断错误', async () => {
    const old = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      await expect(new OpenAICompatibleProvider().extractCrmChanges(BASE_REQ)).rejects.toThrow(
        /MISSING_LLM_API_KEY/,
      );
    } finally {
      if (old !== undefined) process.env.LLM_API_KEY = old;
    }
  });

  it('未配置 DIFY_API_KEY_EXTRACT 时 DifyProvider 抛出明确诊断错误', async () => {
    const old = process.env.DIFY_API_KEY_EXTRACT;
    delete process.env.DIFY_API_KEY_EXTRACT;
    try {
      await expect(new DifyProvider().extractCrmChanges(BASE_REQ)).rejects.toThrow(
        /MISSING_DIFY_API_KEY_EXTRACT/,
      );
    } finally {
      if (old !== undefined) process.env.DIFY_API_KEY_EXTRACT = old;
    }
  });

  it('DifyProvider 能解析 Workflow 返回的 JSON 字符串输出', async () => {
    process.env.DIFY_API_KEY_EXTRACT = 'app-test-key';
    const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            status: 'succeeded',
            total_tokens: 320,
            outputs: {
              result: JSON.stringify({
                summary: '提取 1 条',
                changes: [
                  {
                    target_object: 'opportunity',
                    field_path: 'amount',
                    field_label: '预计金额',
                    proposed_value: '100 万',
                    evidence_type: 'explicit',
                    evidence_quote: '预算控制在 100 万以内',
                    speaker: '客户',
                    timestamp: '00:10',
                    rationale: '明确提及',
                    confidence: 0.95,
                  },
                ],
              }),
            },
          },
        }),
        { status: 200 },
      ),
    );

    try {
      const res = await new DifyProvider().extractCrmChanges(BASE_REQ);
      expect(res.provider).toBe('dify');
      expect(res.promptTokens).toBe(320);
      expect((res.rawOutput as { changes: unknown[] }).changes).toHaveLength(1);
    } finally {
      mockFetch.mockRestore();
      delete process.env.DIFY_API_KEY_EXTRACT;
    }
  });
});
