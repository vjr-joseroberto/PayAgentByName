import type { Verdict } from './invoice.js';

export const RANK: Record<Verdict, number> = { APPROVE: 2, REVIEW: 1, BLOCK: 0 };

/**
 * The final verdict is the most restrictive of the LLM opinion and the deterministic rules.
 * The LLM can never upgrade a rule verdict (RF-22): for every pair, rank(combine) <= rank(llm)
 * and rank(combine) <= rank(rules).
 */
export function combine(llm: Verdict | undefined, rules: Verdict): Verdict {
  if (!llm) return rules;
  return RANK[llm] <= RANK[rules] ? llm : rules;
}

export type RuleInput = {
  amount: bigint;
  maxPerPayment?: bigint;
  hasAddress: boolean;
  alreadyPaid: boolean;
  payeeApproved: boolean;
  hasAcceptedToken: boolean;
  dueDateValid: boolean;
};

/** Deterministic rules. They only see already-resolved data (no I/O). */
export function ruleVerdict(input: RuleInput): Verdict {
  if (input.amount <= 0n) return 'BLOCK';
  if (input.maxPerPayment !== undefined && input.amount > input.maxPerPayment) return 'BLOCK';
  if (!input.hasAddress) return 'BLOCK';
  if (input.alreadyPaid) return 'BLOCK';
  if (!input.payeeApproved) return 'REVIEW';
  if (!input.hasAcceptedToken) return 'REVIEW';
  if (!input.dueDateValid) return 'REVIEW';
  return 'APPROVE';
}
