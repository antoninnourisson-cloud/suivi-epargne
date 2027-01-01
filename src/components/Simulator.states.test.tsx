// @vitest-environment jsdom
// « Et si… », état par état : vide, attente de la fourchette, scénarios ajoutés et retirés, extrêmes.
import { type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Simulator } from './Simulator';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { formatEUR, formatSignedEUR } from '../lib/format';
import { makeAccount, makeMovement } from '../test/factories';
import { AccountType } from '../types';

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 10, 10) });
});
afterEach(() => {
  cleanup();
  // Les scénarios restent d'un écran à l'autre, pas d'un essai à l'autre.
  sessionStorage.clear();
  vi.useRealTimers();
});

const flat = (s: string | null) => (s ?? '').replace(/\s/g, ' ');
const page = () => flat(document.body.textContent);
const euros = (n: number) => flat(formatEUR(n, 0));

const la = makeAccount({ id: 'la', name: 'Livret A', ownedAmount: 5000 });
const past = makeAccount({
  id: 'la',
  name: 'Livret A',
  ownedAmount: 5000,
  movements: ['04', '05', '06', '07', '08', '09', '10', '11', '12'].map(m =>
    makeMovement({ id: m, date: `2026-${m}-05`, amount: 200 }),
  ),
});

const mount = (over: Partial<ComponentProps<typeof Simulator>> = {}) =>
  render(
    <Simulator
      onAddAccount={() => {}}
      pays={undefined}
      accounts={[la]}
      fiscalConfig={DEFAULT_FISCAL_CONFIG}
      monthPlan={500}
      {...over}
    />,
  );
const hero = (months: number) => flat(screen.getByText(`Dans ${months} mois`).parentElement?.textContent ?? '');
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('Et si : vide', () => {
  it('aucun compte : la phrase dit quoi faire, rien n’est simulé', () => {
    const onAddAccount = vi.fn();
    mount({ accounts: [], onAddAccount });
    expect(screen.getByText("Aucun compte pour l'instant")).toBeTruthy();
    expect(screen.getByText('Ajoutez vos comptes pour simuler votre épargne.')).toBeTruthy();
    press('Ajouter un compte');
    expect(onAddAccount).toHaveBeenCalledTimes(1);
  });
});

describe('Et si : fourchette', () => {
  it('sans mois passés : il est dit pourquoi il n’y en a pas', () => {
    mount();
    wait(1000);
    expect(page()).toContain('Pas de fourchette : ');
    expect(page()).not.toContain('Calcul de la fourchette…');
  });

  it('attente : « Calcul de la fourchette… » pendant la pause de saisie, puis le nombre de mois utilisés', () => {
    mount({ accounts: [past] });
    wait(1000);
    expect(page()).toContain('Fourchette (8 cas sur 10)');
    expect(page()).not.toContain('Calcul de la fourchette…');
    press(/^36\s*mois/);
    expect(page()).toContain('Calcul de la fourchette…');
    wait(400);
    expect(page()).not.toContain('Calcul de la fourchette…');
    expect(page()).toMatch(/\(\d+ mois, 1 000 essais\.\)/);
  });
});

describe('Et si : scénarios', () => {
  it('nominal : le plan actuel, puis l’horizon choisi', () => {
    mount();
    expect(hero(24)).toContain(euros(17000));
    expect(page()).toContain(`Aucun scénario : la courbe montre votre plan actuel, ${euros(500)}`);
    press(/^12\s*mois/);
    expect(hero(12)).toContain(euros(11000));
  });

  it('une pause enlève trois versements, l’écart est dit ; retirer le scénario revient au plan', () => {
    mount();
    press('Pause');
    expect(hero(24)).toContain(euros(15500));
    expect(flat(screen.getByText(/Écart avec votre plan actuel/).textContent)).toContain(
      flat(formatSignedEUR(-1500, 0)),
    );
    press('Retirer le scénario Pause');
    expect(hero(24)).toContain(euros(17000));
    expect(page()).not.toContain('Écart avec votre plan actuel');
  });

  it('« Épargne mensuelle » n’est possible qu’une fois : bouton inactif avec sa raison', () => {
    mount();
    const chip = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Épargne mensuelle' });
    press('Épargne mensuelle');
    expect(chip().disabled).toBe(true);
    expect(document.getElementById(chip().getAttribute('aria-describedby') ?? '')?.textContent).toMatch(
      /Épargne mensuelle : déjà dans vos scénarios/,
    );
    fireEvent.change(screen.getByLabelText('Mis de côté chaque mois'), { target: { value: '1000' } });
    expect(hero(24)).toContain(euros(29000));
  });

  it('deux achats se numérotent et se retirent séparément', () => {
    mount();
    press('Achat');
    press('Achat');
    const list = screen.getByRole('list', { name: 'Scénarios choisis' });
    expect(within(list).getByText('Achat 2')).toBeTruthy();
    press('Retirer le scénario Achat 2');
    expect(within(list).queryByText('Achat 2')).toBeNull();
    expect(within(list).getByText('Achat')).toBeTruthy();
  });

  it('restitution : proposée seulement tant que le capital des parents est là, et pas si elle est faite', () => {
    const shared = makeAccount({ id: 'la', ownedAmount: 5000, parentalCapital: 3000 });
    const first = mount();
    expect(screen.queryByRole('button', { name: 'Restitution' })).toBeNull();
    first.unmount();
    const second = mount({ accounts: [shared] });
    expect(screen.getByRole('button', { name: 'Restitution' })).toBeTruthy();
    expect(page()).toContain("Seule votre part compte : le capital de vos parents n'est jamais utilisé.");
    second.unmount();
    mount({
      accounts: [shared],
      parentalRestitution: { done: { date: '2027-01-02', accounts: [], interestsOffered: [] } },
    });
    expect(screen.queryByRole('button', { name: 'Restitution' })).toBeNull();
  });

  it('date de restitution vidée : message, la dernière date est gardée', () => {
    mount({ accounts: [makeAccount({ id: 'la', ownedAmount: 5000, parentalCapital: 3000 })] });
    press('Restitution');
    const date = screen.getByLabelText<HTMLInputElement>('Date de la restitution');
    const kept = date.value.split('-').reverse().join('/');
    fireEvent.change(date, { target: { value: '' } });
    expect(page()).toContain(`Saisissez une date. En attendant, la simulation garde le ${kept}.`);
  });

  it('achat plus grand que votre part : le manque est dit, sans toucher à celle des parents', () => {
    mount({ accounts: [makeAccount({ id: 'la', ownedAmount: 5000, parentalCapital: 3000 })], monthPlan: 0 });
    press('Achat');
    fireEvent.change(screen.getByLabelText("Montant de l'achat"), { target: { value: '7000' } });
    expect(page()).toContain(
      `Il manquerait ${euros(2000)} : votre part ne suffit pas (celle des parents n'est pas utilisable).`,
    );
  });

  it('objectif : le mois où il est atteint, ou « pas atteint »', () => {
    mount();
    fireEvent.change(screen.getByLabelText('Objectif (facultatif)'), { target: { value: '6000' } });
    expect(page()).toContain(`Objectif de ${euros(6000)} : atteint dans 2 mois.`);
    fireEvent.change(screen.getByLabelText('Objectif (facultatif)'), { target: { value: '9000000' } });
    expect(page()).toContain(`Objectif de ${euros(9_000_000)} : pas atteint en 24 mois.`);
  });

  it('tableau : un mois par ligne jusqu’à 24 mois, puis un trimestre ; colonnes du scénario en plus', () => {
    mount();
    press('Voir les données');
    const rows = () => within(screen.getByRole('table')).getAllByRole('row');
    expect(rows()).toHaveLength(26);
    press(/^60\s*mois/);
    expect(rows()).toHaveLength(22);
    press('Pause');
    expect(
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map(c => c.textContent),
    ).toEqual(['Mois', 'Plan actuel', 'Scénario', 'Écart']);
  });

  it('résumé annoncé aux lecteurs d’écran seulement après une pause de saisie', () => {
    mount();
    wait(1000);
    const live = () => flat(document.querySelector('[aria-live="polite"]')?.textContent ?? '');
    const before = live();
    expect(before).toContain(euros(17000));
    press('Pause');
    expect(live()).toBe(before);
    wait(900);
    expect(live()).toContain(euros(15500));
  });
});

describe('Et si : extrêmes', () => {
  it('nom de 150 caractères et montant à sept chiffres : écrits en entier', () => {
    const name = `Livret ${'très '.repeat(28)}long`;
    mount({ accounts: [makeAccount({ id: 'la', name, ownedAmount: 1_234_567 })], monthPlan: 0 });
    expect(hero(24)).toContain(euros(1_234_567));
    press('Achat');
    fireEvent.change(screen.getByLabelText("Montant de l'achat"), { target: { value: '1000' } });
    expect(page()).toContain(`pris sur ${name} (${euros(1000)})`);
  });

  it('épargne négative (découvert) : affichée avec son signe', () => {
    mount({
      accounts: [makeAccount({ id: 'cc', name: 'Courant', type: AccountType.COMPTE_COURANT, ownedAmount: -300 })],
      monthPlan: 0,
    });
    expect(hero(24)).toContain(euros(-300));
  });
});
