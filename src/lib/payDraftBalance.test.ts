// Compte courant du rituel : solde saisi, paie ajoutée au document, solde d'avant et phrase d'aide.
import { describe, it, expect } from 'vitest';
import {
  balanceHelpText,
  debitsSinceReceipt,
  docWithDraftPay,
  draftBalance,
  parseBalance,
  readBalanceField,
  restTone,
  savedSeenTextOf,
} from './payDraftBalance';
import { emptyData } from './schema';

const draft = {
  doc: emptyData(),
  existingId: undefined,
  kind: undefined,
  dateOk: true,
  receivedOn: '2026-10-27',
  month: '2026-11',
  amount: null,
};
const balance = {
  seen: 2500,
  includesPay: true,
  typed: 2000,
  debited: 0,
  balanceText: '2500',
  prefillSource: undefined,
  savedUntouched: false,
  savedSource: undefined,
};

describe('payDraftBalance', () => {
  it('lit un solde négatif, avec le signe typographique', () => {
    expect(parseBalance('−50')).toBe(-50);
    expect(readBalanceField(' ')).toBeUndefined();
    expect(readBalanceField('abc')).toBeNull();
    expect(readBalanceField('0')).toBe(0);
  });

  it('montre le solde enregistré, rien s’il est inconnu', () => {
    expect(savedSeenTextOf(undefined)).toBe('');
    expect(savedSeenTextOf({ before: 0, source: 'unknown', seen: 5 })).toBe('');
    expect(savedSeenTextOf({ before: 0, source: 'typed', seen: 430.5 })).toBe('430,50');
  });

  it('ajoute la paie en cours au document, sauf versement en plus ou date illisible', () => {
    expect(docWithDraftPay(draft).pays).toEqual([
      { id: 'en-cours', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 0, lines: [], done: {} },
    ]);
    expect(docWithDraftPay({ ...draft, kind: 'extra' })).toBe(draft.doc);
    expect(docWithDraftPay({ ...draft, dateOk: false })).toBe(draft.doc);
  });

  it('ne cherche aucun prélèvement sans jour de lecture', () => {
    const base = { docWithPay: draft.doc, kind: undefined, dateOk: true, receivedOn: '2026-10-27', month: '2026-11' };
    expect(debitsSinceReceipt({ ...base, readOn: undefined })).toEqual({ total: 0, labels: [] });
  });

  it('déduit la paie et rend les prélèvements passés', () => {
    expect(draftBalance(balance)).toEqual({ seen: 2500, before: 500, source: 'typed', withPay: true });
    expect(draftBalance({ ...balance, includesPay: false, debited: 0.01 })).toEqual({
      seen: 2500,
      before: 2500.01,
      source: 'typed',
      withPay: false,
      debited: 0.01,
    });
    expect(draftBalance({ ...balance, seen: undefined })).toEqual({ before: 0, source: 'unknown' });
    expect(draftBalance({ ...balance, balanceText: null, prefillSource: 'known' }).source).toBe('known');
    expect(draftBalance({ ...balance, savedUntouched: true, savedSource: 'estimated' }).source).toBe('estimated');
  });

  it('dit d’où vient le solde proposé', () => {
    const base = { seen: 100, balanceText: null, editing: false, today: '2026-10-30' };
    expect(balanceHelpText({ ...base, prefill: { source: 'known', checkedOn: '2026-10-28', days: 2 } })).toBe(
      'Solde enregistré le 28 octobre.',
    );
    expect(
      balanceHelpText({ ...base, prefill: { source: 'estimated', checkedOn: '2026-10-29', days: 1, known: 0 } }),
    ).toContain('(hier)');
    expect(balanceHelpText({ ...base, seen: undefined, prefill: { checkedOn: '2026-08-01', days: 90 } })).toContain(
      'il y a 90 jours : trop ancien',
    );
    expect(balanceHelpText({ ...base, seen: undefined, editing: true, prefill: {} })).toContain('Sans votre solde');
    expect(balanceHelpText({ ...base, seen: undefined, prefill: {} })).toBe(
      'Le solde affiché par votre banque, maintenant.',
    );
  });

  it('distingue reste, découvert et rien au demi-centime', () => {
    expect(restTone(0.01)).toBe('left');
    expect(restTone(-0.01)).toBe('overdraft');
    expect(restTone(0)).toBe('none');
  });
});
