// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isInterestLabel, normalizeLabel } from './labels';

const YES = [
  'Intérêts',
  'intérêts 2026',
  'Intérêts 2026'.normalize('NFD'),
  'INTERETS CREDITEURS 2026',
  'Interets',
  'INTÉRÊT',
  'Intérêts2026',
  'Paiement des intérêts acquis',
];
const NO = ['Virement', 'Désintéressement', 'Intéressement 2026', '', undefined];

describe("libellé d'intérêts : une seule réponse", () => {
  it.each(YES)('%s', label => expect(isInterestLabel(label)).toBe(true));
  it.each(NO)('pas des intérêts : %s', label => expect(isInterestLabel(label)).toBe(false));
});

it('texte comparable : sans accent ni ponctuation, minuscules', () => {
  expect(normalizeLabel("  Livret d'Épargne  Populaire ")).toBe('livret d epargne populaire');
});
