// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../../constants';
import type { PayslipRecord } from '../../types';
import { SalaryPowerCard } from './SalaryPowerCard';

afterEach(cleanup);
const of = (year: number, grossAmount: number): PayslipRecord[] =>
  [1, 2, 3].map(m => {
    const period = `${year}-0${m}`;
    return {
      id: period,
      fileId: '',
      fileName: '',
      addedAt: `${period}-28`,
      reviewed: true,
      extracted: { period, grossAmount },
    };
  });
const show = (payslips: PayslipRecord[], grossAnnual = 32000) => {
  const { container } = render(
    <SalaryPowerCard
      payslips={payslips}
      income={{ grossAnnual, extraMonthlyIncome: 0, taxRateManual: 0 }}
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      workBenefits={DEFAULT_WORK_BENEFITS}
    />,
  );
  return () => container.textContent!.replace(/\s/g, ' ');
};

describe('carte « Préparer une augmentation »', () => {
  it('salaire en retard sur les prix : combien il manque, brut par mois', () => {
    const text = show([...of(2023, 2500), ...of(2025, 2500)]);
    // 2 500 € × 1,02 × 1,009 = 2 572,95 €.
    expect(text()).toContain(
      'De 2023 à 2025, votre salaire brut : +0 %. Les prix : +2,9 %. Pour suivre les prix, il manque 73 € brut par mois.',
    );
  });

  it('salaire devant les prix, et année en cours en attente de l’INSEE', () => {
    const text = show([...of(2024, 2500), ...of(2025, 2700), ...of(2026, 2800)]);
    expect(text()).toMatch(/Vous avez gagné 178 € brut par mois/);
    expect(text()).toContain("attend l'inflation de l'année, que l'INSEE publie en janvier 2027");
  });

  it('le net d’une augmentation suit la saisie', () => {
    const text = show(of(2026, 2700));
    const net = () => Number(/environ ([\d ]+) €/.exec(text())![1].replace(/ /g, ''));
    const first = net();
    expect(first).toBeGreaterThan(40);
    expect(first).toBeLessThan(100);
    fireEvent.change(screen.getByLabelText('Augmentation brute par mois'), { target: { value: '200' } });
    expect(net()).toBeGreaterThan(first * 1.5);
  });

  it('rien à dire (ni salaire, ni deux années) : pas de carte', () => {
    expect(show(of(2026, 2700), 0)()).toBe('');
  });
});
