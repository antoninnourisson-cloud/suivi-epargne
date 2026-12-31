// Ce que le rituel enregistre, le bilan du dernier écran et le nom de la feuille.
import { describe, it, expect } from 'vitest';
import { buildRecordPay, payDoneView, paySheetLabel, paySummaryOf, type PayDraft } from './payDraftRecord';
import { AccountType, type PayChecklistLine, type PayRecord } from '../types';

const book: PayChecklistLine = { key: 's:la', label: 'Livret A', amount: 300, kind: 'saving', accountId: 'la' };
const draft: PayDraft = {
  all: true,
  existing: undefined,
  receivedOn: '2026-10-27',
  month: '2026-11',
  amount: 2000,
  bonus: 0,
  kind: undefined,
  nature: undefined,
  balance: { before: 0, source: 'unknown' },
  currentAccountId: 'cc',
  payslipId: undefined,
  refund: 0,
  repaidIds: [],
  lines: [book],
  leisureLine: undefined,
  leisureLive: 1700,
  frozen: false,
  rows: {},
  added: [],
  doneBefore: {},
  savingAccounts: [
    {
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      institution: 'B',
      totalAmount: 0,
      ownedAmount: 0,
      parentalCapital: 0,
      movements: [],
    },
  ],
  unplaced: undefined,
  transferDate: '2026-10-28',
};
const built = (over: Partial<PayDraft> = {}) => {
  const r = buildRecordPay({ ...draft, ...over });
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('payDraftRecord', () => {
  it('refuse une date ou un montant illisible avec une phrase', () => {
    expect(buildRecordPay({ ...draft, transferDate: '' })).toEqual({ error: 'Date des virements invalide.' });
    expect(buildRecordPay({ ...draft, rows: { 's:la': { checked: true, amount: 'x', already: false } } })).toEqual({
      error: 'Montant non reconnu pour « Livret A ».',
    });
    expect(buildRecordPay({ ...draft, added: [{ id: '1', accountId: 'la', amount: '', checked: true }] })).toEqual({
      error: 'Montant non reconnu pour « Livret A ».',
    });
  });

  it('« Tout marquer fait » ajoute le plaisir et coche tout', () => {
    const { input, leisureAmount } = built();
    expect(leisureAmount).toBe(1700);
    expect(input.done).toEqual([
      { key: 's:la', amount: 300 },
      { key: 't:leisure', amount: 1700 },
    ]);
    // Solde inconnu : aucun constat sur le compte courant.
    expect(input).not.toHaveProperty('currentAccountId');
  });

  it('n’enregistre que les cases cochées, et le constat seulement avec un solde', () => {
    expect(built({ all: false }).input.done).toEqual([]);
    const known = { seen: 2000, before: 0, source: 'typed' as const };
    expect(built({ balance: known }).input.currentAccountId).toBe('cc');
    expect(built({ balance: known, all: false }).input).not.toHaveProperty('currentAccountId');
  });

  it('donne une clé libre aux autres comptes et ne place pas un plaisir négatif', () => {
    const { input, leisureAmount } = built({
      leisureLive: -5,
      lines: [{ ...book, key: 'a:la' }],
      added: [{ id: '1', accountId: 'la', amount: '0,01', checked: false }],
    });
    expect(leisureAmount).toBe(0);
    expect(input.lines.map(l => l.key)).toEqual(['a:la', 'a:la-2']);
  });

  it('résume ce qui vient d’être fait, sans estimation avec une prime', () => {
    const { sentLines, extraLines, input, leisureAmount } = built();
    const base = { sentLines, extraLines, done: input.done, amount: 2000, loanAmount: 0, leisureAmount };
    expect(paySummaryOf({ ...base, bonus: 0 })).toEqual({
      placed: 300,
      transfers: 0,
      leisure: 1700,
      left: 0,
      fromCurrent: 0,
      monthly: 300,
    });
    expect(paySummaryOf({ ...base, bonus: 100, done: [] })).toMatchObject({ left: 1, monthly: 0 });
  });

  it('prépare le dernier écran : lignes non nulles et année arrondie à la centaine', () => {
    const view = payDoneView({ placed: 0, transfers: 0, leisure: 10, left: 1, fromCurrent: 0, monthly: 304 });
    expect(view.rows).toEqual([{ label: 'Plaisir', value: 10 }]);
    expect(view.nothingDone).toBe(true);
    expect(view.year).toBe(3600);
  });

  it('nomme la feuille selon le cas', () => {
    const regular: PayRecord = {
      id: 'p',
      receivedOn: '2026-10-27',
      savingsMonth: '2026-11',
      amount: 1,
      lines: [],
      done: {},
    };
    const extra: PayRecord = { ...regular, kind: 'extra' };
    expect(paySheetLabel(true, extra, 'extra')).toBe("J'ai reçu ma paie");
    expect(paySheetLabel(false, extra, 'extra')).toBe("Modifier l'argent reçu");
    expect(paySheetLabel(false, regular, undefined)).toBe('Modifier la paie');
    expect(paySheetLabel(false, undefined, 'extra')).toBe('Argent reçu');
    expect(paySheetLabel(false, undefined, undefined)).toBe("J'ai reçu ma paie");
  });
});
