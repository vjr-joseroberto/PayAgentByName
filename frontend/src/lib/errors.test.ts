import { describe, it, expect } from 'vitest';
import { labelForError, statusTone } from './errors';

describe('errors', () => {
  it('maps every router error name to a human label', () => {
    expect(labelForError('PayeeNotApproved')).toBe('Payee not approved');
    expect(labelForError('ExceedsDailyCap')).toBe('Daily limit reached');
    expect(labelForError('InvoiceAlreadyPaid')).toBe('Invoice already paid');
    expect(labelForError('InsufficientOutput')).toBe('Swap output diverted or too low');
    expect(labelForError('TokenNotAccepted')).toBe('Payee does not accept this token');
  });

  it('falls back to a generic label for unknown names', () => {
    expect(labelForError('SomethingElse')).toBe('Payment rejected by the governed account');
    expect(labelForError(undefined)).toBe('Payment rejected by the governed account');
  });

  it('maps statuses to tones', () => {
    expect(statusTone('PAID')).toBe('ok');
    expect(statusTone('ONCHAIN_REJECTED')).toBe('warn');
    expect(statusTone('BLOCKED')).toBe('bad');
    expect(statusTone('ANALYZED')).toBe('brand');
    expect(statusTone('WEIRD')).toBe('muted');
  });
});
