// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { grossAnnualForNet } from './income';

describe("salaire brut annuel d'après le net", () => {
  it('retire les compléments, remonte les cotisations, compte douze mois', () => {
    expect(grossAnnualForNet(1560, 0, 0.22)).toBe(24000);
    expect(grossAnnualForNet(1760, 200, 0.22)).toBe(24000);
  });
  it('jamais négatif, et sans réponse quand les cotisations mangeraient tout', () => {
    expect(grossAnnualForNet(100, 200, 0.22)).toBe(0);
    expect(grossAnnualForNet(1560, 0, 1)).toBeUndefined();
  });
});
