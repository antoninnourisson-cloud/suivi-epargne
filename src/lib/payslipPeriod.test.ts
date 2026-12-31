import { describe, expect, it } from 'vitest';
import { isValidPayslipPeriod, normalizePayslipPeriod } from './payslipPeriod';

describe('mois d’une fiche de paie', () => {
  it('écritures reconnues, ramenées à AAAA-MM', () => {
    for (const s of [
      '2026-08',
      ' 2026-08 ',
      '2026-8',
      '2026/08',
      '2026-08-31',
      '08/2026',
      '8.2026',
      '31/08/2026',
      'août 2026',
      'AOUT 2026',
      'Paie d’août 2026',
    ]) {
      expect(normalizePayslipPeriod(s), s).toBe('2026-08');
    }
  });

  it('texte non reconnu : rendu tel quel, jamais transformé en un mois inventé', () => {
    for (const s of ['inconnu', '13/2026', '2026-13', '45/08/2026', '2026', 'août', 'constructor 2026'])
      expect(normalizePayslipPeriod(s), s).toBe(s);
    expect(normalizePayslipPeriod(undefined)).toBe('');
  });

  it('année plausible : de 2000 à l’an prochain (« 0026-08 » et « 2062-08 » refusés)', () => {
    const now = new Date(2026, 11, 30);
    for (const s of ['2000-01', '2026-12', '2027-01', '2027-12']) expect(isValidPayslipPeriod(s, now), s).toBe(true);
    for (const s of ['0026-08', '1999-12', '2028-01', '2062-08', '2026-13', '2026-8', '', undefined, 202608])
      expect(isValidPayslipPeriod(s, now), String(s)).toBe(false);
  });
});
