// Ce que les champs de la clôture affichent : lecture d'un montant, seuils et textes.
import { describe, expect, it } from 'vitest';
import { data, livret } from '../../../lib/closingTestHelpers';
import { buildClosingSheet } from '../../../lib/yearClosingSheet';
import { must } from '../../../lib/must';
import {
  eur0,
  eur2,
  goalSupporting,
  hasWithdrawals,
  keepsToday,
  moneyFieldValue,
  offersSuggestedGoal,
  proposedSupporting,
  rateText,
  showsParentalInterest,
} from './closingFields';

const model = buildClosingSheet(data([livret()]), 2026, new Date(2027, 0, 10, 12));
const line = must(model.balances[0] ?? model.statements[0], 'une ligne de solde');
const goal = { year: 2027, suggested: 2400, saved: 1000 };

describe('closingFields', () => {
  it('montants et taux écrits à la française', () => {
    expect(eur0(1200)).toMatch(/^1\s200\s€$/);
    expect(eur2(0)).toMatch(/^0,00\s€$/);
    expect(rateText(2.5)).toBe('2,5');
    expect(rateText(3)).toBe('3');
  });

  it('un montant lisible, vide, illisible ou négatif', () => {
    expect(moneyFieldValue('12,50', true)).toEqual({ current: 12.5, unreadable: undefined });
    expect(moneyFieldValue('0', true)).toEqual({ current: 0, unreadable: undefined });
    expect(moneyFieldValue('', true)).toEqual({ current: Number.NaN, unreadable: undefined });
    expect(moneyFieldValue('abc', true)).toEqual({ current: Number.NaN, unreadable: 'abc' });
    expect(moneyFieldValue('-5', true)).toEqual({ current: Number.NaN, unreadable: '-5' });
    // Une proposition négative de Pécule s'affiche telle quelle.
    expect(moneyFieldValue('-5', false)).toEqual({ current: -5, unreadable: undefined });
  });

  it('solde proposé négatif : expliqué tant que rien n’est tapé', () => {
    expect(proposedSupporting(undefined, -0.01)).toMatch(/en négatif/);
    expect(proposedSupporting(undefined, 0)).toBeUndefined();
    expect(proposedSupporting('12', -1)).toBeUndefined();
  });

  it('retraits à partir d’un centime, intérêts des parents à partir d’un euro', () => {
    expect(hasWithdrawals({ ...line, withdrawalsOfYear: 0.01 })).toBe(true);
    expect(hasWithdrawals({ ...line, withdrawalsOfYear: 0 })).toBe(false);
    expect(hasWithdrawals({ ...line, withdrawalsOfYear: undefined })).toBe(false);
    expect(showsParentalInterest(1)).toBe(true);
    expect(showsParentalInterest(0.99)).toBe(false);
  });

  it('« Garder cet objectif » : sans objectif enregistré et dès un euro', () => {
    expect(offersSuggestedGoal(goal)).toBe(true);
    expect(offersSuggestedGoal({ ...goal, suggested: 0 })).toBe(false);
    expect(offersSuggestedGoal({ ...goal, current: 5000 })).toBe(false);
  });

  it('aide de l’objectif : rythme du plan, prêt, mis de côté ou objectif enregistré', () => {
    expect(goalSupporting({ ...goal, monthly: 200, loan: 50 }, 2026)).toMatch(/200\s€ par mois, moins 50\s€ de prêt/);
    expect(goalSupporting({ ...goal, monthly: 200 }, 2026)).not.toMatch(/prêt étudiant/);
    expect(goalSupporting(goal, 2026)).toMatch(/^Proposé d'après ce que vous avez mis de côté\. En 2026/);
    expect(goalSupporting({ ...goal, current: 5000 }, 2026)).toMatch(/Saisissez 0 pour retirer l'objectif\.$/);
    expect(keepsToday('4 janvier')).toContain('le 4 janvier');
  });
});
