// Les étapes de la clôture vues par la feuille : textes, boutons, compteur et avertissement.
import { describe, expect, it } from 'vitest';
import { data, drafts, livret } from '../../../lib/closingTestHelpers';
import { must } from '../../../lib/must';
import type { YearClosingStep } from '../../../lib/yearClosing';
import { buildClosingSheet } from '../../../lib/yearClosingSheet';
import {
  buttonVariant,
  closeYearWarning,
  closingProgress,
  detailOf,
  doneSummary,
  isInlineStep,
  stepButtons,
  stepItem,
  valueStep,
} from './closingSteps';

const model = buildClosingSheet(data([livret()]), 2026, new Date(2027, 0, 10, 12));
const stepOf = (id: string) =>
  must(
    model.closing.steps.find(s => s.id === id),
    `étape ${id}`,
  );
const done = (s: YearClosingStep): YearClosingStep => ({ ...s, done: true });

describe('closingSteps', () => {
  it('étapes saisies dans la feuille, et celle d’un compte', () => {
    expect(isInlineStep('interest')).toBe(true);
    expect(isInlineStep('close')).toBe(false);
    const balance = model.balances[0];
    if (balance) expect(valueStep(model, balance.accountId)).toBe('balances');
    expect(valueStep(model, 'inconnu')).toBe('statements');
    expect(stepItem(stepOf('interest'), 'inconnu')).toBeUndefined();
  });

  it('texte à faire, puis texte de la liste une fois faite', () => {
    const interest = stepOf('interest');
    expect(detailOf(model, interest)).toMatch(/^Ces comptes ont reçu leurs intérêts/);
    expect(detailOf(model, done(interest))).toBe(interest.detail);
  });

  it('résumé d’une étape faite : intérêts enregistrés, sinon le détail', () => {
    const interest = stepOf('interest');
    expect(doneSummary(model, interest)).toBe(interest.detail);
    const recorded = { ...model, interest: model.interest.map(l => ({ ...l, recorded: 150 })) };
    expect(doneSummary(recorded, interest)).toMatch(/^Intérêts enregistrés : 150,00\s€$/);
    expect(doneSummary(model, stepOf('archive'))).toBe('JSON et CSV téléchargés');
  });

  it('aucun bouton sous une étape saisie ici', () => {
    expect(stepButtons(model, stepOf('interest'))).toEqual([]);
    const close = stepOf('close');
    expect(stepButtons(model, close)).toBe(close.buttons);
  });

  it('seul « Clôturer » est plein, sans saisie en attente', () => {
    const close = stepOf('close');
    expect(buttonVariant(close, 0, undefined, false)).toBe('filled');
    expect(buttonVariant(close, 0, undefined, true)).toBe('tonal');
    expect(buttonVariant(close, 1, '2027-01-10', false)).toBe('outlined');
    expect(buttonVariant(done(stepOf('archive')), 0, undefined, false)).toBe('outlined');
  });

  it('compteur : une saisie complète compte avant l’enregistrement', () => {
    const before = closingProgress(model, drafts());
    const after = closingProgress(model, drafts({ credited: { la: '150' } }));
    expect(before.total).toBe(model.closing.steps.length);
    expect(after.percent).toBeGreaterThan(before.percent);
    const closed = { ...model, closing: { ...model.closing, closedOn: '2027-01-10' } };
    expect(closingProgress(closed, drafts()).summary).toBe('Année clôturée : plus de rappel de clôture.');
    const empty = { ...model, closing: { ...model.closing, steps: [] } };
    expect(closingProgress(empty, drafts())).toEqual({ total: 0, percent: 0, summary: '0 étape sur 0 faite' });
  });

  it('avertissement avant de clôturer', () => {
    expect(closeYearWarning([], false)).toBe('');
    expect(closeYearWarning(['Intérêts'], false)).toMatch(/^Il reste une étape :\n• Intérêts\n/);
    expect(closeYearWarning(['A', 'B'], true)).toMatch(/Il reste 2 étapes[\s\S]*\n\nDes saisies ne sont pas/);
    expect(closeYearWarning([], true)).toMatch(/^Des saisies/);
  });
});
