import { describe, it, expect } from 'vitest';
import { taxBalanceSentence, withTaxNoticeBalance } from './taxNoticeBalance';

describe('taxBalanceSentence', () => {
  it('reste à payer avec sa date, remboursement, et sans date', () => {
    const flat = (s: string) => s.replace(/\s/g, ' ');
    expect(flat(taxBalanceSentence({ kind: 'due', amount: 320, date: '2026-12-15' }))).toBe(
      'Reste à payer : 320 €, prélevé le 15 décembre 2026',
    );
    expect(flat(taxBalanceSentence({ kind: 'refund', amount: 150.5, date: '2026-09-01' }))).toBe(
      'Remboursement : 150,50 €, versé vers le 1er septembre 2026',
    );
    expect(flat(taxBalanceSentence({ kind: 'due', amount: 80 }))).toBe('Reste à payer : 80 €');
  });
});

describe('withTaxNoticeBalance', () => {
  const due = { kind: 'due' as const, amount: 320 };
  const refund = { kind: 'refund' as const, amount: 150.5 };

  it('range le solde sous son année, sans toucher aux autres ni à l’objet reçu', () => {
    const before = { 2024: refund };
    expect(withTaxNoticeBalance(before, 2025, due)).toEqual({ 2024: refund, 2025: due });
    expect(before).toEqual({ 2024: refund });
    expect(withTaxNoticeBalance(undefined, 2025, due)).toEqual({ 2025: due });
  });

  it('un avis relu sans solde retire l’ancien ; plus aucun solde : le champ disparaît', () => {
    expect(withTaxNoticeBalance({ 2024: refund, 2025: due }, 2025, undefined)).toEqual({ 2024: refund });
    expect(withTaxNoticeBalance({ 2025: due }, 2025, undefined)).toBeUndefined();
    expect(withTaxNoticeBalance(undefined, 2025, undefined)).toBeUndefined();
  });
});
