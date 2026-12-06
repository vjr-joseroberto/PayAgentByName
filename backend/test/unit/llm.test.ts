import { describe, it, expect } from 'vitest';
import { resolveLlmSettings, buildLlmRequest, extractText, parseAnalysis, type LlmInput } from '../../src/domain/llm.js';

const INPUT: LlmInput = {
  ensName: 'padaria.pagadorb3ioxm.eth',
  payee: '0x6b52387d3816c151f17f2d4222dea7d0bc1bb8f3',
  amount: '0.50',
  token: 'USDC',
  description: 'Bread and coffee',
  dueDate: '2026-12-10',
  payeeKnown: true,
  previousPaymentsToPayee: 1,
  limits: { perPayment: '5', daily: '50', spentToday: '0' },
  ensSignals: { hasPreference: true, preferredToken: 'LINK' },
};

describe('RF-21/23: LLM settings are provider-agnostic', () => {
  it('no key → disabled; ANTHROPIC_API_KEY stays a valid alias of LLM_API_KEY', () => {
    expect(resolveLlmSettings({}).apiKey).toBeUndefined();
    expect(resolveLlmSettings({ ANTHROPIC_API_KEY: ' sk-ant-x ' }).apiKey).toBe('sk-ant-x');
    expect(resolveLlmSettings({ LLM_API_KEY: 'k1', ANTHROPIC_API_KEY: 'k2' }).apiKey).toBe('k1');
  });

  it('defaults to the Anthropic format and base URL', () => {
    const s = resolveLlmSettings({ LLM_API_KEY: 'k' });
    expect(s.provider).toBe('anthropic');
    expect(s.baseUrl).toBe('https://api.anthropic.com');
    expect(s.timeoutMs).toBe(15_000);
    expect(s.maxCalls).toBe(20);
  });

  it('OpenAI-compatible providers (DeepSeek, OpenAI, Groq…) use LLM_BASE_URL without a trailing slash', () => {
    const s = resolveLlmSettings({ LLM_PROVIDER: 'openai', LLM_BASE_URL: 'https://api.deepseek.com/', LLM_API_KEY: 'k', LLM_MODEL: 'deepseek-flash' });
    expect(s.provider).toBe('openai');
    expect(s.baseUrl).toBe('https://api.deepseek.com');
    expect(s.model).toBe('deepseek-flash');
  });

  it('rejects an unknown provider, a bad LLM_EXTRA_BODY and a non-object extra body', () => {
    expect(() => resolveLlmSettings({ LLM_PROVIDER: 'gemini' })).toThrow(/LLM_PROVIDER/);
    expect(() => resolveLlmSettings({ LLM_EXTRA_BODY: '{nope' })).toThrow(/LLM_EXTRA_BODY/);
    expect(() => resolveLlmSettings({ LLM_EXTRA_BODY: '[1]' })).toThrow(/LLM_EXTRA_BODY/);
  });

  it('LLM_EXTRA_BODY and LLM_JSON_MODE are parsed', () => {
    const s = resolveLlmSettings({ LLM_EXTRA_BODY: '{"thinking":{"type":"disabled"}}', LLM_JSON_MODE: 'false' });
    expect(s.extraBody).toEqual({ thinking: { type: 'disabled' } });
    expect(s.jsonMode).toBe(false);
    expect(resolveLlmSettings({}).jsonMode).toBe(true);
  });
});

describe('RF-21: request building per API format', () => {
  it('Anthropic format: /v1/messages, x-api-key, system as a top-level field', () => {
    const s = resolveLlmSettings({ LLM_API_KEY: 'k', LLM_MODEL: 'claude-haiku-5-5' });
    const r = buildLlmRequest(s, INPUT);
    expect(r.url).toBe('https://api.anthropic.com/v1/messages');
    expect(r.headers['x-api-key']).toBe('k');
    expect(r.headers['anthropic-version']).toBeDefined();
    const body = JSON.parse(r.body);
    expect(body.model).toBe('claude-haiku-5-5');
    expect(typeof body.system).toBe('string');
    expect(body.messages).toEqual([{ role: 'user', content: JSON.stringify(INPUT) }]);
  });

  it('OpenAI format: /chat/completions, Bearer token, json_object mode, system as a message', () => {
    const s = resolveLlmSettings({ LLM_PROVIDER: 'openai', LLM_BASE_URL: 'https://api.deepseek.com', LLM_API_KEY: 'k', LLM_MODEL: 'deepseek-flash' });
    const r = buildLlmRequest(s, INPUT);
    expect(r.url).toBe('https://api.deepseek.com/chat/completions');
    expect(r.headers.authorization).toBe('Bearer k');
    const body = JSON.parse(r.body);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toMatch(/json/i);
    expect(body.messages[1]).toEqual({ role: 'user', content: JSON.stringify(INPUT) });
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('LLM_JSON_MODE=false drops response_format and LLM_EXTRA_BODY is merged last', () => {
    const s = resolveLlmSettings({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k', LLM_JSON_MODE: 'false', LLM_EXTRA_BODY: '{"thinking":{"type":"disabled"}}' });
    const body = JSON.parse(buildLlmRequest(s, INPUT).body);
    expect(body.response_format).toBeUndefined();
    expect(body.thinking).toEqual({ type: 'disabled' });
  });
});

describe('RF-21: responses are validated, anything else becomes "no opinion"', () => {
  const analysis = { risk: 'low', suggestedVerdict: 'APPROVE', reasons: ['known payee'] };

  it('extracts text from both API formats', () => {
    const anthropic = { content: [{ type: 'thinking', thinking: '…' }, { type: 'text', text: JSON.stringify(analysis) }] };
    const openai = { choices: [{ message: { role: 'assistant', content: JSON.stringify(analysis) }, finish_reason: 'stop' }] };
    expect(parseAnalysis(extractText('anthropic', anthropic))).toEqual(analysis);
    expect(parseAnalysis(extractText('openai', openai))).toEqual(analysis);
  });

  it('accepts JSON wrapped in a markdown fence or surrounded by prose', () => {
    expect(parseAnalysis('```json\n' + JSON.stringify(analysis) + '\n```')).toEqual(analysis);
    expect(parseAnalysis('Here you go: ' + JSON.stringify(analysis) + ' Hope it helps.')).toEqual(analysis);
  });

  it('rejects blank, non-JSON and off-schema output', () => {
    expect(() => parseAnalysis('   ')).toThrow();
    expect(() => parseAnalysis('I cannot help')).toThrow();
    expect(() => parseAnalysis(JSON.stringify({ risk: 'low', suggestedVerdict: 'PAY_NOW', reasons: [] }))).toThrow();
    expect(() => parseAnalysis(JSON.stringify({ risk: 'extreme', suggestedVerdict: 'APPROVE', reasons: [] }))).toThrow();
    expect(() => parseAnalysis(JSON.stringify({ risk: 'low', suggestedVerdict: 'APPROVE', reasons: 'fine' }))).toThrow();
  });

  it('trims over-long advice (more than 5 reasons, long reasons) instead of discarding a valid verdict', () => {
    const noisy = { risk: 'medium', suggestedVerdict: 'REVIEW', reasons: Array.from({ length: 8 }, (_, i) => `reason ${i} ` + 'x'.repeat(300)) };
    const out = parseAnalysis(JSON.stringify(noisy));
    expect(out.suggestedVerdict).toBe('REVIEW');
    expect(out.reasons).toHaveLength(5);
    expect(out.reasons.every((r) => r.length <= 200)).toBe(true);
  });

  it('throws when the response has no text', () => {
    expect(() => extractText('anthropic', { content: [] })).toThrow();
    expect(() => extractText('openai', { choices: [] })).toThrow();
    expect(() => extractText('openai', { error: { message: 'Authentication Fails' } })).toThrow();
  });
});
