// Répartition du rituel : totaux, reste pour le plaisir, montants rétablis ou ramenés.
import { describe, it, expect } from 'vitest';
import {
  fitSavingsPlan,
  isBelowFloor,
  isFixedLine,
  isPlanModified,
  isProjectsReduced,
  lowerAdded,
  lowerRows,
  newAddedRow,
  planTotals,
  resetRows,
  rowFor,
  type Rows,
} from './payDraftPlan';
import { AccountType, type PayChecklistLine, type SavingsAccount } from '../types';

const rent: PayChecklistLine = { key: 't:rent', label: 'Loyer', amount: 800, kind: 'transfer' };
const book: PayChecklistLine = { key: 's:la', label: 'Livret A', amount: 300, kind: 'saving', accountId: 'la' };
const leisure: PayChecklistLine = { key: 't:leisure', label: 'Plaisir', amount: 200, kind: 'transfer' };
const lines = [rent, book, leisure];
const other = { id: 'x', accountId: 'la', amount: '10,01', checked: true };
const totals = { lines, added: [], rows: {}, doneBefore: {}, loanAmount: 0, amount: 1300, before: 0 };
const account = (id: string): SavingsAccount => ({
  id,
  name: id,
  type: AccountType.LIVRET_A,
  institution: 'B',
  totalAmount: 0,
  ownedAmount: 0,
  parentalCapital: 0,
  movements: [],
});

describe('payDraftPlan', () => {
  it('ne compte pas le plaisir ni les projets parmi les virements fixes', () => {
    expect(isFixedLine(rent)).toBe(true);
    expect(isFixedLine(leisure)).toBe(false);
    expect(isFixedLine({ ...rent, key: 't:projects' })).toBe(false);
    expect(isFixedLine(book)).toBe(false);
  });

  it('propose le conseil tant que la ligne n’est pas touchée', () => {
    expect(rowFor({}, book)).toEqual({ checked: false, amount: '300', accountId: 'la', already: false });
  });

  it('équilibre par le plaisir, au centime, même négatif', () => {
    const t = planTotals({ ...totals, added: [other], loanAmount: 100, before: 0.01 });
    expect(t).toMatchObject({ fixedSum: 900, savingSum: 310.01, projectsSum: 0, available: 1300.01 });
    expect(t.leisureLive).toBe(90);
    const short = planTotals({ ...totals, amount: null });
    expect(short.leisureLive).toBe(-1100);
    expect(short.leisureShown).toBe(0);
  });

  it('compte le montant fait d’une ligne déjà faite, et zéro pour l’illisible', () => {
    const rows: Rows = { 's:la': { checked: true, amount: 'abc', already: false } };
    expect(planTotals({ ...totals, rows }).savingSum).toBe(0);
    expect(planTotals({ ...totals, rows, doneBefore: { 's:la': { amount: 250 } } }).savingSum).toBe(250);
  });

  it('voit une correction, puis rétablit le conseil en gardant la case', () => {
    const rows: Rows = { 's:la': { checked: true, amount: '1', accountId: 'la', already: false } };
    expect(isPlanModified(lines, [], {}, {})).toBe(false);
    expect(isPlanModified(lines, [], rows, {})).toBe(true);
    expect(isPlanModified(lines, [other], {}, {})).toBe(true);
    expect(isPlanModified(lines, [], rows, { 's:la': { amount: 1 } })).toBe(false);
    expect(resetRows(rows, lines)['s:la']).toEqual({ checked: true, amount: '300', accountId: 'la', already: false });
  });

  it('ramène l’épargne de ce qui dépasse, sans rien proposer sinon', () => {
    const args = { projectLine: undefined, savingLines: [book], added: [], doneBefore: {}, valueOf: () => 300 };
    expect(fitSavingsPlan({ ...args, over: 0 })).toBeUndefined();
    const fit = fitSavingsPlan({ ...args, over: 50 });
    expect(fit).toEqual({ to: 250, lowered: { 's:la': 250 } });
    expect(lowerRows({}, lines, { 's:la': 250 })['s:la']?.amount).toBe('250');
    expect(lowerAdded([other], { '+x': 0 })[0]?.amount).toBe('0');
    expect(lowerAdded([other], {})[0]).toBe(other);
  });

  it('ajoute le premier compte sans ligne, sinon le premier', () => {
    const la = account('la');
    const args = { list: [other], savingAccounts: [la, account('av')], first: la, lines, stamp: 5 };
    expect(newAddedRow(args)).toEqual({ id: '5-1', accountId: 'av', amount: '', checked: true });
    expect(newAddedRow({ ...args, savingAccounts: [la] }).accountId).toBe('la');
  });

  it('signale projets réduits et plaisir sous le minimum', () => {
    expect(isProjectsReduced(100, 99.99)).toBe(true);
    expect(isProjectsReduced(100, 100)).toBe(false);
    expect(isBelowFloor(199.99, 200)).toBe(true);
    expect(isBelowFloor(200, 200)).toBe(false);
    expect(isBelowFloor(-1, 0)).toBe(false);
  });
});
