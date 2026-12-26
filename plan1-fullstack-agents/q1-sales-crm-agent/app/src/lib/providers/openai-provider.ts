import fs from 'fs';
import path from 'path';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject } from 'ai';
import { ExtractionOutputSchema } from '@/lib/core/schema';
import type { ExtractionRequest, LLMProvider, ProviderExtractionResult } from '@/lib/providers/types';

function loadPromptTemplate(): string {
  const promptPath = path.join(process.cwd(), 'prompts', 'extract_crm_changes.md');
  if (fs.existsSync(promptPath)) {
    return fs.readFileSync(promptPath, 'utf-8');
  }
  return '请从销售会议转写稿中提取 CRM 商机字段变更，严格区分 explicit 与 inferred，并给出原话摘录。';
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = 'openai' as const;

  async extractCrmChanges(request: ExtractionRequest): Promise<ProviderExtractionResult> {
    if (request.faultMode === 'timeout') {
      throw new Error('OPENAI_FAULT_TIMEOUT: 模拟模型请求超时');
    }
    if (request.faultMode === 'outage') {
      throw new Error('OPENAI_FAULT_OUTAGE: 模拟模型服务不可用');
    }

    const apiKey = process.env.LLM_API_KEY;
    if (!apiKey) {
      throw new Error('MISSING_LLM_API_KEY: 使用 AI_PROVIDER=openai 时请在 app/.env.local 中配置 LLM_API_KEY');
    }

    const baseURL = process.env.LLM_BASE_URL || 'https://api.openai.com/v1';
    const modelName = process.env.LLM_MODEL || 'gpt-4o-mini';

    const openai = createOpenAI({ apiKey, baseURL });
    const system = loadPromptTemplate();
    const transcriptText = request.transcript
      .map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`)
      .join('\n');

    const prompt = [
      `## 当前商机只读快照`,
      `商机名称：${request.readonlyOpportunity.name}（客户：${request.readonlyOpportunity.account_name}）`,
      `当前字段：${JSON.stringify(request.readonlyOpportunity.fields, null, 2)}`,
      `允许提取的字段：${request.allowedFields.join(', ')}`,
      ``,
      `## 会议转写稿`,
      transcriptText,
    ].join('\n');

    const result = await generateObject({
      model: openai(modelName),
      schema: ExtractionOutputSchema,
      system,
      prompt,
      temperature: 0.1,
    });

    const rawOutput = structuredClone(result.object);
    if (request.faultMode === 'fake_explicit') {
      rawOutput.changes.push({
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
      rawOutput,
      modelName,
      provider: 'openai',
      promptTokens: result.usage?.promptTokens ?? 0,
      completionTokens: result.usage?.completionTokens ?? 0,
    };
  }
}
