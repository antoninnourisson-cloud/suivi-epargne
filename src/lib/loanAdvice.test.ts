// Prêt étudiant, chaque mois : la mensualité passe par la paie ou par la réserve, sans jamais être
// comptée deux fois ; la réserve n'est proposée pour rien d'autre. Montants inventés.
import { describe, expect, it } from 'vitest';
import { AccountType, type GlobalAppData, type SavingsAccount, type StudentLoan } from '../types';
import { buildAgenda } from './agenda';
import { buildAskSnapshot } from './askSnapshot';
import { loanAdvice, loanReminders, reserveTransferText } from './loanAdvice';
import { loanFromToday } from './loan';
import { computeLowPoint } from './lowPoint';
import { computeMonthTarget } from './payAdjustment';
import { allocationSentence, recommendPayDistribution, usualPayDistribution } from './payDistribution';
import { howItsComputed } from './pilotView';
import { isPayTodoLine } from './finance';
import { emptyData } from './schema';

const nb = (s: string | undefined) => (s ?? '').replace(/\s/g, ' ');
const acc = (id: string, type: AccountType, amount: number): SavingsAccount => ({
  id,
  name: id,
  type,
  institution: 'B',
  totalAmount: amount,
  ownedAmount: amount,
  parentalCapital: 0,
  movements: [],
  balanceCheckedAt: '2027-04-28',
});
const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-01-05', count: 10, parents: 4, reserve: 2000 };
/** Paie habituelle connue par une paie fixe : 2 000 € reçus, 1 000 € de charges, 400 € de plaisir. */
const doc = (over: Partial<GlobalAppData> = {}, leisure = 400): GlobalAppData => {
  const d = emptyData();
  return {
    ...d,
    accounts: [acc('Compte courant', AccountType.COMPTE_COURANT, 900), acc('Livret A', AccountType.LIVRET_A, 5000)],
    expenses: [{ id: 'e', name: 'Loyer', amount: 1000 }],
    loan,
    config: { ...d.config, paydayDay: 27, leisureBudget: leisure, projectSavings: 0 },
    pays: [{ id: 'p', receivedOn: '2027-04-27', savingsMonth: '2027-05', amount: 2000, lines: [], done: {} }],
    ...over,
  };
};
const planOf = (d: GlobalAppData, savingsMonth: string) =>
  recommendPayDistribution(d, { amount: 2000, receivedOn: '2027-04-27', savingsMonth });

describe('plan de paie', () => {
  it('mensualité à votre charge : un virement fixe de plus, au centime, rien à cocher', () => {
    const d = planOf(doc(), '2027-05');
    const line = d.lines.find(l => l.key === 't:loan');
    expect(line).toMatchObject({ amount: 310.45, kind: 'transfer' });
    expect(isPayTodoLine(line!)).toBe(false);
    const a = d.allocation;
    expect(a.fixed).toBe(1310.45);
    expect(Math.round((a.fixed + a.savings + a.projects + a.leisure) * 100)).toBe(200_000);
  });

  it('payée par vos parents, par la réserve, ou sans prélèvement ce mois-là : le plan ne change pas', () => {
    const without = planOf(doc({ loan: undefined }), '2027-05');
    expect(planOf(doc(), '2027-04')).toEqual(planOf(doc({ loan: undefined }), '2027-04'));
    expect(planOf(doc({ loan: { ...loan, fromReserve: ['2027-05'] } }), '2027-05')).toEqual(without);
    expect(planOf(doc(), '2027-11')).toEqual(planOf(doc({ loan: undefined }), '2027-11'));
  });

  it("le mois choisi à la main l'emporte sur la date de réception ; un versement en plus ne paie rien", () => {
    expect(planOf(doc(), '2027-05').allocation.fixed).toBe(1310.45);
    expect(recommendPayDistribution(doc(), { amount: 2000, receivedOn: '2027-04-02' }).allocation.fixed).toBe(1000);
    expect(
      recommendPayDistribution(doc(), { amount: 300, kind: 'extra', receivedOn: '2027-04-27', savingsMonth: '2027-05' })
        .allocation.fixed,
    ).toBe(0);
  });

  it("avant la paie du mois : le plan habituel suit le mois d'épargne en cours, pas la règle du 15", () => {
    // Le 20 mai, la paie du 27 avril finance encore mai ; le 27 octobre ouvre novembre, sans mensualité.
    expect(usualPayDistribution(doc({ pays: [] }), new Date(2027, 4, 20)).allocation.fixed).toBe(1310.45);
    expect(usualPayDistribution(doc({ pays: [] }), new Date(2027, 9, 28)).allocation.fixed).toBe(1000);
  });

  it("l'objectif du mois baisse d'autant, et remonte si la réserve paie", () => {
    const at = new Date(2027, 4, 2);
    const paid = computeMonthTarget(doc(), at).total;
    const reserve = computeMonthTarget(doc({ loan: { ...loan, fromReserve: ['2027-05'] } }), at).total;
    expect(Math.round((reserve - paid) * 100)).toBe(31_045);
    // La réserve paie : ce retrait sort de l'épargne. Ce qu'elle doit avoir gagné reste le même.
    expect(computeMonthTarget(doc(), at).goal).toBe(paid);
    expect(computeMonthTarget(doc({ loan: { ...loan, fromReserve: ['2027-05'] } }), at).goal).toBe(paid);
  });

  it("réserve virée avant la paie, prélèvement juste après : l'objectif baisse dans le mois du virement", () => {
    // Prélèvement le 29 avril ; la paie du 27 ouvre mai. Viré le 26, l'argent sort de l'épargne d'avril.
    const own: StudentLoan = { monthly: 310, nextOn: '2027-04-29', count: 1, reserve: 2000, fromReserve: ['2027-04'] };
    const livret = {
      ...acc('Livret A', AccountType.LIVRET_A, 5000),
      movements: [{ id: 'm', date: '2027-04-26', amount: 310, label: 'Prêt', type: 'OUT' as const }],
    };
    const goals = (accounts: SavingsAccount[]) =>
      [new Date(2027, 3, 26), new Date(2027, 4, 2)].map(at => {
        const { total, goal } = computeMonthTarget(doc({ loan: own, accounts, pays: [] }), at);
        return Math.round((total - goal) * 100) / 100;
      });
    expect(goals([livret])).toEqual([310, 0]);
    expect(goals([{ ...livret, movements: [] }])).toEqual([0, 310]);
  });

  it('prélèvement après la paie : « Ma paie » et le solde le plus bas comptent le même, une fois', () => {
    const d = doc({
      loan: { ...loan, nextOn: '2027-01-31' },
      pays: [{ id: 'p', receivedOn: '2027-10-27', savingsMonth: '2027-11', amount: 2000, lines: [], done: {} }],
    });
    // Le 31 octobre, dernière mensualité : gardée par la paie du 27 octobre, qui ouvre novembre.
    expect(usualPayDistribution(d, new Date(2027, 9, 28)).allocation.loan).toBe(310.45);
    expect(
      computeLowPoint(d, '2027-10-28')!
        .lines.filter(l => l.label === 'Prêt étudiant' && l.date >= '2027-10-27')
        .map(l => l.date),
    ).toEqual(['2027-10-31']);
    expect(planOf(d, '2027-12').allocation.loan).toBeUndefined();
  });

  it('phrases : le compte courant démarre avec la mensualité, qui attend son prélèvement', () => {
    const more = (l?: StudentLoan) =>
      nb(
        allocationSentence(
          recommendPayDistribution(doc({ loan: l }), {
            amount: 3000,
            before: 0,
            receivedOn: '2027-04-27',
            savingsMonth: '2027-05',
            toSave: 100,
          }).allocation,
        ),
      );
    expect(more(loan)).toMatch(/^Le compte courant démarre à [\d ,]+ € \(dont 310,45 € pour le prêt\) : /);
    expect(more(undefined)).not.toMatch(/prêt/);
    expect(howItsComputed(planOf(doc(), '2027-05').allocation)[1].note).toBe(
      'Charges, commun, abonnements et prêt étudiant.',
    );
    expect(howItsComputed(planOf(doc({ loan: undefined }), '2027-05').allocation)[1].note).toBe(
      'Charges, commun et abonnements.',
    );
  });

  it('point bas du compte courant : la mensualité à sa date, une seule fois', () => {
    const d = doc();
    const lines = planOf(d, '2027-05').lines;
    const withLines = { ...d, pays: d.pays!.map(p => ({ ...p, lines })) };
    const before = computeLowPoint(withLines, '2027-04-29')!;
    expect(before.lines.filter(l => l.label === 'Prêt étudiant')).toEqual([
      { date: '2027-05-05', label: 'Prêt étudiant', amount: -310.45 },
    ]);
    expect(before.lines.some(l => l.label.startsWith('Prêt étudiant ('))).toBe(false);
  });
});

describe('compte courant et agenda', () => {
  it('payée par vos parents : leur virement arrive sur le même compte, il ne bouge pas', () => {
    const april = doc({
      pays: [{ id: 'p', receivedOn: '2027-03-26', savingsMonth: '2027-04', amount: 2000, lines: [], done: {} }],
      accounts: [{ ...acc('Compte courant', AccountType.COMPTE_COURANT, 900), balanceCheckedAt: '2027-03-30' }],
    });
    expect(computeLowPoint(april, '2027-03-31')!.lines).toEqual([]);
  });

  it('avec la réserve : le compte est montré avant votre virement', () => {
    const p = computeLowPoint(doc({ loan: { ...loan, fromReserve: ['2027-05'] } }), '2027-04-29')!;
    expect(p.low).toBe(589.55);
  });

  it('agenda : deux mois, puis le relais et la dernière mensualité, avec qui paie', () => {
    const events = buildAgenda(
      doc({ loan: { ...loan, fromReserve: ['2027-05'] } }),
      new Date(2027, 0, 2),
    ).events.filter(e => e.kind === 'loan');
    expect(events.map(e => [e.date, e.title, e.detail])).toEqual([
      ['2027-01-05', 'Prêt étudiant', 'Payé par vos parents'],
      ['2027-02-05', 'Prêt étudiant', 'Payé par vos parents'],
      ['2027-05-05', 'Prêt étudiant : vous prenez le relais', 'Avec la réserve : à virer sur le compte courant avant'],
      ['2027-10-05', 'Prêt étudiant : dernière mensualité', 'Avec votre paie'],
    ]);
  });

  it('résumé pour « Demander à Pécule » : le prêt en chiffres, absent une fois fini', () => {
    const read = (today: Date) => JSON.parse(buildAskSnapshot(doc(), today).json) as { pretEtudiant?: unknown };
    expect(read(new Date(2026, 11, 30)).pretEtudiant).toEqual({
      resteAPrelever: 3104.5,
      mensualite: 310.45,
      mensualitesRestantes: 10,
      dontPayeesParLesParents: 4,
      prochainPrelevement: '2027-01-05',
      dernierPrelevement: '2027-10-05',
      reserveSurMonEpargne: 2000,
    });
    expect(read(new Date(2027, 10, 1)).pretEtudiant).toBeUndefined();
  });
});

describe('conseil du mois', () => {
  it('rien tant que vos parents paient, ni quand tout est payé', () => {
    expect(loanAdvice(doc(), '2027-01-02')).toBeNull();
    expect(loanAdvice(doc(), '2027-10-06')).toBeNull();
    expect(loanAdvice(doc({ loan: undefined }), '2027-05-01')).toBeNull();
  });

  it('la paie suffit : elle paie, et la réserve libère le même montant', () => {
    const a = loanAdvice(doc(), '2027-05-01')!;
    expect(a).toMatchObject({ month: '2027-05', canReserve: true, advised: 'pay' });
    expect(nb(a.text)).toMatch(
      /^Votre paie peut la payer : il reste [\d ]+(,\d\d)? € à épargner, et 310,45 € de la réserve deviennent votre épargne\.$/,
    );
  });

  it("mois serré : la réserve, avec ce qui manquerait ; trop courte, elle n'est pas proposée", () => {
    const tight = doc({}, 900);
    const a = loanAdvice(tight, '2027-05-01')!;
    expect(a).toMatchObject({ canReserve: true, advised: 'reserve' });
    expect(nb(a.text)).toMatch(
      /^Mois serré : prenez-la dans la réserve\. Avec la paie reçue, il manquerait 210,45 € à votre plan du mois\.$/,
    );
    const short = loanAdvice({ ...tight, loan: { ...loan, reserve: 100 } }, '2027-05-01')!;
    expect(short).toMatchObject({ canReserve: false, advised: 'pay' });
    expect(nb(short.text)).toMatch(/La réserve \(100 €\) ne couvre pas une mensualité entière\.$/);
  });

  it("paie un peu plus basse, plan tenu par l'épargne : la paie paie, sans toucher à la réserve", () => {
    const d = doc();
    expect(loanAdvice({ ...d, pays: d.pays!.map(p => ({ ...p, amount: 1995 })) }, '2027-05-01')).toMatchObject({
      advised: 'pay',
    });
  });

  it('épargne déjà placée sans compter la mensualité : la réserve ; déjà versement par versement, au plan : la paie', () => {
    const paid = (amount: number) => {
      const d = doc();
      return loanAdvice(
        {
          ...d,
          pays: d.pays!.map(p => ({
            ...p,
            lines: [{ key: 's:Livret A', label: 'Livret A', amount, kind: 'saving' as const, accountId: 'Livret A' }],
            done: { 's:Livret A': { amount, alreadyRecorded: true } },
          })),
        },
        '2027-05-01',
      )!;
    };
    const plan = planOf(doc(), '2027-05').toSave;
    expect(paid(plan)).toMatchObject({ advised: 'pay' });
    expect(paid(plan + 310.45)).toMatchObject({ advised: 'reserve' });
    expect(nb(paid(plan + 310.45).text)).toMatch(
      /^Vous avez déjà placé [\d ,]+ € avec cette paie : prenez la mensualité dans la réserve\.$/,
    );
  });

  it('épargne partie depuis : la réserve choisie ne tient plus, revenir à la paie', () => {
    const d = doc({
      loan: { ...loan, fromReserve: ['2027-05'] },
      accounts: [acc('Compte courant', AccountType.COMPTE_COURANT, 50), acc('Livret A', AccountType.LIVRET_A, 100)],
    });
    expect(loanAdvice(d, '2027-05-01')).toMatchObject({
      canReserve: false,
      advised: 'pay',
      text: 'Votre épargne ne couvre plus cette mensualité : choisissez « Avec ma paie ».',
    });
    expect(loanReminders(d, '2027-05-02').map(r => r.key)).toEqual([]);
  });

  it("montant fixe d'épargne : il doit tenir aussi ; au centime près, le mois n'est pas serré", () => {
    const d = doc();
    const fixed = (paydayAmount: number) =>
      loanAdvice({ ...d, config: { ...d.config, paydayAmount } }, '2027-05-01')!.advised;
    expect(fixed(289.55)).toBe('pay');
    expect(fixed(291)).toBe('reserve');
  });

  it('le conseil ne dépend pas du choix déjà fait', () => {
    const chosen = loanAdvice(doc({ loan: { ...loan, fromReserve: ['2027-05'] } }), '2027-05-01')!;
    expect(chosen.text).toBe(loanAdvice(doc(), '2027-05-01')!.text);
    expect(nb(reserveTransferText(chosen.payment))).toBe(
      'Avant le 5 mai, virez 310,45 € de votre réserve vers votre compte courant.',
    );
  });
});

describe('rappels', () => {
  const accounts = doc().accounts;
  const keys = (l: StudentLoan, today: string, late = 0) =>
    loanReminders({ loan: l, accounts }, today, late).map(r => r.key);
  it('relais une semaine avant, une seule fois, et rien pour les mois suivants', () => {
    expect(keys(loan, '2027-04-27')).toEqual([]);
    expect(keys(loan, '2027-04-28')).toEqual(['loan-relay:2027-05-05']);
    expect(keys(loan, '2027-04-29')).toEqual(['loan-relay:2027-05-05']);
    expect(keys(loan, '2027-04-30')).toEqual([]);
    expect(keys(loan, '2027-04-30', 1)).toEqual(['loan-relay:2027-05-05']);
    expect(keys(loan, '2027-05-29')).toEqual([]);
    expect(keys({ ...loan, parents: undefined }, '2026-12-29')).toEqual([]);
  });
  it('réserve : trois jours avant ; dernière mensualité : le jour même', () => {
    expect(keys({ ...loan, fromReserve: ['2027-06'] }, '2027-06-02')).toEqual(['loan-reserve:2027-06-05']);
    expect(keys(loan, '2027-06-02')).toEqual([]);
    expect(keys(loan, '2027-10-05')).toEqual(['loan-end:2027-10-05']);
    expect(loanReminders({ loan, accounts }, '2027-10-05')[0].body).not.toMatch(/aujourd/);
    expect(keys(loan, '2027-10-06')).toEqual([]);
    // Envoi manqué le jour même : rattrapé, avec la date.
    expect(keys(loan, '2027-10-06', 1)).toEqual(['loan-end:2027-10-05']);
    expect(nb(loanReminders({ loan, accounts }, '2027-10-06', 1)[0].body)).toBe(
      '310,45 € prélevés le 5 octobre, puis plus rien : votre prêt est remboursé.',
    );
  });
  it('relais : promet la réserve seulement si elle couvre une mensualité, et survit à une modification du prêt', () => {
    const body = (l: StudentLoan) => nb(loanReminders({ loan: l, accounts }, '2027-04-28')[0].body);
    expect(body(loan)).toMatch(/avec votre paie ou avec la réserve, l'app vous conseille\.$/);
    expect(body({ ...loan, reserve: undefined })).toMatch(/votre paie doit les couvrir\.$/);
    expect(keys(loanFromToday(loan, '2027-04-10'), '2027-04-28')).toEqual(['loan-relay:2027-05-05']);
    expect(loanReminders({ accounts }, '2027-01-01')).toEqual([]);
  });
});
