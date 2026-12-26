import { DifyProvider } from '@/lib/providers/dify-provider';
import { MockProvider } from '@/lib/providers/mock-provider';
import { OpenAICompatibleProvider } from '@/lib/providers/openai-provider';
import type { LLMProvider } from '@/lib/providers/types';

export function getProvider(override?: string): LLMProvider {
  const mode = (override || process.env.AI_PROVIDER || 'mock').toLowerCase();
  if (mode === 'openai') return new OpenAICompatibleProvider();
  if (mode === 'dify') return new DifyProvider();
  return new MockProvider();
}
