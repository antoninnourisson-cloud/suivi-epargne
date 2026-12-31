// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../../constants';
import { JobOffersCard } from './JobOffersCard';

afterEach(cleanup);
const show = () =>
  render(
    <JobOffersCard grossAnnual={32000} workBenefits={DEFAULT_WORK_BENEFITS} fiscalConfig={DEFAULT_FISCAL_CONFIG} />,
  );
const type = (label: string, value: string) => {
  const f = screen.getByLabelText(label);
  fireEvent.focus(f);
  fireEvent.change(f, { target: { value } });
  fireEvent.blur(f);
};
const said = () => screen.getByRole('status').textContent!.replace(/\s/g, ' ');

describe('comparer deux emplois', () => {
  it('au départ, l’offre reprend l’emploi actuel : aucune différence annoncée', () => {
    show();
    expect(said()).toMatch(/^Changez un chiffre de l'offre/);
  });

  it('un meilleur salaire laisse plus ; l’emploi actuel ne bouge pas', () => {
    show();
    type('Salaire brut par an, primes comprises', '38000');
    expect(said()).toMatch(/^L'offre laisse \d[\d ]* € de plus par mois, soit \d[\d ]* € sur l'année\.$/);
    fireEvent.click(screen.getByRole('button', { name: 'Emploi actuel' }));
    expect(
      (screen.getByLabelText('Salaire brut par an, primes comprises') as HTMLInputElement).value.replace(/\s/g, ' '),
    ).toBe('32 000');
  });

  it('à salaire égal, un transport plus cher laisse moins', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Tickets, mutuelle, transport/ }));
    type('Abonnement de transport par mois', '400');
    expect(said()).toMatch(/de moins par mois/);
  });
});
