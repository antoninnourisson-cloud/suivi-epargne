// Ce qu'un relevé lu met dans les champs d'un compte.
import { describe, expect, it } from 'vitest';
import { av, data, livret } from '../../../lib/closingTestHelpers';
import { must } from '../../../lib/must';
import { buildClosingSheet } from '../../../lib/yearClosingSheet';
import { statementFill } from './statementFill';

const model = buildClosingSheet(data([livret(), av(5000)]), 2026, new Date(2027, 0, 10, 12));
const line = must(
  model.statements.find(l => l.accountId === 'av'),
  'relevé de l’assurance vie',
);

describe('statementFill', () => {
  it('valeur, versements et taux vont dans leurs champs', () => {
    const { steps, note } = statementFill(model, line, { valueAtYearEnd: 5200, deposits: 0, rate: 2.5 });
    expect(steps).toEqual(['statements']);
    expect(note.filled).toEqual({ values: '5200', deposits: '0', rates: '2,5' });
    expect(note.summary).toMatch(/^Lu sur le relevé : valeur 5\s200,00\s€, versements 0,00\s€, taux/);
  });

  it('intérêts d’un compte qui n’en attend pas : dits, pas reportés', () => {
    const { steps, note } = statementFill(model, line, { interest: 10 });
    expect(steps).toEqual(['statements']);
    expect(note.filled).toEqual({});
    expect(note.summary).toContain('non reportés');
  });

  it('intérêts attendus : reportés, et l’étape des intérêts s’ouvre', () => {
    const { steps, note } = statementFill(model, { ...line, accountId: 'la' }, { interest: 150 });
    expect(steps).toContain('interest');
    expect(note.filled).toEqual({ credited: '150' });
  });

  it('rien de lu : pas de résumé, un avertissement', () => {
    const { note } = statementFill(model, line, {});
    expect(note.summary).toBe('');
    expect(note.warnings).toHaveLength(1);
  });
});
