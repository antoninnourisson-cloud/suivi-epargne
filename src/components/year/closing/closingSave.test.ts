// Ce que « Enregistrer » ferait d'une saisie, et les phrases de la barre du bas.
import { describe, expect, it } from 'vitest';
import { data, livret } from '../../../lib/closingTestHelpers';
import type { YearClosingInput } from '../../../lib/commands';
import { buildClosingSheet } from '../../../lib/yearClosingSheet';
import { emptyClosingEntry } from '../closingDrafts';
import { goalFieldText, pendingSave, savedSentence, saveHint, toTickNote } from './closingSave';

const accounts = [livret()];
const model = buildClosingSheet(data(accounts), 2026, new Date(2027, 0, 10, 12));
const pending = (goal: string | null) => pendingSave(model, accounts, { ...emptyClosingEntry(), goal }, '2027-01-10');
const nothing: YearClosingInput = { date: '2027-01-10', updates: [], rates: [] };

describe('closingSave', () => {
  it('le champ d’objectif montre la saisie, sinon l’enregistré, sinon la proposition', () => {
    const goal = { year: 2027, suggested: 2400, saved: 0 };
    expect(goalFieldText('', goal)).toBe('');
    expect(goalFieldText(null, { ...goal, current: 0 })).toBe('0');
    expect(goalFieldText(null, goal)).toBe('2400');
  });

  it('rien de saisi : rien à enregistrer', () => {
    expect(pending(null)).toMatchObject({ goalChange: null, somethingToSave: false });
  });

  it('objectif tapé, retiré ou illisible', () => {
    expect(pending('9 000')).toMatchObject({ goalChange: { year: 2027, amount: 9000 }, somethingToSave: true });
    expect(pending('0')).toMatchObject({ goalChange: null, goal: null });
    expect(pending('abc')).toMatchObject({ goal: undefined, goalChange: null, somethingToSave: true });
  });

  it('phrase de ce qui est enregistré', () => {
    expect(savedSentence(nothing, { year: 2027, amount: null })).toContain('Objectif 2027 retiré');
    expect(savedSentence(nothing, { year: 2027, amount: 9000 })).toContain('Objectif 2027 enregistré');
  });

  it('message de la barre et cases à recocher', () => {
    expect(saveHint(false, true)).toMatch(/^Rien à enregistrer/);
    expect(saveHint(true, true)).toMatch(/^Saisie restaurée/);
    expect(saveHint(true, false)).toMatch(/enregistrés ensemble/);
    const line = model.balances[0] ?? model.statements[0];
    expect(toTickNote(line ? [line, { ...line, name: 'PEL' }] : [])).toMatch(/^ Livret A, PEL : le montant a changé/);
  });
});
