// Étape 1 de « J'ai reçu ma paie » : montants saisis, mois proposés, montant prérempli, frais.
import { describe, it, expect } from 'vitest';
import {
  bonusExceeds,
  chosenKind,
  dayLabel,
  differsFromSlip,
  duePayDate,
  expectedPay,
  initialReceivedAmount,
  isSlipGapShown,
  monthLabel,
  monthOptions,
  parseAmount,
  parseBonus,
  payReviewAt,
  refundGuessFor,
  salaryAfterRefund,
  slipGapOf,
} from './payDraft';
import { emptyData } from './schema';
import type { Advance, PayRecord } from '../types';

const pay = (over: Partial<PayRecord> = {}): PayRecord => ({
  id: 'p',
  receivedOn: '2026-10-27',
  savingsMonth: '2026-11',
  amount: 2000,
  lines: [],
  done: {},
  ...over,
});
const work: Advance = { id: 'a', kind: 'work', amount: 40, date: '2026-10-02' };
const open: Parameters<typeof duePayDate>[0] = {
  key: '2026-11',
  start: '2026-10-27',
  end: '2026-11-26',
  payMonth: '2026-10',
  source: 'payday',
};

describe('payDraft', () => {
  it('lit un montant positif, refuse le vide, l’illisible et le négatif', () => {
    expect(parseAmount('1 234,56')).toBe(1234.56);
    expect(parseAmount('0')).toBe(0);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('-1')).toBeNull();
  });

  it('ajoute l’année au jour et au mois d’une autre année', () => {
    expect(dayLabel('2026-10-27', '2026-10-30')).toBe('27 octobre');
    expect(dayLabel('2025-12-31', '2026-01-01')).toBe('31 décembre 2025');
    expect(monthLabel('2027-01', '2026-12-31')).toContain('2027');
    expect(monthLabel('2026-12', '2026-12-31')).not.toContain('2026');
  });

  it('propose le jour de paie passé seulement pour le mois en cours', () => {
    expect(duePayDate(open, '2026-10-29', 27)).toBe('2026-10-27');
    expect(duePayDate(open, '2026-12-29', 27)).toBeUndefined();
    expect(duePayDate({ ...open, source: 'calendar' }, '2026-10-29', 27)).toBeUndefined();
  });

  it('ne propose aucun bilan quand la motivation est coupée', () => {
    const doc = emptyData();
    doc.config.gamification = false;
    expect(payReviewAt(doc, '2026-10-27', '2026-10-30')).toBeUndefined();
  });

  it('estime une paie nulle sans salaire, positive avec', () => {
    const doc = emptyData();
    doc.config.grossAnnual = 0;
    expect(expectedPay(doc, '2026-10-27')).toBe(0);
    doc.config.grossAnnual = 36000;
    expect(expectedPay(doc, '2026-10-27')).toBeGreaterThan(0);
  });

  it('garde la nature d’une paie déclarée, sinon suit le choix puis la suggestion', () => {
    expect(chosenKind(pay({ kind: 'extra' }), 'regular', undefined)).toBe('extra');
    expect(chosenKind(pay(), 'extra', 'extra')).toBeUndefined();
    expect(chosenKind(undefined, undefined, 'extra')).toBe('extra');
    expect(chosenKind(undefined, 'regular', 'extra')).toBeUndefined();
    expect(chosenKind(undefined, undefined, undefined)).toBeUndefined();
  });

  it('préremplit : paie déclarée, puis relevé, puis paie estimée', () => {
    const base = { doc: emptyData(), today: '2026-10-30', expected: 1500 };
    expect(initialReceivedAmount({ ...base, existing: pay({ amount: 0.1, reimbursed: 0.2 }), prefillAmount: 9 })).toBe(
      0.3,
    );
    expect(initialReceivedAmount({ ...base, existing: undefined, prefillAmount: 0 })).toBe(0);
    expect(initialReceivedAmount({ ...base, existing: undefined, prefillAmount: undefined })).toBe(1500);
  });

  it('retire les frais remboursés sans descendre sous zéro', () => {
    expect(salaryAfterRefund(2000.01, 40)).toEqual({ amount: 1960.01, refundTooHigh: false });
    expect(salaryAfterRefund(30, 40)).toEqual({ amount: 0, refundTooHigh: true });
    expect(salaryAfterRefund(null, 40)).toEqual({ amount: null, refundTooHigh: false });
  });

  it('devine les frais d’après l’écart à la paie habituelle, jamais sur un versement en plus', () => {
    expect(refundGuessFor([work], undefined, 2040, 2000)).toEqual([work]);
    expect(refundGuessFor([work], 'extra', 2040, 2000)).toEqual([]);
    expect(refundGuessFor([work], undefined, null, 2000)).toEqual([]);
    expect(refundGuessFor([work], undefined, 2000, 2000)).toEqual([]);
  });

  it('lit la prime et refuse celle qui dépasse le montant', () => {
    expect(parseBonus('  ')).toBe(0);
    expect(parseBonus('x')).toBeNull();
    expect(bonusExceeds(100, 100.01)).toBe(true);
    expect(bonusExceeds(100, 100)).toBe(false);
    expect(bonusExceeds(null, 5)).toBe(false);
    expect(bonusExceeds(5, null)).toBe(false);
  });

  it('propose le mois précédent, le mois même et le suivant', () => {
    expect(monthOptions('2026-12')).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('annonce l’écart avec la fiche à partir de 50 centimes', () => {
    expect(slipGapOf(undefined, 2000)).toBeUndefined();
    expect(slipGapOf(2000.3, 2000)).toBe(0.3);
    expect(isSlipGapShown(0.49)).toBe(false);
    expect(isSlipGapShown(-0.5)).toBe(true);
    expect(differsFromSlip(2000, 2000)).toBe(false);
    expect(differsFromSlip(2000, 2000.01)).toBe(true);
  });
});
