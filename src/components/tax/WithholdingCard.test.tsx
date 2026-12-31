// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { PayslipRecord } from '../../types';
import { WithholdingCard } from './WithholdingCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const slips = (year: number, months: number, withheld: number): PayslipRecord[] =>
  Array.from({ length: months }, (_, k) => {
    const period = `${year}-${String(k + 1).padStart(2, '0')}`;
    return {
      id: period,
      fileId: '',
      fileName: '',
      addedAt: `${period}-28`,
      reviewed: true,
      extracted: { period, netTaxable: 2200, incomeTaxWithheld: withheld },
    };
  });
const show = (payslips: PayslipRecord[], now: string, onOpenPayslips = vi.fn()) => {
  vi.setSystemTime(new Date(now));
  render(
    <WithholdingCard
      payslips={payslips}
      donations={[]}
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      onOpenPayslips={onOpenPayslips}
    />,
  );
  return { card: document.getElementById('withholding')!, onOpenPayslips };
};
const text = (el: Element) => el.textContent!.replace(/\s/g, ' ');

describe('carte « Impôt à la source »', () => {
  it('il manquera de l’argent : combien, quand, et quoi faire', () => {
    const { card } = show(slips(2026, 6, 40), '2026-07-10T09:00:00');
    expect(text(card)).toMatch(
      /Il manquera environ \d[\d ]* €, à payer à partir de septembre 2027 \(en (une|quatre) fois\)/,
    );
    expect(text(card)).toMatch(/Déjà retenu240 €sur 6 fiches/);
    expect(text(card)).toMatch(/Retenu fin décembre480 €/);
    expect(text(card)).toContain('Mettez cette somme de côté');
    expect(screen.getByRole('link', { name: /La règle/ }).getAttribute('href')).toMatch(
      /^https:\/\/www\.impots\.gouv\.fr\//,
    );
  });

  it('trop retenu : remboursé, et le taux peut baisser', () => {
    const { card } = show(slips(2026, 6, 300), '2026-07-10T09:00:00');
    expect(text(card)).toMatch(/de trop retenus : ils vous sont rendus à l'été 2027/);
    expect(text(card)).toContain('demander un taux plus bas');
  });

  it('à partir d’octobre : l’année en cours n’est plus rattrapable, c’est le taux suivant qui s’ajuste', () => {
    const { card } = show(slips(2026, 6, 300), '2026-12-24T09:00:00');
    expect(text(card)).toContain(
      "Trop tard pour corriger 2026. Le taux de 2027 s'ajuste sur impots.gouv.fr à partir de fin novembre",
    );
    expect(text(card)).not.toContain('demander un taux plus bas');
    cleanup();
    expect(text(show(slips(2026, 6, 40), '2026-10-05T09:00:00').card)).toContain(
      'Mettez cette somme de côté. Le taux de 2027',
    );
  });

  it('en janvier : l’année qui vient de finir, sans conseil de changer un taux déjà passé', () => {
    const { card } = show(slips(2026, 12, 40), '2027-01-15T09:00:00');
    expect(text(card)).toContain('Impôt à la source 2026');
    expect(text(card)).toContain('Retenu en 2026480 €sur 12 fiches');
    expect(text(card)).not.toContain('Retenu fin décembre');
    expect(text(card)).not.toContain('Mettez cette somme de côté');
  });

  it('pas assez de fiches : ce qu’il manque, et le chemin', () => {
    const { card, onOpenPayslips } = show(slips(2026, 2, 40), '2026-07-10T09:00:00');
    expect(text(card)).toMatch(/Il lui faut 3 fiches de 2026.*vous en avez 2/);
    fireEvent.click(screen.getByRole('button', { name: 'Mes fiches de paie' }));
    expect(onOpenPayslips).toHaveBeenCalled();
  });
});
