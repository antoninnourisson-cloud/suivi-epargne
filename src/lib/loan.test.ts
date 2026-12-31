// Prêt étudiant : l'échéancier avance avec le calendrier, vos parents paient d'abord, la réserve
// couvre vos mensualités. Montants inventés.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AccountType, type StudentLoan } from '../types';
import {
  loanAlreadyCounted,
  loanChargeOf,
  loanFromToday,
  loanHandover,
  loanMonthOf,
  loanPayments,
  loanReserveOf,
  loanStatus,
  MAX_PAYMENTS,
  payOrReserveText,
  loanMilestoneDates,
  loanOutflows,
  loanOutText,
  loanProgress,
  loanPaidByPay,
  loanReserveAhead,
  loanReserveOut,
  loanYearOutflows,
  relayText,
  reservableOf,
  reserveGapText,
  reserveText,
  sanitizeLoan,
  undoLoanChange,
  withLoanPayer,
} from './loan';
import { emptyData, migrate } from './schema';

const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-01-05', count: 10, parents: 4, reserve: 2000 };
/** Paie le 27, sans paie déclarée. */
const cal = { paydayDay: 27 };
const at = (today: string, l = loan) => loanStatus(l, today);

describe('échéancier', () => {
  it('au départ : totaux exacts, relais et réserve qui couvre tout', () => {
    const s = at('2026-12-30');
    expect(s).toMatchObject({
      monthly: 310.45,
      parentsLeft: 4,
      mineLeft: 6,
      toPay: 3104.5,
      minePay: 1862.7,
      reserved: 2000,
      spare: 137.3,
      endsOn: '2027-10-05',
    });
    expect(relayText(s)).toBe(
      "Vos parents paient les 4 prochaines, jusqu'en avril 2027. Vous prenez le relais en mai 2027.",
    );
    expect(reserveText(s)).toMatch(
      /^Vos 6 mensualités font 1\s862,70\s€ : la réserve couvre tout, et il restera 137,30\s€\.$/,
    );
    expect(payOrReserveText(s)).toMatch(/laissez-la le payer, et 310,45\s€ de la réserve rejoignent votre épargne/);
  });

  it('le jour du prélèvement compte encore ; le lendemain, il est passé', () => {
    expect(at('2027-01-05').ahead).toHaveLength(10);
    expect(at('2027-01-06').ahead).toHaveLength(9);
  });

  it("payé par vos parents : la réserve ne bouge pas ; payé par vous : elle baisse d'une mensualité", () => {
    expect(at('2027-04-30')).toMatchObject({ parentsLeft: 0, mineLeft: 6, reserved: 2000 });
    expect(relayText(at('2027-04-30'))).toBeUndefined();
    expect(at('2027-05-06')).toMatchObject({ mineLeft: 5, reserved: 1689.55, spare: 137.3 });
    const last = at('2027-10-05');
    expect(last).toMatchObject({ mineLeft: 1, toPay: 310.45, reserved: 447.75, spare: 137.3 });
    expect(reserveText(last)).toMatch(/^Votre dernière mensualité fait 310,45\s€/);
    expect(at('2027-10-06')).toMatchObject({ ahead: [], toPay: 0, reserved: 137.3, endsOn: '2027-10-05' });
  });

  it('réserve trop courte, exacte, absente ; vos parents paient tout', () => {
    expect(reserveText(at('2026-12-30', { ...loan, reserve: 1862.69 }))).toMatch(
      /il manquera 0,01\s€, à prendre sur vos paies\.$/,
    );
    expect(reserveText(at('2026-12-30', { ...loan, reserve: 1862.7 }))).toMatch(/couvre tout, au centime\.$/);
    const none = at('2026-12-30', { ...loan, reserve: undefined });
    expect([reserveText(none), payOrReserveText(none)]).toEqual([undefined, undefined]);
    const all = at('2026-12-30', { ...loan, parents: 10 });
    expect(relayText(all)).toBe('Vos parents paient les 10 qui restent.');
    expect(reserveText(all)).toMatch(/n'a plus besoin d'être réservée/);
    expect(payOrReserveText(all)).toBeUndefined();
    expect(relayText(at('2026-12-30', { ...loan, count: 2, parents: 1 }))).toBe(
      'Vos parents paient la prochaine. Vous prenez le relais en février 2027.',
    );
    // Il reste moins d'une mensualité en réserve : elle ne peut pas rendre plus que ce qu'elle a.
    expect(payOrReserveText(at('2026-12-30', { ...loan, reserve: 100 }))).toMatch(/et 100\s€ de la réserve/);
  });

  it('le 31, fins de mois et année bissextile : aucun mois sauté, le 31 revient', () => {
    const end = loanPayments({ monthly: 1, nextOn: '2027-12-31', count: 5 }).map(p => p.date);
    expect(end).toEqual(['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
    // Modifié en février : le jour voulu reste le 31.
    const edited = loanFromToday({ monthly: 1, nextOn: '2027-12-31', count: 5 }, '2028-02-10');
    expect(edited).toEqual({
      monthly: 1,
      nextOn: '2028-02-29',
      day: 31,
      count: 3,
      past: ['2027-12-31', '2028-01-31'].map(date => ({ date, amount: 1, by: 'pay' })),
    });
    expect(loanPayments(edited).map(p => p.date)).toEqual(['2028-02-29', '2028-03-31', '2028-04-30']);
  });

  it("propriété : redire le prêt à partir d'aujourd'hui ne change rien à la suite", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 300_000 }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 0, max: 1500 }),
        fc.integer({ min: 0, max: 700 }),
        (monthly, count, parents, reserve, day, later, more) => {
          const l: StudentLoan = {
            monthly: monthly / 100,
            nextOn: `2027-01-${String(day).padStart(2, '0')}`,
            count,
            parents: Math.min(parents, count),
            reserve: reserve / 100,
          };
          const iso = (n: number) => {
            const d = new Date(2027, 0, 1 + n);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          };
          const again = loanFromToday(l, iso(later));
          const [a, b] = [loanStatus(l, iso(later + more)), loanStatus(again, iso(later + more))];
          expect(b).toEqual(a);
          expect(Math.round(a.toPay * 100)).toBe(monthly * a.ahead.length);
          expect(a.reserved).toBeGreaterThanOrEqual(0);
          expect(Math.round((a.reserved - a.minePay) * 100)).toBe(Math.round(a.spare * 100));
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('avec la paie ou avec la réserve', () => {
  it("choisir, changer d'avis : seul le mois visé change, et la réserve baisse pareil", () => {
    const june = withLoanPayer(loan, '2027-06', 'reserve');
    expect(june.fromReserve).toEqual(['2027-06']);
    expect(
      loanPayments(june)
        .filter(p => p.by === 'reserve')
        .map(p => p.date),
    ).toEqual(['2027-06-05']);
    expect(withLoanPayer(withLoanPayer(june, '2027-05', 'reserve'), '2027-05', 'reserve').fromReserve).toEqual([
      '2027-05',
      '2027-06',
    ]);
    expect(withLoanPayer(june, '2027-06', 'pay')).toEqual(loan);
    expect(at('2027-07-01', june)).toMatchObject({ reserved: at('2027-07-01').reserved, spare: 137.3 });
    // Un mois de vos parents n'est jamais pris sur votre réserve.
    expect(loanPayments(withLoanPayer(loan, '2027-02', 'reserve'))[1].by).toBe('parents');
    // Redit à partir d'aujourd'hui, le choix reste.
    expect(loanFromToday(june, '2027-05-10').fromReserve).toEqual(['2027-06']);
  });

  it('ce que la paie laisse sur le compte courant, mois par mois', () => {
    expect(['2027-04', '2027-05', '2027-10', '2027-11'].map(m => loanChargeOf(loan, m, cal))).toEqual([
      0, 310.45, 310.45, 0,
    ]);
    expect(loanChargeOf(withLoanPayer(loan, '2027-05', 'reserve'), '2027-05', cal)).toBe(0);
    expect(loanChargeOf(undefined, '2027-05', cal)).toBe(0);
  });

  it('prélèvement après le jour de paie : la paie qui le précède le garde, la dernière comprise', () => {
    // Paie le 27, prélèvement le 31 (le 30 ou le 28 les mois plus courts) : la paie du 27 mai ouvre juin et garde le 31 mai.
    const late: StudentLoan = { ...loan, nextOn: '2027-01-31' };
    const months = ['2027-05', '2027-06', '2027-10', '2027-11', '2027-12'];
    expect(months.map(m => loanChargeOf(late, m, cal))).toEqual([0, 310.45, 310.45, 310.45, 0]);
    // Sans jour de paie : le mois civil.
    expect(['2027-05', '2027-10', '2027-11'].map(m => loanChargeOf(late, m, {}))).toEqual([310.45, 310.45, 0]);
  });

  it('paie avancée par un week-end : deux prélèvements avant la suivante, tous les deux gardés', () => {
    // Le dimanche 27 juin 2027, la paie arrive le vendredi 25, avant le prélèvement du 26.
    const june: StudentLoan = { ...loan, nextOn: '2027-01-26' };
    expect(['2027-05', '2027-06', '2027-07', '2027-08'].map(m => loanChargeOf(june, m, cal))).toEqual([
      310.45, 0, 620.9, 310.45,
    ]);
  });

  it('propriété : chaque mensualité à votre charge est gardée une fois, et une seule', () => {
    const day = fc.integer({ min: 1, max: 31 });
    fc.assert(
      fc.property(
        day,
        fc.option(day, { nil: undefined }),
        fc.integer({ min: 0, max: 14 }),
        fc.integer({ min: 1, max: 14 }),
        (debit, paydayDay, parents, count) => {
          const l: StudentLoan = {
            monthly: 310.45,
            nextOn: `2027-01-${String(debit).padStart(2, '0')}`,
            count,
            parents: Math.min(parents, count),
            reserve: 2000,
            fromReserve: ['2027-06', '2027-07'],
          };
          const own = loanPayments(l).filter(p => p.by !== 'parents');
          let total = 0;
          for (let k = -2; k < count + 3; k++) {
            const d = new Date(2027, k, 1);
            const m = loanMonthOf(l, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, { paydayDay });
            total += Math.round(m.pay * 100) + Math.round(m.reserve * 100);
          }
          expect(total).toBe(own.length * 31_045);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('modifier la fiche après un prélèvement : la paie du mois en cours le compte toujours', () => {
    const edited = loanFromToday(loan, '2027-05-10');
    expect(edited).toMatchObject({ nextOn: '2027-06-05', count: 5 });
    expect(loanChargeOf(edited, '2027-05', cal)).toBe(310.45);
    expect(loanStatus(edited, '2027-05-10')).toMatchObject({ mineLeft: 5, reserved: 1689.55 });
    // Deux modifications de suite : l'historique ne se répète pas.
    expect(loanFromToday(edited, '2027-05-10')).toEqual(edited);
    expect(migrate({ ...emptyData(), loan: edited }).loan).toEqual(edited);
    // Un prêt fini garde aussi les siennes.
    expect(loanFromToday(loan, '2027-10-06').past).toHaveLength(10);
  });

  it('relais avec vos parents : toujours annoncé si la fiche est modifiée entre-temps, plus rien une fois passé', () => {
    expect(loanHandover(loan, '2026-12-30')?.date).toBe('2027-05-05');
    expect(loanHandover(loanFromToday(loan, '2027-04-10'), '2027-04-28')?.date).toBe('2027-05-05');
    expect(loanHandover(loan, '2027-05-06')).toBeUndefined();
    expect(loanHandover({ ...loan, parents: undefined }, '2026-12-30')).toBeUndefined();
    expect(loanHandover({ ...loan, parents: 10 }, '2026-12-30')).toBeUndefined();
  });

  it("réserve vidée ou baissée : les mois choisis qu'elle ne couvre plus reviennent à la paie", () => {
    const chosen: StudentLoan = { ...loan, parents: undefined, fromReserve: ['2027-01', '2027-02', '2027-03'] };
    const by = (l: StudentLoan) =>
      loanPayments(l)
        .slice(0, 4)
        .map(p => p.by);
    expect(by(chosen)).toEqual(['reserve', 'reserve', 'reserve', 'pay']);
    expect(by({ ...chosen, reserve: 700 })).toEqual(['reserve', 'reserve', 'pay', 'pay']);
    expect(by({ ...chosen, reserve: 620.9 })).toEqual(['reserve', 'reserve', 'pay', 'pay']);
    expect(by({ ...chosen, reserve: undefined })).toEqual(['pay', 'pay', 'pay', 'pay']);
  });

  it("épargne passée sous la somme réservée : seul l'argent encore là compte, et c'est dit", () => {
    const s = loanStatus(loan, '2026-12-30', 200);
    expect(s).toMatchObject({ reserved: 200, noted: 2000, spare: -1662.7 });
    expect(reserveText(s)).toMatch(/il manquera 1\s662,70\s€/);
    expect(reserveGapText(s)).toMatch(/^Vous aviez réservé 2\s000\s€, mais votre épargne disponible est de 200\s€\./);
    expect(reserveGapText(at('2026-12-30'))).toBeUndefined();
    expect(loanReserveOf(loan, '2026-12-30', 200)).toBe(200);
    expect(loanReserveOf(loan, '2026-12-30', -50)).toBe(0);
    // La fiche à modifier garde la somme notée : c'est elle qu'il faut corriger.
    expect(loanFromToday(loan, '2026-12-30').reserve).toBe(2000);
  });

  it("argent qu'on peut réserver : votre part, sans l'immobilier, l'épargne bloquée ni un découvert", () => {
    const a = (type: AccountType, ownedAmount: number) => ({ type, ownedAmount });
    expect(
      reservableOf([
        a(AccountType.LIVRET_A, 100.1),
        a(AccountType.PEA, 200.2),
        a(AccountType.COMPTE_COURANT, -40),
        a(AccountType.PER, 900),
        a(AccountType.PEE, 900),
        a(AccountType.IMMOBILIER, 9000),
        a(AccountType.A_RECUPERER, 500),
      ]),
    ).toBe(300.3);
    expect(reservableOf([])).toBe(0);
  });

  it("annuler : la fiche d'avant, le choix paie ou réserve fait depuis gardé ; refus si autre chose a changé", () => {
    const after: StudentLoan = { ...loan, reserve: 1500 };
    expect(undoLoanChange(after, loan, after)).toEqual({ ok: true, loan });
    expect(undoLoanChange({ ...after, fromReserve: ['2027-05'] }, loan, after)).toEqual({
      ok: true,
      loan: { ...loan, fromReserve: ['2027-05'] },
    });
    const chosen = { ...loan, fromReserve: ['2027-06'] };
    expect(undoLoanChange(after, chosen, { ...after, fromReserve: ['2027-06'] })).toEqual({ ok: true, loan });
    expect(undoLoanChange({ ...after, monthly: 300 }, loan, after).ok).toBe(false);
    // Ajout puis retrait : l'ajout s'annule même après un choix ; un prêt ressaisi depuis le retrait n'est pas écrasé.
    expect(undoLoanChange({ ...loan, fromReserve: ['2027-05'] }, undefined, loan)).toEqual({
      ok: true,
      loan: undefined,
    });
    expect(undoLoanChange(undefined, loan, undefined)).toEqual({ ok: true, loan });
    expect(undoLoanChange(after, loan, undefined).ok).toBe(false);
  });

  it('réserve protégée : jamais plus que vos mensualités ; nulle sans prêt ou quand vos parents paient tout', () => {
    expect(loanReserveOf(loan, '2026-12-30', 5000)).toBe(1862.7);
    expect(loanReserveOf({ ...loan, reserve: 500 }, '2026-12-30', 5000)).toBe(500);
    expect(loanReserveOf({ ...loan, parents: 10 }, '2026-12-30', 5000)).toBe(0);
    expect(loanReserveOf(loan, '2027-10-06', 5000)).toBe(0);
    expect(loanReserveOf(undefined, '2026-12-30', 5000)).toBe(0);
  });

  it('même montant dans une charge ou un abonnement : signalé, au centime', () => {
    expect(
      loanAlreadyCounted(loan, [
        { name: 'Loyer', amount: 700 },
        { name: 'Banque', amount: 310.45 },
      ]),
    ).toBe('Banque');
    expect(loanAlreadyCounted(loan, [{ name: 'Banque', amount: 310.44 }])).toBeUndefined();
  });
});

describe('lecture du fichier', () => {
  it('champs contrôlés un par un ; inconnus conservés ; facultatif abîmé écarté seul', () => {
    expect(sanitizeLoan({ ...loan, note: 'plus tard' })).toEqual({ ...loan, note: 'plus tard' });
    expect(sanitizeLoan({ ...loan, fromReserve: ['2027-06', '2027-13', 3, '2027-05', '2027-06'] })).toEqual({
      ...loan,
      fromReserve: ['2027-05', '2027-06'],
    });
    expect(sanitizeLoan({ ...loan, fromReserve: 'juin' })).toEqual(loan);
    const paid = { date: '2026-12-05', amount: 310.45, by: 'parents' };
    expect(
      sanitizeLoan({
        ...loan,
        past: [
          paid,
          { ...paid, by: 'banque' },
          { ...paid, date: '2027-01-05' },
          { ...paid, date: '2026-11-05', amount: '310' },
          { ...paid, date: '2026-10-05' },
          null,
        ],
      }),
    ).toEqual({ ...loan, past: [{ ...paid, date: '2026-10-05' }, paid] });
    expect(sanitizeLoan({ ...loan, past: 'rien' })).toEqual(loan);
    expect(sanitizeLoan({ ...loan, parents: 11, reserve: -3, day: 40 })).toEqual({
      monthly: 310.45,
      nextOn: '2027-01-05',
      count: 10,
    });
    for (const bad of [
      undefined,
      null,
      [],
      { ...loan, monthly: 0 },
      { ...loan, monthly: '310' },
      { ...loan, monthly: Number.NaN },
      { ...loan, nextOn: '2027-02-30' },
      { ...loan, count: 1.5 },
      { ...loan, count: 0 },
      { ...loan, count: MAX_PAYMENTS + 1 },
    ]) {
      expect(sanitizeLoan(bad)).toBeUndefined();
    }
  });

  it("migrate : gardé, absent d'un fichier qui n'en a pas", () => {
    expect(migrate({ ...emptyData(), loan }).loan).toEqual(loan);
    expect('loan' in migrate(emptyData())).toBe(false);
  });
});

describe('projections, bons mois et jalons', () => {
  const mine: StudentLoan = {
    monthly: 310.45,
    nextOn: '2027-01-31',
    count: 4,
    parents: 1,
    reserve: 2000,
    fromReserve: ['2027-03'],
  };

  /** Les cases non vides, « case : montant » ; sans jour de paie, le mois d'épargne est le mois civil. */
  const outflows = (
    l: StudentLoan | undefined,
    today: string,
    opts: Partial<Parameters<typeof loanOutflows>[2]> = {},
  ) => {
    const out = loanOutflows(l, today, { fixedSavings: false, calendar: {}, ...opts });
    const filled = (xs: number[]) => xs.flatMap((amount, m) => (amount ? [`${m} : ${amount}`] : []));
    return out && { pay: filled(out.pay), reserve: filled(out.reserve), until: out.until };
  };

  it("ce que l'épargne ne recevra pas, mois par mois ; ni vos parents, ni ce qui est passé", () => {
    // Le 30 décembre. Vos parents paient janvier ; à vous février et avril (paie), mars (réserve, case 4 : décembre est la case 1).
    expect(outflows(mine, '2026-12-30')).toEqual({
      pay: ['2 : 310.45', '4 : 310.45'],
      reserve: ['4 : 310.45'],
      until: '2027-04-30',
    });
    expect(outflows(mine, '2027-03-01')).toEqual({ pay: ['1 : 310.45'], reserve: ['1 : 310.45'], until: '2027-04-30' });
    expect(loanOutText(loanOutflows(mine, '2026-12-30', { fixedSavings: false, calendar: {} })!)).toBe(
      "vos mensualités de prêt étudiant sont déduites jusqu'en avril 2027",
    );
  });

  it('la paie déjà reçue a gardé sa mensualité : seules les paies suivantes comptent, avant comme après le prélèvement', () => {
    const five: StudentLoan = { monthly: 310, nextOn: '2027-01-05', count: 5 };
    const calendar = { paydayDay: 27 };
    const next = { pay: ['1 : 310', '2 : 310', '3 : 310', '4 : 310'], reserve: [], until: '2027-05-05' };
    // Paie du 27 décembre : elle garde le 5 janvier. Celle du 27 janvier gardera le 5 février.
    for (const today of ['2026-12-28', '2027-01-02', '2027-01-05', '2027-01-06', '2027-01-26'])
      expect(outflows(five, today, { calendar })).toEqual(next);
    expect(outflows(five, '2027-01-27', { calendar })?.pay).toHaveLength(3);
    // Prélèvement le 28, le lendemain de la paie : la paie du 27 janvier le garde.
    expect(outflows({ ...five, nextOn: '2027-01-28', count: 1 }, '2027-01-26', { calendar })?.pay).toEqual(['1 : 310']);
  });

  it("réserve : ce qui est déjà sorti de l'épargne avant le prélèvement n'est pas retiré deux fois", () => {
    const own: StudentLoan = {
      monthly: 310,
      nextOn: '2027-02-05',
      count: 2,
      reserve: 620,
      fromReserve: ['2027-02', '2027-03'],
    };
    const moves = [{ date: '2027-02-03', amount: 310, dueOn: '2027-02-05' }];
    expect(outflows(own, '2027-02-04')?.reserve).toEqual(['1 : 310', '2 : 310']);
    expect(outflows(own, '2027-02-04', { moves })?.reserve).toEqual(['2 : 310']);
    expect(outflows(own, '2027-02-04', { moves: [{ ...moves[0], amount: 100.01 }] })?.reserve).toEqual([
      '1 : 209.99',
      '2 : 310',
    ]);
  });

  it("réserve à venir : une part de moins après chaque mensualité, jamais plus qu'aujourd'hui", () => {
    const own: StudentLoan = { monthly: 310, nextOn: '2027-02-05', count: 3, reserve: 930 };
    const ahead = (reserved: number) => [1, 2, 3, 4, 5].map(loanReserveAhead(own, new Date(2027, 0, 10), reserved));
    expect(ahead(930)).toEqual([930, 620, 310, 0, 0]);
    expect(ahead(500)).toEqual([500, 500, 310, 0, 0]);
    expect(loanReserveAhead(undefined, new Date(2027, 0, 10), 0)(3)).toBe(0);
  });

  it("montant fixe d'épargne par paie : seule la réserve sort de l'épargne ; rien à retirer : rien", () => {
    const fixedSavings = true;
    expect(outflows(mine, '2026-12-30', { fixedSavings })).toEqual({
      pay: [],
      reserve: ['4 : 310.45'],
      until: '2027-03-31',
    });
    expect(outflows({ ...mine, fromReserve: undefined }, '2026-12-30', { fixedSavings })).toBeUndefined();
    expect(outflows({ ...mine, parents: 4 }, '2026-12-30')).toBeUndefined();
    expect(outflows(mine, '2027-05-01')).toBeUndefined();
    expect(outflows(undefined, '2026-12-30')).toBeUndefined();
  });

  it('année civile : vos mensualités, passées comprises', () => {
    const year = (l: StudentLoan | undefined, y: number, fixed = false) => {
      const out = loanYearOutflows(l, y, fixed);
      const cases = (list: number[]) => list.flatMap((n, m) => (n ? [`${m} : ${n}`] : []));
      return { pay: cases(out.pay), reserve: cases(out.reserve) };
    };
    expect(year(mine, 2027)).toEqual({ pay: ['2 : 310.45', '4 : 310.45'], reserve: ['3 : 310.45'] });
    expect(year(mine, 2027, true)).toEqual({ pay: [], reserve: ['3 : 310.45'] });
    expect([year(mine, 2026), year(undefined, 2027)]).toEqual([
      { pay: [], reserve: [] },
      { pay: [], reserve: [] },
    ]);
    // Deux prélèvements le même mois s'ajoutent ; celui de vos parents n'y est pas.
    expect(
      year(
        {
          ...mine,
          past: [
            { date: '2027-02-02', amount: 100, by: 'pay' },
            { date: '2027-01-03', amount: 50, by: 'parents' },
          ],
        },
        2027,
      ).pay,
    ).toEqual(['2 : 410.45', '4 : 310.45']);
  });

  it("réserve : elle compte dans le mois d'épargne où l'argent sort, sinon dans celui du prélèvement", () => {
    // Paie le 27 : le prélèvement du 29 janvier est dans l'épargne de février, un virement fait le 26 dans celle de janvier.
    const jan: StudentLoan = {
      monthly: 310.45,
      nextOn: '2027-01-29',
      count: 2,
      reserve: 1000,
      fromReserve: ['2027-01'],
    };
    const months = (moves: { date: string; amount: number; dueOn: string }[]) =>
      ['2026-12', '2027-01', '2027-02', '2027-03'].map(m => loanReserveOut(jan, m, cal, moves));
    expect(months([])).toEqual([0, 0, 310.45, 0]);
    expect(months([{ date: '2027-01-26', amount: 310.45, dueOn: '2027-01-29' }])).toEqual([0, 310.45, 0, 0]);
    expect(months([{ date: '2027-01-26', amount: 100, dueOn: '2027-01-29' }])).toEqual([0, 100, 210.45, 0]);
    expect(loanReserveOut(undefined, '2027-01', cal, [])).toBe(0);
  });

  it('payé avec la paie entre deux jours : début compris, fin exclue, jamais une date à venir, ni la réserve', () => {
    expect(loanPaidByPay(mine, '2027-02-28', '2027-04-30', '2027-12-31')).toBe(310.45);
    expect(loanPaidByPay(mine, '2027-01-01', '2027-05-01', '2027-12-31')).toBe(620.9);
    expect(loanPaidByPay(mine, '2027-01-01', '2027-05-01', '2027-02-27')).toBe(0);
  });

  it('avancement et mois des jalons : ils ne bougent pas quand la fiche est modifiée', () => {
    expect(loanProgress(mine, '2027-03-01')).toEqual({ paid: 2, total: 4 });
    expect(loanMilestoneDates(mine)).toEqual({ 'loan-half': '2027-02', 'loan-done': '2027-04' });
    const edited = loanFromToday(mine, '2027-03-01');
    expect(loanProgress(edited, '2027-03-01')).toEqual({ paid: 2, total: 4 });
    expect(loanMilestoneDates(edited)).toEqual({ 'loan-half': '2027-02', 'loan-done': '2027-04' });
  });
});
