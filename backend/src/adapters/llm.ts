import { config } from '../config.js';
import { buildLlmRequest, extractText, parseAnalysis, type Analysis, type LlmInput } from '../domain/llm.js';

export type { Analysis, LlmInput };

export type LlmResult = {
  analysis?: Analysis;
  unavailableReason?: string;
  latencyMs: number;
  model: string;
};

let calls = 0;
export function resetLlmCalls() {
  calls = 0;
}

/** Advisory risk analysis against any Anthropic- or OpenAI-compatible API. Any failure → rules-only fallback (RF-23). */
export async function analyzeInvoice(input: LlmInput): Promise<LlmResult> {
  const s = config.llm;
  const started = Date.now();
  const model = s.model;

  if (!s.apiKey) return { unavailableReason: 'no_key', latencyMs: 0, model };
  if (calls >= s.maxCalls) return { unavailableReason: 'call_limit', latencyMs: 0, model };
  calls += 1;

  try {
    const req = buildLlmRequest(s, input);
    const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body, signal: AbortSignal.timeout(s.timeoutMs) });
    const raw = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 160)}`);
    const analysis = parseAnalysis(extractText(s.provider, JSON.parse(raw)));
    return { analysis, latencyMs: Date.now() - started, model };
  } catch (e) {
    return { unavailableReason: e instanceof Error ? e.message.slice(0, 200) : String(e), latencyMs: Date.now() - started, model };
  }
}
