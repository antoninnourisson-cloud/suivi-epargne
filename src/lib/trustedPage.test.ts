import { describe, expect, it } from 'vitest';
import { AccountType, type SavingsAccount, type Subscription } from '../types';
import { setDiscreetAmounts } from './format';
import { looksSecret, trustedPageHtml, type TrustedPageOptions } from './trustedPage';

const acc = (name: string, institution: string, over: Partial<SavingsAccount> = {}) =>
  ({
    id: name,
    name,
    institution,
    type: AccountType.LIVRET_A,
    totalAmount: 12345.67,
    ownedAmount: 10000,
    parentalCapital: 0,
    interestRate: 1,
    movements: [],
    ...over,
  }) as unknown as SavingsAccount;
const sub = (name: string, active = true) =>
  ({
    id: name,
    name,
    amount: 12.99,
    debitAccount: 'Carte',
    frequency: 'monthly',
    anchorDate: '2026-01-01',
    active,
  }) as Subscription;
const NOW = new Date(2026, 11, 24);
const page = (
  o: Partial<TrustedPageOptions> = {},
  accounts = [acc('Livret A', 'Banque B'), acc('Mon PEA', 'Banque A', { type: AccountType.PEA, parentalCapital: 500 })],
  subs = [sub('Musique'), sub('Ancien', false)],
) => trustedPageHtml(accounts, subs, { amounts: false, subscriptions: true, note: '', ...o }, NOW).replace(/\s/g, ' ');

describe('une page pour un proche', () => {
  it('banques, comptes et date ; aucun montant si on ne le demande pas', () => {
    const html = page();
    expect(html.indexOf('<h2>Banque A</h2>')).toBeLessThan(html.indexOf('<h2>Banque B</h2>'));
    expect(html).toContain('<b>Mon PEA</b> (PEA)');
    expect(html).toContain('<li><b>Livret A</b></li>');
    expect(html).toContain('24 décembre 2026');
    expect(html).not.toMatch(/\d €/);
  });

  it('montants demandés : arrondis, avec la part des parents', () => {
    expect(page({ amounts: true })).toContain('<b>Mon PEA</b> (PEA) : 12 346 €, dont 500 € à mes parents');
  });

  it('montants masqués dans l’app : la page demandée avec les montants les écrit quand même', () => {
    setDiscreetAmounts(true);
    try {
      expect(page({ amounts: true })).toContain('12 346 €');
    } finally {
      setDiscreetAmounts(false);
    }
  });

  it('abonnements actifs seulement, et seulement si on les veut', () => {
    expect(page()).toContain('<b>Musique</b>, prélevé sur Carte');
    expect(page()).not.toContain('Ancien');
    expect(page({ subscriptions: false })).not.toContain('Abonnements en cours');
  });

  it('paiement en plusieurs fois terminé : plus rien à résilier (AUDIT-BUG-27)', () => {
    const inst = (payments: number): Subscription => ({ ...sub('Canapé'), anchorDate: '2026-09-15', payments });
    expect(page({}, undefined, [inst(3)])).not.toContain('Canapé');
    expect(page({}, undefined, [inst(5)])).toContain('<b>Canapé</b>');
  });

  it('un nom ou une note ne peuvent pas injecter de code dans la page', () => {
    const html = page({ note: '<img src=x onerror=alert(1)>' }, [acc('<script>x</script>', 'A & "B"')]);
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain('A &amp; &quot;B&quot;');
  });

  it('numéros de compte, de carte et codes repérés ; téléphone et phrase normale acceptés', () => {
    for (const s of [
      'FR76 3000 4000 0312 3456 7890 143',
      '4970 1012 3456 7890',
      'Mot de passe : soleil',
      'code de secours = ABCD-1234',
      'mon mot de passe est soleil',
      '1 90 05 75 123 456 78',
    ])
      expect(looksSecret(s), s).toBe(true);
    for (const s of [
      '',
      'Appeler Léa au 06 12 34 56 78',
      'Le code de secours est chez le notaire',
      'Mon mot de passe est dans le classeur bleu',
      'Classeur bleu, 2e étagère',
    ])
      expect(looksSecret(s), s).toBe(false);
  });
});
