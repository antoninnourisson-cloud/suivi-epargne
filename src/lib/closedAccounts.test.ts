import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';
import { computeYearReview } from './agenda';
import { closedRecord, withClosedAccounts } from './closedAccounts';
import { deleteAccount, deleteMovement, linkedTransfer, type CommandState } from './commands';
import { applyPatch } from './commands/testHelpers';
import { curveMarks } from './curveStory';
import { balanceAt, ownedTotalAt } from './finance';
import { buildStackedSeries, payPeriodSavings, savingsProjection } from './home';
import { monthSummary } from './monthSummary';
import { computeGoodMonths } from './motivation';
import { migrate } from './schema';
import { pastMonthlySavings } from './simulator';
import { movementsCsvRows, yearArchiveCsv } from './yearClosing';
import { buildYearInReview, yearsWithData } from './yearReview';

const TODAY = '2026-12-30';
const NOW = new Date(2026, 11, 30, 12);
let seq = 0;
const mv = (date: string, amount: number, over: Partial<AccountMovement> = {}): AccountMovement => ({
  id: `m${++seq}`,
  date,
  amount: Math.abs(amount),
  label: 'Épargne',
  type: amount < 0 ? 'OUT' : 'IN',
  ...over,
});
const account = (
  id: string,
  type: AccountType,
  movements: AccountMovement[],
  over: Partial<SavingsAccount> = {},
): SavingsAccount => {
  const owned = movements.reduce((s, m) => s + (m.type === 'IN' ? m.amount : -m.amount), 0);
  return {
    id,
    name: id,
    institution: 'B',
    type,
    totalAmount: owned,
    ownedAmount: owned,
    parentalCapital: 0,
    interestRate: 2,
    movements,
    ...over,
  };
};
const initial = (date: string, amount: number) => mv(date, amount, { label: 'Solde initial', tag: 'initial' });
const doc = (s: CommandState): GlobalAppData => ({
  accounts: s.accounts,
  closedAccounts: s.closedAccounts,
  expenses: [],
  history: [],
  pays: s.pays,
  config: {
    grossAnnual: 32000,
    leisureBudget: 0,
    projectSavings: 0,
    taxRateManual: 0,
    extraMonthlyIncome: 0,
    paydayDay: 27,
  },
});
const remove = (s: CommandState, accountId: string) => {
  const r = deleteAccount(s, { accountId, today: TODAY });
  if (!r.ok) throw new Error(r.error);
  const after = applyPatch(s, r.next);
  return { after, undone: applyPatch(after, r.undo(after)) };
};
const transfer = (s: CommandState, sourceId: string, destId: string, amount: number, date: string) => {
  const r = linkedTransfer(s, {
    sourceId,
    destId,
    amount,
    date,
    ids: { linkId: `v${++seq}`, out: `o${seq}`, in: `i${seq}` },
  });
  if (!r.ok) throw new Error(r.error);
  return applyPatch(s, r.next);
};

/** Tout ce que les écrans disent du passé, à partir de la liste commune. */
const story = (s: CommandState) => {
  const data = doc(s);
  const accounts = withClosedAccounts(s);
  const pay = { today: TODAY, paydayDay: 27 };
  const goodMonths = computeGoodMonths({ accounts, ...pay });
  const review = computeYearReview(data, 2026, NOW);
  return {
    placed: payPeriodSavings({ accounts, ...pay, monthlyPay: 2000 }),
    months: goodMonths.months.map(m => [m.key, m.saved, m.good]),
    streak: goodMonths.streak,
    best: goodMonths.bestStreak,
    saved: review.saved,
    rate: review.savingsRate,
    netStart: review.netStart,
    netEnd: review.netEnd,
    added: review.addedInYear,
    gap: review.unexplainedGap,
    interest: review.interest,
    projection: savingsProjection(accounts, NOW),
    past: pastMonthlySavings({ pays: undefined, accounts, ...pay }).amounts,
    curve: buildStackedSeries(accounts, { start: '2026-05-01', end: TODAY }).map(p => p.total),
    withdrawal: monthSummary({
      review: { start: '2026-11-27', end: TODAY, saved: 0 },
      accounts,
      fiscal: DEFAULT_FISCAL_CONFIG,
    }).find(l => l.id === 'withdrawal')!.text,
    marks: curveMarks(
      ['2026-10', '2026-11', '2026-12'].map(m => ({ date: `${m}-28`, ownedAmount: 100, totalAmount: 100 })),
      data,
    ).map(m => m.texts),
  };
};

describe('compte supprimé : le passé ne change pas (AUDIT-FIN-16)', () => {
  // 600 € par mois sur le Livret A depuis juin ; tout part sur le LDDS le 10 décembre.
  const deposits = ['06', '07', '08', '09', '10', '11'].map(m => mv(`2026-${m}-10`, 600));
  const start = (): CommandState => ({
    accounts: [
      account('livret', AccountType.LIVRET_A, [initial('2026-02-01', 1000), ...deposits], {
        openingDate: '2020-01-01',
      }),
      account('ldds', AccountType.LDDS, [initial('2026-02-01', 200)]),
      account('courant', AccountType.COMPTE_COURANT, [initial('2026-02-01', 3000)]),
    ],
  });

  it('livret vidé par virement puis supprimé : ni épargne nouvelle, ni bon mois, ni taux, et tout s’annule', () => {
    const before = transfer(start(), 'livret', 'ldds', 4600, '2026-12-10');
    const told = story(before);
    expect(told).toMatchObject({ saved: 3600, netEnd: 7800, withdrawal: 'aucun.', marks: [] });
    const { after, undone } = remove(before, 'livret');
    expect(after.accounts.map(a => a.id)).toEqual(['ldds', 'courant']);
    expect(story(after)).toEqual(told);
    expect(undone).toEqual(before);
    expect(undone.closedAccounts).toBeUndefined();
  });

  it('livret vidé vers le compte courant : le retrait reste un retrait, le mois et l’année ne bougent pas', () => {
    const before = transfer(start(), 'livret', 'courant', 4600, '2026-12-10');
    const told = story(before);
    expect(told.saved).toBe(3600 - 4600);
    expect(told.withdrawal.replace(/\s/g, ' ')).toMatch(/^4 600 € le 10 décembre/);
    expect(story(remove(before, 'livret').after)).toEqual(told);
  });

  it('compte d’arrivée supprimé avec son argent : le virement ne devient pas un retrait', () => {
    const s0 = start();
    s0.accounts[1].movements.push(mv('2026-12-05', 300));
    s0.accounts[1] = { ...s0.accounts[1], ownedAmount: 500, totalAmount: 500 };
    const { after, undone } = remove(transfer(s0, 'livret', 'ldds', 1000, '2026-12-10'), 'ldds');
    // Ses versements (300 €) partent avec lui ; le virement, lui, ne compte pas : 3 600 € restent.
    expect(story(after)).toMatchObject({ saved: 3600, withdrawal: 'aucun.', marks: [] });
    expect(ownedTotalAt(withClosedAccounts(after), '2026-12-20')).toBe(3000 + 4600);
    expect(ownedTotalAt(withClosedAccounts(after), TODAY)).toBe(3000 + 3600);
    expect(undone.accounts.map(a => a.id)).toEqual(['livret', 'ldds', 'courant']);
  });

  it('compte de départ supprimé avec de l’argent dessus : le virement ne devient pas de l’épargne', () => {
    const { after } = remove(transfer(start(), 'livret', 'ldds', 1500, '2026-12-10'), 'livret');
    expect(story(after)).toMatchObject({ saved: 0, netEnd: 200 + 1500 + 3000, withdrawal: 'aucun.' });
    const [closed] = after.closedAccounts!;
    // L'argent viré était là avant : 1 500 €, depuis l'ouverture du compte et pas plus tôt.
    expect(['2019-12-31', '2020-01-01', '2026-12-09', '2026-12-10'].map(d => balanceAt(closed, d))).toEqual([
      0, 1500, 1500, 0,
    ]);
    expect(closed).toMatchObject({ ownedAmount: 0, totalAmount: 0 });
    expect(closed.interestRate).toBeUndefined();
  });

  it('compte courant supprimé, vide ou non : ce qui en venait reste de l’épargne', () => {
    const before = transfer(start(), 'courant', 'ldds', 700, '2026-12-10');
    expect(story(before).saved).toBe(4300);
    const { after } = remove(before, 'courant');
    expect(after.closedAccounts).toBeUndefined();
    expect(story(after).saved).toBe(4300);
    const emptied = remove(transfer(start(), 'courant', 'ldds', 3000, '2026-12-10'), 'courant').after;
    expect(emptied.closedAccounts).toHaveLength(1);
    expect(story(emptied).saved).toBe(6600);
  });

  it('les deux comptes du virement supprimés l’un après l’autre, puis annulés dans le désordre', () => {
    const before = transfer(start(), 'livret', 'ldds', 4600, '2026-12-10');
    const first = deleteAccount(before, { accountId: 'livret', today: TODAY });
    if (!first.ok) throw new Error(first.error);
    const s1 = applyPatch(before, first.next);
    const second = deleteAccount(s1, { accountId: 'ldds', today: TODAY });
    if (!second.ok) throw new Error(second.error);
    const s2 = applyPatch(s1, second.next);
    expect(s2.closedAccounts!.map(a => a.id)).toEqual(['livret', 'ldds']);
    expect(computeYearReview(doc(s2), 2026, NOW).saved).toBe(3600);
    const back = applyPatch(s2, first.undo(s2));
    expect(back.closedAccounts!.map(a => a.id)).toEqual(['ldds']);
    expect(computeYearReview(doc(back), 2026, NOW).saved).toBe(3600);
    expect(applyPatch(back, second.undo(back)).accounts).toEqual(expect.arrayContaining(before.accounts));
  });

  it('rien à garder : compte sans mouvement, ou plein et jamais relié à un autre', () => {
    expect(closedRecord(account('vide', AccountType.LDDS, []), [], TODAY)).toBeNull();
    expect(closedRecord(start().accounts[0], start().accounts.slice(1), TODAY)).toBeNull();
  });

  it('part des parents encore dessus : le compte n’est pas vide', () => {
    const s = transfer(start(), 'livret', 'ldds', 4600, '2026-12-10');
    const kept = { ...s.accounts[0], parentalCapital: 50, totalAmount: 50 };
    expect(closedRecord(kept, s.accounts.slice(1), TODAY)!.movements.every(m => m.kind !== 'parental')).toBe(true);
    expect(closedRecord(kept, s.accounts.slice(1), TODAY)).toMatchObject({ parentalCapital: 0, totalAmount: 0 });
  });

  const pair = (date: string, amount: number) =>
    transfer(
      {
        accounts: [
          account('a', AccountType.LIVRET_A, [initial('2026-02-01', 10)]),
          account('b', AccountType.LDDS, [initial('2026-02-01', 5)]),
        ],
      },
      'a',
      'b',
      amount,
      date,
    );

  it('virement au centime, le jour même de la suppression', () => {
    const closed = remove(pair(TODAY, 0.01), 'b').after.closedAccounts![0];
    expect(closed.movements.map(m => [m.date, m.amount, m.type, m.kind])).toEqual([
      [TODAY, 0.01, 'IN', undefined],
      [TODAY, 0.01, 'OUT', 'adjustment'],
    ]);
  });

  it('virement à venir : la suppression attend son jour, vidé ou non, et le dit', () => {
    for (const amount of [10, 4]) {
      const r = deleteAccount(pair('2027-01-15', amount), { accountId: 'a', today: TODAY });
      expect(r).toMatchObject({ ok: false, code: 'forbidden' });
      expect(!r.ok && r.error).toBe(
        '« a » a un mouvement daté du 15 janvier 2027 : attendez ce jour, ou supprimez ce mouvement, avant de supprimer le compte.',
      );
      expect(deleteAccount(pair('2027-01-15', amount), { accountId: 'a', today: '2027-01-15' }).ok).toBe(true);
    }
  });

  it('livret supprimé avec son argent : ses échanges avec le compte courant partent avec lui', () => {
    const s = transfer(
      transfer(start(), 'courant', 'livret', 500, '2026-11-02'),
      'livret',
      'courant',
      1000,
      '2026-12-02',
    );
    expect(story(s).saved).toBe(3600 + 500 - 1000);
    const { after, undone } = remove(s, 'livret');
    expect(after.closedAccounts).toBeUndefined();
    expect(story(after)).toMatchObject({ saved: 0, withdrawal: 'aucun.' });
    expect(undone).toEqual(s);
    // Relié aux deux : seul le virement vers l'autre livret laisse une trace.
    const both = remove(transfer(s, 'livret', 'ldds', 300, '2026-12-05'), 'livret').after;
    expect(both.closedAccounts![0].movements.filter(m => m.linkId)).toHaveLength(1);
    expect(story(both)).toMatchObject({ saved: 0, withdrawal: 'aucun.' });
  });

  it('moitié restante d’un virement : la supprimer est refusé, elle laisserait un faux retrait', () => {
    const { after } = remove(transfer(start(), 'livret', 'ldds', 4600, '2026-12-10'), 'livret');
    const leg = after.accounts.find(a => a.id === 'ldds')!.movements.find(m => m.linkId)!;
    const r = deleteMovement(after, { accountId: 'ldds', movementId: leg.id });
    expect(r).toMatchObject({ ok: false, code: 'forbidden' });
    expect(!r.ok && r.error).toMatch(/l'autre moitié de ce virement est sur « livret », supprimé de Pécule/);
    // Un virement entre deux comptes encore là se supprime toujours en entier.
    const other = transfer(after, 'ldds', 'courant', 50, '2026-12-11');
    const kept = other.accounts.find(a => a.id === 'courant')!.movements.find(m => m.linkId)!;
    expect(deleteMovement(other, { accountId: 'courant', movementId: kept.id })).toMatchObject({
      ok: true,
      removed: 2,
    });
  });
});

describe('comptes supprimés : fichier, archive et récit de l’année', () => {
  const emptied = (): CommandState => {
    const s = transfer(
      {
        accounts: [
          account('Ancien livret', AccountType.LIVRET_A, [mv('2025-06-10', 800), mv('2025-07-10', 700)]),
          account('ldds', AccountType.LDDS, [initial('2026-02-01', 200)]),
        ],
      },
      'Ancien livret',
      'ldds',
      1500,
      '2026-03-02',
    );
    return remove(s, 'Ancien livret').after;
  };

  it('relu par migrate() avec les mêmes contrôles qu’un compte ; absent s’il n’y en a pas', () => {
    const data = doc(emptied());
    const read = migrate(JSON.parse(JSON.stringify(data)));
    expect(read.closedAccounts).toEqual(data.closedAccounts);
    const broken = migrate({
      ...data,
      closedAccounts: [
        null,
        'x',
        {
          ...data.closedAccounts![0],
          name: 3,
          movements: [{ date: '2026-01-01', type: 'IN', amount: 'beaucoup' }, ...data.closedAccounts![0].movements],
        },
      ],
    });
    expect(broken.closedAccounts).toHaveLength(1);
    expect(broken.closedAccounts![0]).toMatchObject({ name: '3', movements: data.closedAccounts![0].movements });
    for (const none of [undefined, [], 'x', null])
      expect(migrate({ ...data, closedAccounts: none })).not.toHaveProperty('closedAccounts');
  });

  it('archive d’une année passée : ses mouvements et son solde d’alors, avec la remarque', () => {
    const rows = yearArchiveCsv(doc(emptied()), 2025).rows;
    expect(rows.filter(r => r[1] === 'Ancien livret (supprimé)')).toHaveLength(2);
    expect(rows.find(r => r[0] === 'Ancien livret')).toEqual([
      'Ancien livret',
      AccountType.LIVRET_A,
      'B',
      '1500,00',
      'supprimé de Pécule depuis',
    ]);
    // Vidé avant la fin de l'année : pas de ligne de solde.
    expect(yearArchiveCsv(doc(emptied()), 2026).rows.some(r => r[0] === 'Ancien livret')).toBe(false);
  });

  it('export du Journal : les mêmes mouvements que les archives, comptes supprimés compris', () => {
    const rows = movementsCsvRows(doc(emptied()));
    expect(rows.slice(1).map(r => [r[0], r[1], r[5]])).toEqual([
      ['2025-06-10', 'Ancien livret (supprimé)', '800,00'],
      ['2025-07-10', 'Ancien livret (supprimé)', '700,00'],
      ['2026-02-01', 'ldds', '200,00'],
      ['2026-03-02', 'Ancien livret (supprimé)', '-1500,00'],
      ['2026-03-02', 'ldds', '1500,00'],
    ]);
    expect(movementsCsvRows({ accounts: emptied().accounts })).toHaveLength(3);
  });

  it('l’année reste racontable, même si tous ses mouvements viennent d’un compte supprimé', () => {
    const data = doc(emptied());
    expect(yearsWithData(data, NOW)).toEqual([2026, 2025]);
    expect(buildYearInReview(data, 2025, NOW).review.saved).toBe(1500);
  });
});
