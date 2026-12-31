import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { afterEach, describe, expect, it } from 'vitest';
import { AccountType, type AccountMovement, type SavingsAccount } from '../types';
import type { AgendaEvent } from './agenda';
import { setDiscreetAmounts } from './format';
import { interestBetween, monthSummary } from './monthSummary';

const mv = (date: string, amount: number, over: Partial<AccountMovement> = {}): AccountMovement => ({
  id: `${date}-${amount}`,
  date,
  amount: Math.abs(amount),
  label: 'Épargne',
  type: amount < 0 ? 'OUT' : 'IN',
  ...over,
});
const account = (movements: AccountMovement[], over: Partial<SavingsAccount> = {}): SavingsAccount => {
  const total = movements.reduce((s, m) => s + (m.type === 'IN' ? m.amount : -m.amount), 0);
  return {
    id: 'a',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'Banque',
    totalAmount: total,
    ownedAmount: total,
    parentalCapital: 0,
    interestRate: 2.4,
    movements,
    ...over,
  } as SavingsAccount;
};
const text = (lines: ReturnType<typeof monthSummary>) =>
  lines.map(l => `${l.label} : ${l.text}`.replace(/[\u00a0\u202f]/g, ' '));
const review = { start: '2026-11-27', end: '2026-12-23', saved: 620 };
afterEach(() => setDiscreetAmounts(false));

describe('résumé du mois', () => {
  it('quatre lignes, dans l’ordre', () => {
    const a = account([
      mv('2026-01-01', 12_000, { tag: 'initial', label: 'Solde initial' }),
      mv('2026-12-02', -80),
      mv('2026-12-12', -450, { label: 'Dépense imprévue' }),
      mv('2026-12-14', -900, { linkId: 'virement' }),
    ]);
    const ldds = account([mv('2026-12-14', 900, { linkId: 'virement' })], {
      id: 'b',
      name: 'LDDS',
      type: AccountType.LDDS,
      interestRate: 0,
    });
    const events = [
      { date: '2026-12-27', kind: 'payday', title: 'Paie attendue' },
      { date: '2026-12-29', kind: 'subscription', title: 'Musique' },
      { date: '2027-01-01', kind: 'review', title: "Clôture de l'année 2026" },
      { date: '2027-02-01', kind: 'rates', title: 'Révision des taux réglementés' },
    ] as AgendaEvent[];
    const lines = text(
      monthSummary({
        fiscal: DEFAULT_FISCAL_CONFIG,
        review: { ...review, usual: { average: 500, months: 6 } },
        accounts: [a, ldds],
        events,
      }),
    );
    expect(lines[0]).toBe("D'habitude : 500 € par mois sur les 6 mois d'avant, soit 120 € de plus cette fois.");
    // Deux quinzaines finies : celle du 1er décembre sur 12 000 € (12 €), celle du 16 sur 10 570 €,
    // les retraits comptant dès le 1er (10,57 €).
    expect(lines[1]).toBe('Intérêts : environ 23 € gagnés par vos livrets, versés le 31 décembre.');
    expect(lines[2]).toBe('Plus gros retrait : 450 € le 12 décembre (Dépense imprévue, Livret A).');
    expect(lines[3]).toBe("À venir : Clôture de l'année 2026, le 1er janvier.");
  });
  it('rien à dire : pas de ligne inventée, et « aucun » retrait', () => {
    expect(
      text(
        monthSummary({
          fiscal: DEFAULT_FISCAL_CONFIG,
          review,
          accounts: [account([mv('2026-12-01', 620)], { interestRate: 0 })],
        }),
      ),
    ).toEqual(['Plus gros retrait : aucun.']);
    const less = monthSummary({
      fiscal: DEFAULT_FISCAL_CONFIG,
      review: { ...review, saved: 300, usual: { average: 500, months: 3 } },
      accounts: [],
    });
    expect(text(less)[0]).toMatch(/soit 200 € de moins cette fois\.$/);
    expect(
      text(
        monthSummary({
          fiscal: DEFAULT_FISCAL_CONFIG,
          review: { ...review, usual: { average: 620, months: 3 } },
          accounts: [],
        }),
      )[0],
    ).toMatch(/3 mois d'avant\.$/);
  });
  it('compte courant : sa baisse n’est pas un retrait d’épargne, un virement de l’épargne vers lui en est un (AUDIT-FIN-27)', () => {
    const of = (accounts: SavingsAccount[]) =>
      text(monthSummary({ fiscal: DEFAULT_FISCAL_CONFIG, review, accounts })).at(-1);
    const current = (movements: AccountMovement[]) =>
      account(movements, { id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, interestRate: 0 });
    const livret = (movements: AccountMovement[]) =>
      account([mv('2026-01-01', 5000, { tag: 'initial' }), ...movements], { interestRate: 0 });
    expect(of([livret([]), current([mv('2026-12-10', -1200, { label: 'Actualisation (-)' })])])).toBe(
      'Plus gros retrait : aucun.',
    );
    expect(
      of([
        livret([mv('2026-12-10', -800, { linkId: 'v', label: 'Vers le compte courant' })]),
        current([mv('2026-12-10', 800, { linkId: 'v' })]),
      ]),
    ).toBe('Plus gros retrait : 800 € le 10 décembre (Vers le compte courant, Livret A).');
  });
  it('part des parents, valorisation et corrections : jamais un retrait à vous', () => {
    const a = account(
      [
        mv('2026-11-01', 9000),
        mv('2026-12-05', -5000, { kind: 'parental' }),
        mv('2026-12-06', -700, { kind: 'valuation' }),
        mv('2026-12-07', -60, { kind: 'adjustment' }),
      ],
      { interestRate: 0 },
    );
    expect(text(monthSummary({ fiscal: DEFAULT_FISCAL_CONFIG, review, accounts: [a] }))).toEqual([
      'Plus gros retrait : aucun.',
    ]);
  });
  it('écritures de la clôture : la reprise d’un solde relu et un versement corrigé ne sont pas des retraits', () => {
    const inDecember = (day: string) => `2026-12-${day}`;
    // Solde relu à +300 €, dont 300 € d'intérêts notés ensuite à leur date : il ne s'est rien passé.
    const a = account(
      [
        mv('2026-11-01', 9000),
        mv(inDecember('05'), 300, { tag: 'reading', label: 'Actualisation (+)' }),
        mv(inDecember('05'), -300, { tag: 'reread', rereadOf: [`${inDecember('05')}-300`] }),
        mv(inDecember('10'), -200, { tag: 'deposit-correction' }),
      ],
      { interestRate: 0 },
    );
    expect(text(monthSummary({ fiscal: DEFAULT_FISCAL_CONFIG, review, accounts: [a] }))).toEqual([
      'Plus gros retrait : aucun.',
    ]);
    // Relu à −350 €, avec 150 € d'intérêts notés ensuite : le retrait était de 500 €.
    const b = account(
      [
        mv('2026-11-01', 9000),
        mv(inDecember('05'), -350, { tag: 'reading', label: 'Actualisation (-)' }),
        mv(inDecember('05'), -150, { tag: 'reread', rereadOf: [`${inDecember('05')}--350`] }),
      ],
      { interestRate: 0 },
    );
    expect(text(monthSummary({ fiscal: DEFAULT_FISCAL_CONFIG, review, accounts: [b] }))).toEqual([
      'Plus gros retrait : 500 € le 5 décembre (Actualisation (-), Livret A).',
    ]);
  });
  it('fenêtre à cheval sur le 1er janvier : les deux années comptent, sans trou ni doublon', () => {
    const a = account([mv('2026-01-01', 12_000, { tag: 'initial', label: 'Solde initial' })]);
    // 12 000 € à 2,4 % : 12 € par quinzaine. Finies le 1er et le 16 janvier.
    expect(interestBetween(a, '2026-12-23', '2027-01-27', DEFAULT_FISCAL_CONFIG)).toBeCloseTo(24, 6);
    expect(
      interestBetween(a, '2026-11-27', '2026-12-23', DEFAULT_FISCAL_CONFIG) +
        interestBetween(a, '2026-12-23', '2027-01-27', DEFAULT_FISCAL_CONFIG),
    ).toBeCloseTo(interestBetween(a, '2026-11-27', '2027-01-27', DEFAULT_FISCAL_CONFIG), 6);
  });
  it('mode discret : aucun chiffre en euros', () => {
    setDiscreetAmounts(true);
    const lines = monthSummary({
      fiscal: DEFAULT_FISCAL_CONFIG,
      review: { ...review, usual: { average: 500, months: 6 } },
      accounts: [account([mv('2026-01-01', 12_000), mv('2026-12-12', -450)])],
    });
    expect(lines.map(l => l.text).join(' ')).not.toMatch(/\d+\s?€/);
  });
});
