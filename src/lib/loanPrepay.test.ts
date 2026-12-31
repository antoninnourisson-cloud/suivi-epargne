import { describe, expect, it } from 'vitest';
import { loanFromToday, sanitizeLoan } from './loan';
import { prepayLoan, prepayTexts } from './loanPrepay';
import { type Cents, fromCents } from './cents';
import { amortize, hasLoanTerms, loanCapitalBefore, loanMonthlyCosts, type LoanWithTerms } from './loanTerms';

// 6 000 € à 1,2 % en 24 fois : 253,14 € par mois (253,1370 € calculés), et 3 € d'assurance.
const loan: LoanWithTerms = { monthly: 256.14, nextOn: '2027-01-05', count: 24, capital: 6000, rate: 1.2 };
const plain = (s: string) => s.replace(/\s/g, ' ');

describe("ce qu'une mensualité rembourse", () => {
  it('assurance et frais : ce qui dépasse la mensualité calculée ; taux nul compris', () => {
    expect(loanMonthlyCosts(loan)).toEqual({ ok: true, costs: 3 });
    expect(loanMonthlyCosts({ monthly: 250, count: 24, capital: 6000, rate: 0 })).toEqual({ ok: true, costs: 0 });
    // Arrondi de la banque, un centime sous le calcul.
    expect(loanMonthlyCosts({ ...loan, monthly: 253.13 })).toEqual({ ok: true, costs: 0 });
  });

  it('chiffres qui ne vont pas ensemble : refusés avec la mensualité attendue', () => {
    for (const wrong of [
      { ...loan, capital: 60000 },
      { ...loan, capital: 600 },
      { ...loan, count: 12 },
    ]) {
      const r = loanMonthlyCosts(wrong);
      expect(r.ok).toBe(false);
      expect(!r.ok && plain(r.error)).toMatch(
        /^Avec ce capital et ce taux, une mensualité ferait .* €, pas 256,14 €\. Vérifiez/,
      );
    }
  });

  it('au centime : le capital remboursé totalise le capital, et la dernière mensualité solde le prêt', () => {
    const inCents = (c: Cents) => Math.round(fromCents(c) * 100);
    const rows = amortize(loan).map(r => ({ amount: inCents(r.amount), before: inCents(r.before) }));
    expect(rows.slice(0, 2)).toEqual([
      { amount: 25614, before: 600000 },
      { amount: 25614, before: 575286 },
    ]);
    const interest = rows.reduce((s, r) => s + Math.round((r.before * 1.2) / 1200), 0);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(600000 + interest + 24 * 300);
    expect(Math.abs(rows[23].amount - 25614)).toBeLessThan(10);
  });

  it('la fiche modifiée plus tard : le capital a baissé avec les mensualités prélevées', () => {
    expect(loanCapitalBefore(loan, 0)).toBe(6000);
    const later = loanFromToday(loan, '2027-03-01');
    expect(later).toMatchObject({ nextOn: '2027-03-05', count: 22, capital: loanCapitalBefore(loan, 2), rate: 1.2 });
    // Même prêt, dit autrement : mêmes mensualités à venir.
    expect(hasLoanTerms(later) && amortize(later)).toEqual(amortize(loan).slice(2));
    expect(loanFromToday({ monthly: 100, nextOn: '2027-01-05', count: 4 }, '2027-03-01').capital).toBeUndefined();
  });

  it('fichier relu : capital et taux ensemble ou pas du tout, taux nul accepté', () => {
    expect(sanitizeLoan(loan)).toEqual(loan);
    expect(sanitizeLoan({ ...loan, rate: 0 })).toMatchObject({ capital: 6000, rate: 0 });
    for (const bad of [
      { rate: undefined },
      { rate: -1 },
      { rate: 31 },
      { rate: '1,2' },
      { capital: 0 },
      { capital: Number.NaN },
    ]) {
      const read = sanitizeLoan({ ...loan, ...bad });
      expect(read && ('capital' in read || 'rate' in read)).toBe(false);
      expect(read).toMatchObject({ monthly: 256.14, count: 24 });
    }
  });
});

describe("rembourser d'avance", () => {
  it('une partie : les dernières mensualités disparaissent, la nouvelle dernière est plus petite', () => {
    const p = prepayLoan(loan, '2027-03-01', 1000)!;
    expect(p).toMatchObject({
      repaid: 1000,
      previousEndsOn: '2028-12-05',
      endsOn: '2028-08-05',
      removed: 4,
      parentsRemoved: 0,
      costSaved: 32.68,
    });
    expect(p.relief.map(r => r.date)).toEqual(['2028-08-05', '2028-09-05', '2028-10-05', '2028-11-05', '2028-12-05']);
    // Ce que vous ne payez plus = ce que vous avez remboursé + les intérêts et l'assurance évités.
    const relieved = p.relief.reduce((s, r) => s + Math.round(r.amount * 100), 0);
    expect(relieved).toBe(100000 + Math.round(p.costSaved * 100));
  });

  it("tout, ou plus que le capital : le prêt est fini, jamais plus que le dû n'est remboursé", () => {
    const p = prepayLoan(loan, '2027-03-05', 99999)!;
    expect(p.repaid).toBe(loanCapitalBefore(loan, 2));
    expect(p.endsOn).toBeUndefined();
    expect(p.removed).toBe(22);
  });

  it('rien, ou un prêt déjà fini', () => {
    expect(prepayLoan(loan, '2027-03-01', 0)).toMatchObject({
      repaid: 0,
      relief: [],
      removed: 0,
      costSaved: 0,
      endsOn: '2028-12-05',
    });
    expect(prepayLoan(loan, '2028-12-06', 500)).toBeUndefined();
  });

  it('mensualités de vos parents évitées : dites, jamais comptées comme votre argent', () => {
    const p = prepayLoan({ ...loan, parents: 6 }, '2027-02-01', 99999)!;
    expect(p.parentsRemoved).toBe(5);
    expect(p.relief).toHaveLength(18);
    expect(p.relief[0].date).toBe('2027-07-05');
  });

  it('plus rien de disponible : dit, au lieu de « 0 € remboursés »', () => {
    const none = prepayLoan(loan, '2027-03-01', 0)!;
    expect(prepayTexts({ ...none, month: 2, endMonth: 24, gapAtEnd: 0 }, 24)).toEqual({
      effect: "Rien à rembourser dans 2 mois : il n'y aurait plus d'argent disponible.",
      gap: '',
      notes: [],
    });
  });

  it("phrases : ce qui change, l'écart, ce qui n'est pas compté ; aucun conseil", () => {
    const p = prepayLoan(loan, '2027-03-01', 1000)!;
    const base = { ...p, month: 2, endMonth: 24, costSaved: 22.4 };
    const less = prepayTexts({ ...base, gapAtEnd: -8.4 }, 24);
    expect(plain(less.effect)).toBe(
      '1 000 € remboursés dans 2 mois : dernière mensualité en août 2028 au lieu de décembre 2028.',
    );
    expect(plain(less.gap)).toBe(
      "Une fois le prêt fini, vous auriez 8 € de moins qu'en gardant cet argent placé : 22 € d'intérêts et d'assurance en moins sur le prêt, 31 € de moins gagnés sur votre épargne.",
    );
    expect(less.notes).toHaveLength(1);
    expect(plain(prepayTexts({ ...base, gapAtEnd: 22.4 }, 24).gap)).toBe(
      "Une fois le prêt fini, vous auriez 22 € de plus qu'en gardant cet argent placé : 22 € d'intérêts et d'assurance en moins sur le prêt.",
    );
    expect(plain(prepayTexts({ ...base, gapAtEnd: 0.3 }, 12).gap)).toMatch(
      /^Une fois le prêt fini, vous auriez autant qu'en gardant cet argent placé, à 1 € près/,
    );
    expect(prepayTexts({ ...base, gapAtEnd: 0 }, 12).notes[0]).toMatch(/La courbe s'arrête avant la fin du prêt/);
    const big = prepayTexts({ ...base, repaid: 10000.01, endsOn: undefined, parentsRemoved: 2, gapAtEnd: 5 }, 24);
    expect(plain(big.effect)).toContain('le prêt serait fini, au lieu de décembre 2028.');
    expect(big.gap).not.toContain('assurance');
    expect(big.notes.map(plain)).toEqual(
      expect.arrayContaining([
        'Vos parents paieraient aussi 2 mensualités de moins.',
        "Au-delà de 10 000 € remboursés en 12 mois, la banque peut demander une indemnité, 1 % au plus. Elle n'est pas comptée ici.",
      ]),
    );
    expect(plain(prepayTexts({ ...base, month: 1, endsOn: p.previousEndsOn, gapAtEnd: 5 }, 24).effect)).toBe(
      '1 000 € remboursés dans un mois : la dernière mensualité, en décembre 2028, serait plus petite.',
    );
  });
});
