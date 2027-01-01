import { assert, describe, it, expect } from 'vitest';
import {
  computeGainsWithdrawal,
  computeWithdrawalTax,
  depositsAfterWithdrawal,
  computeMonthSavedAmount,
  nextSubscriptionDate,
  findDueSubscriptions,
  subscriptionMonthlyCost,
  subscriptionsAsExpenses,
  totalFixedCharges,
  computeDonationSummary,
  accountAgeYears,
  computeUnlockCost,
  findFiscalReview,
  applyTaxScale,
  normalizeAccounts,
  dedupeMonthlySnapshots,
  quinzaineWithdrawalTip,
  computeRestitutionPlan,
  suggestedRestitutionDate,
  accountsAfterRestitution,
  computeAccruedInterest,
  computeCreditedInterest,
  computeCreditedParentalInterest,
  isInitialBalance,
  isInterestEstimated,
  suggestCreditedInterest,
  payPeriodOf,
  computePlacementStrategy,
  findAvRateUpdatesDue,
  confirmRatesUnchanged,
  applyRateChange,
  activeSavingsSplit,
  missingSplitAccounts,
  cancelDeadline,
} from './finance';
import { DEFAULT_FISCAL_CONFIG as CFG, TAX_SCALES, LATEST_TAX_SCALE } from '../constants';
import { AccountType, SavingsAccount, Subscription } from '../types';
import { formatISODay, parseISODate } from './dates';
import { saveAccount } from './commands';

const dayOf = (d: Date | undefined) => d && formatISODay(d);

const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: over.name || 'x',
  name: 'x',
  type: AccountType.LIVRET_A,
  institution: 'B',
  totalAmount: 10000,
  ownedAmount: 10000,
  parentalCapital: 0,
  movements: [],
  ...over,
});
const NOW = new Date(2026, 8, 30, 9); // 30 septembre 2026

describe('computeWithdrawalTax', () => {
  it("n'impose que la part de gains contenue dans le retrait", () => {
    // PEA de 10 ans : 10 000 € dont 4 000 € de gains → 1 000 € retirés contiennent 400 € de gains.
    const t = computeWithdrawalTax(
      acc({ type: AccountType.PEA, openingDate: '2016-01-01', totalDeposits: 6000 }),
      1000,
      CFG,
      NOW,
    );
    expect(t.known).toBe(true);
    expect(t.gainPart).toBeCloseTo(400);
    expect(t.incomeTax).toBe(0);
    expect(t.socialCharges).toBeCloseTo(74.4); // 400 € × 18,6 % (F2329)
    expect(t.closesPea).toBe(false);
  });

  it('signale la clôture d’un PEA de moins de 5 ans et applique le PFU', () => {
    const t = computeWithdrawalTax(
      acc({ type: AccountType.PEA, openingDate: '2024-01-01', totalDeposits: 6000 }),
      1000,
      CFG,
      NOW,
    );
    expect(t.closesPea).toBe(true);
    expect(t.incomeTax).toBeCloseTo(4000 * 0.128); // tout le gain du plan, pas les 400 € contenus dans le retrait
  });

  // service-public F22449 (vérifié le 30 décembre 2026) : gain net = valeur du plan − versements depuis l'ouverture.
  it('PEA de moins de 5 ans : 1 €, 1 000 € ou tout, le même impôt de 942 € sur les 3 000 € de gains', () => {
    const young = acc({ type: AccountType.PEA, openingDate: '2024-11-01', totalDeposits: 7000 });
    for (const amount of [1, 1000, 10000]) {
      const t = computeWithdrawalTax(young, amount, CFG, NOW);
      expect(t.gainPart).toBeCloseTo(3000, 6);
      expect(t.taxableGain).toBeCloseTo(3000, 6);
      expect(t.socialCharges).toBeCloseTo(558, 6); // 3 000 × 18,6 %
      expect(t.incomeTax).toBeCloseTo(384, 6); // 3 000 × 12,8 %
      expect(t.net).toBeCloseTo(9058, 6); // tout le plan sort : 10 000 − 942
    }
    const matured = { ...young, openingDate: '2021-09-30' }; // cinq ans jour pour jour : au prorata, sans impôt
    expect(computeWithdrawalTax(matured, 1000, CFG, NOW)).toMatchObject({
      closesPea: false,
      incomeTax: 0,
      taxableGain: 0,
    });
    expect(computeWithdrawalTax(matured, 1000, CFG, NOW).socialCharges).toBeCloseTo(55.8, 6); // 300 × 18,6 %
    expect(computeWithdrawalTax({ ...young, openingDate: '2021-10-01' }, 1000, CFG, NOW).closesPea).toBe(true); // la veille
  });
  it('PEA de moins de 5 ans en perte : fermé, sans impôt', () => {
    const t = computeWithdrawalTax(
      acc({ type: AccountType.PEA, openingDate: '2024-11-01', totalDeposits: 12000 }),
      1000,
      CFG,
      NOW,
    );
    expect(t).toMatchObject({ closesPea: true, gainPart: 0, socialCharges: 0, incomeTax: 0, net: 10000 });
  });
  it('« retirer les gains de l’année » d’un PEA de moins de 5 ans : impôt de clôture, ou inconnu sans les versements', () => {
    const young = acc({ type: AccountType.PEA, openingDate: '2024-11-01', totalDeposits: 7000 });
    const w = computeGainsWithdrawal(young, 500, CFG, NOW);
    expect(w.proRata).toBe(false);
    expect(w.closesPea?.tax).toBeCloseTo(942, 6);
    expect(computeGainsWithdrawal({ ...young, totalDeposits: undefined }, 500, CFG, NOW).closesPea).toEqual({
      tax: null,
    });
    expect(computeGainsWithdrawal({ ...young, openingDate: '2016-01-01' }, 500, CFG, NOW).closesPea).toBeUndefined();
  });
  it('sans gain (1er janvier, taux à zéro) : le retrait fermerait quand même un PEA de moins de 5 ans', () => {
    const young = acc({ type: AccountType.PEA, openingDate: '2024-11-01', totalDeposits: 7000 });
    const newYear = new Date(2027, 0, 1);
    const w = computeGainsWithdrawal(young, 0, CFG, newYear);
    expect(w.closesPea?.tax).toBeCloseTo(942, 6);
    expect(computeGainsWithdrawal({ ...young, totalDeposits: undefined }, 0, CFG, newYear).closesPea).toEqual({
      tax: null,
    });
    // PEA mûr ou compte-titres : rien à payer, et les versements connus restent connus.
    for (const a of [
      { ...young, openingDate: '2016-01-01' },
      { ...young, type: AccountType.CTO },
    ])
      expect(computeGainsWithdrawal(a, 0, CFG, newYear)).toMatchObject({
        netInterest: 0,
        socialCharges: 0,
        incomeTax: 0,
        proRata: true,
      });
    // Compte vide : rien à retirer, donc rien à fermer.
    expect(computeGainsWithdrawal({ ...young, totalAmount: 0 }, 0, CFG, newYear).closesPea).toBeUndefined();
  });

  it('Assurance Vie de plus de 8 ans : abattement de 4 600 € avant le taux réduit', () => {
    const av = acc({
      type: AccountType.ASSURANCE_VIE,
      openingDate: '2010-01-01',
      totalAmount: 100000,
      ownedAmount: 100000,
      totalDeposits: 50000,
    });
    expect(computeWithdrawalTax(av, 5000, CFG, NOW).incomeTax).toBe(0); // 2 500 € de gains < abattement
    expect(computeWithdrawalTax(av, 20000, CFG, NOW).incomeTax).toBeCloseTo((10000 - 4600) * 0.075);
  });

  it('reste « inconnu » sans versements cumulés', () => {
    expect(computeWithdrawalTax(acc({ type: AccountType.PEA }), 1000, CFG, NOW).known).toBe(false);
  });

  it('un retrait emporte les versements au prorata', () => {
    expect(depositsAfterWithdrawal(6000, 10000, 1000)).toBeCloseTo(5400);
    expect(depositsAfterWithdrawal(6000, 10000, 20000)).toBe(0);
  });
});

describe('computeMonthSavedAmount', () => {
  it('compte versements − retraits du mois, hors valorisation et hors compte courant', () => {
    const accounts = [
      acc({
        movements: [
          { id: '1', date: '2026-09-05', amount: 300, label: 'x', type: 'IN' },
          { id: '2', date: '2026-09-20', amount: 50, label: 'x', type: 'OUT' },
          { id: '3', date: '2026-08-31', amount: 999, label: 'x', type: 'IN' },
        ],
      }),
      acc({
        type: AccountType.PEA,
        movements: [
          { id: '4', date: '2026-09-10', amount: 200, label: 'Versement', type: 'IN' },
          { id: '5', date: '2026-09-10', amount: 80, label: 'Valorisation', type: 'IN', kind: 'valuation' },
        ],
      }),
      acc({
        type: AccountType.COMPTE_COURANT,
        movements: [{ id: '6', date: '2026-09-02', amount: 2000, label: 'Salaire', type: 'IN' }],
      }),
    ];
    expect(computeMonthSavedAmount(accounts, NOW)).toBe(450);
  });
});

describe('abonnements', () => {
  const sub = (over: Partial<Subscription>): Subscription => ({
    id: 's',
    name: 'Netflix',
    amount: 13.49,
    debitAccount: 'BP',
    frequency: 'monthly',
    anchorDate: '2026-01-31',
    active: true,
    ...over,
  });

  it('ramène le 31 au dernier jour sans dériver', () => {
    expect(dayOf(nextSubscriptionDate(sub({}), new Date(2026, 1, 10)))).toBe('2026-02-28');
    expect(dayOf(nextSubscriptionDate(sub({}), new Date(2026, 2, 1)))).toBe('2026-03-31');
  });

  it('gère annuel, trimestriel et hebdomadaire', () => {
    expect(dayOf(nextSubscriptionDate(sub({ frequency: 'yearly', anchorDate: '2024-03-15' }), NOW))).toBe('2027-03-15');
    expect(dayOf(nextSubscriptionDate(sub({ frequency: 'quarterly', anchorDate: '2026-01-10' }), NOW))).toBe(
      '2026-10-10',
    );
    expect(dayOf(nextSubscriptionDate(sub({ frequency: 'weekly', anchorDate: '2026-09-01' }), NOW))).toBe('2026-10-06');
  });

  it('prévient la veille sous 100 €, une semaine avant au-delà', () => {
    const small = sub({ anchorDate: '2026-10-05' });
    const big = sub({ id: 'b', amount: 120, anchorDate: '2026-10-05' });
    const ids = (d: Date) => findDueSubscriptions([small, big], d).map(x => x.subscription.id);
    expect(ids(new Date(2026, 8, 27))).toEqual([]);
    expect(ids(new Date(2026, 8, 28))).toEqual(['b']);
    expect(ids(new Date(2026, 9, 4))).toEqual(['s', 'b']);
    expect(ids(new Date(2026, 9, 5))).toEqual([]); // le jour même : trop tard
  });

  it('ignore les abonnements désactivés et calcule le coût mensuel', () => {
    expect(findDueSubscriptions([sub({ active: false, anchorDate: '2026-10-01' })], NOW)).toEqual([]);
    expect(subscriptionMonthlyCost({ amount: 120, frequency: 'yearly' })).toBe(10);
  });

  it('ajoute les seuls abonnements mensuels actifs aux charges fixes', () => {
    const subs = [
      sub({ id: 'n', amount: 13.49 }),
      sub({ id: 'a', name: 'Assurance', amount: 120, frequency: 'yearly' }),
      sub({ id: 'p', name: 'En pause', amount: 50, active: false }),
    ];
    // L'annuel ne pèse pas sur les charges mensuelles : il ne fait que déclencher un rappel.
    expect(subscriptionsAsExpenses(subs).map(e => e.id)).toEqual(['sub:n']);
    expect(totalFixedCharges([{ id: 'loyer', name: 'Loyer', amount: 800 }], subs)).toBeCloseTo(800 + 13.49);
  });
});

describe('dons', () => {
  it('plafonne le taux de 75 % et bascule l’excédent à 66 %', () => {
    const s = computeDonationSummary(
      [
        { id: 'a', date: '2026-02-01', amount: 2200, organization: 'Restos', rate: 75, receiptReceived: true },
        { id: 'b', date: '2026-06-01', amount: 100, organization: 'MSF', rate: 66, receiptReceived: false },
        { id: 'c', date: '2025-06-01', amount: 500, organization: 'Autre année', rate: 66, receiptReceived: false },
      ],
      2026,
    );
    // Plafond à 75 % : 2 000 € depuis le 14 octobre 2025.
    expect(s.total).toBe(2300);
    expect(s.total75).toBe(2000);
    expect(s.total66).toBe(300);
    expect(s.reduction).toBeCloseTo(1500 + 198);
    expect(s.missingReceipts.map(d => d.id)).toEqual(['b']);
  });
});

describe('ancienneté et déblocage', () => {
  it('compte les années au jour anniversaire près', () => {
    expect(Math.floor(accountAgeYears('2021-03-12', new Date(2026, 2, 11)))).toBe(4);
    expect(accountAgeYears('2021-03-12', new Date(2026, 2, 12))).toBe(5);
  });

  it("chiffre l'impôt en plus d'un retrait avant maturité et la date de libération", () => {
    const av = acc({
      name: 'AV',
      type: AccountType.ASSURANCE_VIE,
      openingDate: '2022-06-01',
      totalAmount: 20000,
      ownedAmount: 20000,
      totalDeposits: 15000,
    });
    const pea = acc({ name: 'PEA', type: AccountType.PEA, openingDate: '2023-01-15', totalDeposits: 8000 });
    const u = computeUnlockCost(
      [av, pea, acc({ name: 'Inconnu', type: AccountType.PEA, openingDate: '2024-01-01' })],
      CFG,
      NOW,
    );
    // AV : 5 000 € de gains → 12,8 % maintenant, 7,5 % au-delà de l'abattement de 4 600 € après 8 ans.
    // PEA : 2 000 € de gains → 12,8 % maintenant, exonéré après 5 ans.
    expect(u.extraTax).toBeCloseTo(5000 * 0.128 - 400 * 0.075 + 2000 * 0.128);
    expect(u.closesPea).toBe(true);
    expect(u.unknown).toEqual(['Inconnu']);
    expect(u.nextFree).toEqual({ date: '2028-01-15', name: 'PEA' });
  });
});

describe('barème et vérification annuelle', () => {
  const old = { ...CFG, taxBrackets: TAX_SCALES[0].brackets, taxScaleYear: undefined };
  it('propose le nouveau barème et garde l’ancien en historique', () => {
    expect(findFiscalReview(old, NOW).newScale?.year).toBe(LATEST_TAX_SCALE.year);
    const next = applyTaxScale(old, LATEST_TAX_SCALE, NOW);
    expect(findFiscalReview(next, NOW).newScale).toBeUndefined();
    expect(next.taxBracketsHistory?.[0]).toMatchObject({ year: 2024, replacedOn: '2026-09-30' });
  });
  it('reconnaît un barème revenu du JSON (Infinity → null)', () => {
    const fromJson = JSON.parse(JSON.stringify({ ...CFG }));
    expect(findFiscalReview(fromJson, NOW).newScale).toBeUndefined();
  });
  it('ne propose rien pour un barème saisi à la main plus récent', () => {
    expect(
      findFiscalReview({ ...CFG, taxBrackets: [{ limit: Infinity, rate: 0.2 }], taxScaleYear: 2030 }, NOW).newScale,
    ).toBeUndefined();
  });
  it('demande la vérification de janvier à mars, une fois par an', () => {
    expect(findFiscalReview(CFG, new Date(2027, 1, 1)).annualCheckDue).toBe(true);
    expect(findFiscalReview({ ...CFG, paramsReviewedYear: 2027 }, new Date(2027, 1, 1)).annualCheckDue).toBe(false);
    expect(findFiscalReview(CFG, NOW).annualCheckDue).toBe(false);
  });
});

describe('nettoyage au chargement', () => {
  it('retire les espaces superflus des noms et établissements', () => {
    const [a] = normalizeAccounts([acc({ name: ' LEP  - BPVF ', institution: 'BPVF ' })]);
    expect(a.name).toBe('LEP - BPVF');
    expect(a.institution).toBe('BPVF');
  });
  it("garde un point d'historique par mois, le plus récent", () => {
    const h = dedupeMonthlySnapshots([
      { date: '2026-01-03', v: 1 },
      { date: '2026-01-28', v: 2 },
      { date: '2026-02-10', v: 3 },
      { date: '2026-01-15', v: 4 },
    ]);
    expect(h.map(x => x.v)).toEqual([2, 3]);
  });
});

describe('intérêts attendus et conseil de retrait', () => {
  it("compte l'année entière aux soldes actuels, part parentale à part", () => {
    // 10 000 € toute l'année à 3 %, dont 4 000 € aux parents.
    const a = acc({
      interestRate: 3,
      totalAmount: 10000,
      ownedAmount: 6000,
      parentalCapital: 4000,
      movements: [{ id: 'm', date: '2025-06-01', amount: 6000, label: 'x', type: 'IN' }],
    });
    const e = computeCreditedParentalInterest([a], 2026, CFG);
    expect(e.total).toBeCloseTo(300);
    expect(e.parental).toBeCloseTo(120);
  });
  it('conseille d’attendre la prochaine quinzaine pour un retrait de livret', () => {
    expect(
      quinzaineWithdrawalTip({ type: AccountType.LIVRET_A, interestRate: 2.4 }, 5000, new Date(2026, 8, 10)),
    ).toEqual({ waitUntil: '2026-09-16', gain: 5 });
    expect(
      quinzaineWithdrawalTip({ type: AccountType.LIVRET_A, interestRate: 2.4 }, 5000, new Date(2026, 8, 16)),
    ).toBeNull();
    expect(
      quinzaineWithdrawalTip({ type: AccountType.ASSURANCE_VIE, interestRate: 3 }, 5000, new Date(2026, 8, 10)),
    ).toBeNull();
  });
});

describe('restitution du capital parental', () => {
  const lep = acc({
    id: 'lep',
    name: 'LEP',
    type: AccountType.LEP,
    interestRate: 2.4,
    totalAmount: 10000,
    ownedAmount: 1754,
    parentalCapital: 8246,
  });
  const av = acc({
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    interestRate: 3,
    totalAmount: 400,
    ownedAmount: 400,
    parentalCapital: 0,
  });

  it('conseille le 1er janvier : toute l’année est acquise', () => {
    expect(suggestedRestitutionDate(NOW)).toBe('2027-01-01');
    const p = computeRestitutionPlan([lep, av], '2027-01-01', CFG);
    expect(p.interests).toEqual([{ year: 2026, amount: p.totalInterest }]);
    expect(p.rows.map(r => r.accountId)).toEqual(['lep']);
    expect(p.total).toBe(8246);
    expect(p.totalInterest).toBeCloseTo(8246 * 0.024);
    expect(p.totalLost).toBe(0);
  });

  it('chiffre la perte d’un retrait mi-décembre (dernière quinzaine)', () => {
    const p = computeRestitutionPlan([lep], '2026-12-20', CFG);
    expect(p.totalLost).toBeCloseTo((8246 * 0.024) / 24);
  });

  it('applique les taux datés de l’année, pas le seul taux du jour', () => {
    // 2,4 % jusqu'au 31 juillet, 1,7 % depuis le 1er août : 14 quinzaines puis 10.
    const la = acc({
      id: 'la',
      type: AccountType.LIVRET_A,
      interestRate: 1.7,
      rateHistory: [{ date: '2026-08-01', rate: 2.4 }],
      totalAmount: 15000,
      ownedAmount: 5000,
      parentalCapital: 10000,
    });
    const p = computeRestitutionPlan([la], '2027-01-01', CFG);
    expect(p.totalInterest).toBeCloseTo((10000 * (0.024 * 14 + 0.017 * 10)) / 24);
    expect(p.totalInterest).not.toBeCloseTo(10000 * 0.017);
  });

  it('ne fait rapporter un versement des parents qu’à partir de sa date', () => {
    // 5 000 € présents toute l'année, 5 000 € versés le 1er juillet : un dépôt rapporte à
    // partir de la quinzaine suivante (16 juillet), soit 11 quinzaines.
    const la = acc({
      id: 'la',
      type: AccountType.LIVRET_A,
      interestRate: 2.4,
      totalAmount: 10000,
      ownedAmount: 0,
      parentalCapital: 10000,
      movements: [
        { id: 'p', date: '2026-07-01', amount: 5000, label: 'Versement des parents', type: 'IN', kind: 'parental' },
      ],
    });
    const p = computeRestitutionPlan([la], '2027-01-01', CFG);
    expect(p.totalInterest).toBeCloseTo(5000 * 0.024 + (5000 * 0.024 * 11) / 24);
  });

  it('prorata journalier hors livrets, avec un taux daté', () => {
    // 3 % jusqu'au 1er juillet (181 jours), 2 % ensuite (184 jours).
    const cat = acc({
      id: 'cat',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 2,
      rateHistory: [{ date: '2026-07-01', rate: 3 }],
      totalAmount: 1000,
      ownedAmount: 0,
      parentalCapital: 1000,
    });
    const p = computeRestitutionPlan([cat], '2027-01-01', CFG);
    expect(p.totalInterest).toBeCloseTo((1000 * (0.03 * 181 + 0.02 * 184)) / 365);
  });

  it('retire la part parentale sans toucher à la part propre', () => {
    const [after] = accountsAfterRestitution([lep]);
    expect(after.parentalCapital).toBe(0);
    expect(after.ownedAmount).toBe(1754);
    expect(after.totalAmount).toBe(1754);
  });
});

describe('période de paie', () => {
  it('rattache le début du mois à la paie du mois précédent', () => {
    expect(payPeriodOf(27, new Date(2026, 9, 1)).key).toBe('2026-09');
    expect(payPeriodOf(27, new Date(2026, 9, 27)).key).toBe('2026-10');
    expect(payPeriodOf(27, new Date(2027, 0, 5)).key).toBe('2026-12');
    expect(payPeriodOf(undefined, new Date(2026, 9, 1)).key).toBe('2026-10');
  });
  it('ramène le 31 au dernier jour du mois', () => {
    const p = payPeriodOf(31, new Date(2026, 8, 30));
    expect(p.key).toBe('2026-09');
    expect(p.payDate.getDate()).toBe(30);
  });
});

describe('LDDS et taux servi', () => {
  const fullLep = acc({
    id: 'lep',
    name: 'LEP',
    type: AccountType.LEP,
    interestRate: 2.5,
    totalAmount: 10000,
    ownedAmount: 10000,
  });
  const fullLa = acc({
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    interestRate: 1.5,
    totalAmount: 22950,
    ownedAmount: 22950,
  });
  const av = acc({
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    interestRate: 3,
    totalAmount: 400,
    ownedAmount: 400,
  });

  it("suggère un LDDS sans retirer l'argent de l'Assurance Vie existante", () => {
    const steps = computePlacementStrategy(500, [fullLep, fullLa, av], CFG);
    expect(steps.map(s => s.accountName)).toEqual(['Ouvrir un LDDS', 'AV']);
    expect(steps[0].infoOnly).toBe(true);
    expect(steps[1].fillAmount).toBe(500);
  });
  it("place sur le LDDS à ouvrir quand il n'y a aucun autre placement", () => {
    const steps = computePlacementStrategy(500, [fullLep, fullLa], CFG);
    expect(steps.map(s => [s.accountName, s.fillAmount, !!s.infoOnly])).toEqual([['Ouvrir un LDDS', 500, false]]);
  });
  it('« Vos livrets sont pleins » seulement quand il y en a un', () => {
    const hint = (list: SavingsAccount[]) => computePlacementStrategy(500, list, CFG)[0]?.hint;
    expect(hint([fullLa])).toMatch(/^Vos livrets sont pleins : ouvrez un LDDS/);
    expect(hint([])).toMatch(/^Vous n'avez pas encore de livret : ouvrez un LDDS/);
  });
  it("demande le nouveau taux servi de l'AV après le 15 janvier", () => {
    expect(findAvRateUpdatesDue([av], new Date(2027, 0, 20)).map(a => a.id)).toEqual(['av']);
    expect(
      findAvRateUpdatesDue([{ ...av, rateHistory: [{ date: '2027-01-18', rate: 2.8 }] }], new Date(2027, 0, 20)),
    ).toEqual([]);
    expect(findAvRateUpdatesDue([av], new Date(2027, 5, 1))).toEqual([]);
  });
  it("« Taux inchangé » (Accueil ou clôture de l'année) éteint le rappel jusqu'au 31 mars, sur tous les appareils", () => {
    const march = new Date(2027, 2, 10);
    const confirmed = confirmRatesUnchanged([av], ['av'], '2027-01-12');
    expect(confirmed[0].rateReviewedAt).toBe('2027-01-12');
    expect(findAvRateUpdatesDue(confirmed, march)).toEqual([]);
    // Une confirmation de l'an dernier ne compte pas pour cette année.
    expect(findAvRateUpdatesDue([{ ...av, rateReviewedAt: '2026-02-01' }], march).map(a => a.id)).toEqual(['av']);
    // Déjà noté ce jour-là, ou autre compte : même liste.
    expect(confirmRatesUnchanged(confirmed, ['av'], '2027-01-12')).toBe(confirmed);
    expect(confirmRatesUnchanged([av], ['autre'], '2027-01-12')).toEqual([av]);
  });
});

describe('surplus une fois les livrets pleins', () => {
  const full = [
    acc({ id: 'lep', name: 'LEP', type: AccountType.LEP, interestRate: 2.5, totalAmount: 10000, ownedAmount: 10000 }),
    acc({
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      interestRate: 1.7,
      totalAmount: 22950,
      ownedAmount: 22950,
    }),
    acc({
      id: 'ldds',
      name: 'LDDS',
      type: AccountType.LDDS,
      interestRate: 1.7,
      totalAmount: 12000,
      ownedAmount: 12000,
    }),
  ];
  const crypto = acc({
    id: 'c',
    name: 'Crypto',
    type: AccountType.CRYPTO,
    interestRate: 8,
    totalAmount: 500,
    ownedAmount: 500,
  });
  const pee = acc({
    id: 'pee',
    name: 'PEE',
    type: AccountType.PEE,
    interestRate: 5,
    totalAmount: 1500,
    ownedAmount: 1500,
  });
  const per = acc({
    id: 'per',
    name: 'PER',
    type: AccountType.PER,
    interestRate: 5,
    totalAmount: 20000,
    ownedAmount: 20000,
  });
  const av = acc({
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    interestRate: 2.6,
    totalAmount: 4000,
    ownedAmount: 4000,
  });

  it('ne va jamais automatiquement sur la crypto, un PEE ou un PER, même mieux rémunérés', () => {
    const steps = computePlacementStrategy(600, [crypto, pee, per, ...full, av], CFG);
    expect(steps.map(s => [s.accountId, s.fillAmount])).toEqual([['av', 600]]);
  });
  it("sans AV ni PEA : l'argent reste sur le compte courant, avec une explication", () => {
    const steps = computePlacementStrategy(600, [crypto, pee, ...full], CFG);
    expect(steps).toHaveLength(1);
    expect(steps[0].accountId).toBeUndefined();
    expect(steps[0].hint).toContain('compte courant');
    expect(steps[0].hint).toContain('Crypto, PEE');
  });
  it('sauf si la répartition personnalisée les cite', () => {
    const steps = computePlacementStrategy(600, [pee, ...full], CFG, [{ accountId: 'pee', pct: 100 }]);
    expect(steps.map(s => [s.accountId, s.fillAmount])).toEqual([['pee', 600]]);
  });
});

describe('CEL et livret bancaire dans le plan automatique', () => {
  const full = [
    acc({
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      interestRate: 1.7,
      totalAmount: 22950,
      ownedAmount: 22950,
    }),
    acc({
      id: 'ldds',
      name: 'LDDS',
      type: AccountType.LDDS,
      interestRate: 1.7,
      totalAmount: 12000,
      ownedAmount: 12000,
    }),
  ];
  const la = acc({
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    interestRate: 1.7,
    totalAmount: 22800,
    ownedAmount: 22800,
  });
  const cel = acc({
    id: 'cel',
    name: 'CEL',
    type: AccountType.CEL,
    interestRate: 1,
    totalAmount: 15000,
    ownedAmount: 15000,
  });
  const lb = acc({
    id: 'lb',
    name: 'Livret Boost',
    type: AccountType.LIVRET_BANCAIRE,
    interestRate: 3,
    ceiling: 5000,
    totalAmount: 4800,
    ownedAmount: 4800,
  });
  const lbOpen = acc({
    id: 'lbo',
    name: 'Livret sans plafond',
    type: AccountType.LIVRET_BANCAIRE,
    interestRate: 2,
    totalAmount: 100,
    ownedAmount: 100,
  });
  const av = acc({
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    interestRate: 2.6,
    totalAmount: 4000,
    ownedAmount: 4000,
  });

  it("remplit après les livrets réglementés, au meilleur taux, jusqu'au plafond, puis l'AV", () => {
    const steps = computePlacementStrategy(1000, [av, cel, lb, la, full[1]], CFG);
    // Livret A (150 de place), livret bancaire à 3 % (200), CEL (plafond légal 15 300 : 300), AV.
    expect(steps.map(s => [s.accountId, s.fillAmount, s.isFullAfter, s.isLiquid])).toEqual([
      ['la', 150, true, true],
      ['lb', 200, true, true],
      ['cel', 300, true, true],
      ['av', 350, false, false],
    ]);
  });
  it('plafond du compte prioritaire sur le plafond légal du CEL', () => {
    const steps = computePlacementStrategy(500, [...full, { ...cel, ceiling: 15100 }, av], CFG);
    expect(steps.map(s => [s.accountId, s.fillAmount])).toEqual([
      ['cel', 100],
      ['av', 400],
    ]);
  });
  it("un livret bancaire sans plafond ne passe jamais avant l'AV", () => {
    const steps = computePlacementStrategy(500, [...full, lbOpen, av], CFG);
    expect(steps.map(s => [s.accountId, s.fillAmount])).toEqual([['av', 500]]);
  });
  it('sans AV ni PEA, le reste va sur le livret bancaire sans plafond plutôt que sur le compte courant', () => {
    const steps = computePlacementStrategy(500, [...full, lbOpen], CFG);
    expect(steps.map(s => [s.accountId, s.fillAmount, s.isLiquid])).toEqual([['lbo', 500, true]]);
  });
  it("LDDS conseillé sans retirer l'argent qui va déjà sur le CEL et l'AV", () => {
    const steps = computePlacementStrategy(1000, [full[0], cel, av], CFG);
    expect(steps.map(s => [s.accountName, s.fillAmount, !!s.infoOnly])).toEqual([
      ['Ouvrir un LDDS', 1000, true],
      ['CEL', 300, false],
      ['AV', 700, false],
    ]);
    expect(steps[0].hint).toContain('En attendant, ce surplus va sur CEL et AV.');
  });
  it("CEL plein et rien d'autre : suggestion d'un PEA ou d'une AV, sans le citer comme écarté", () => {
    const steps = computePlacementStrategy(500, [...full, { ...cel, totalAmount: 15300 }], CFG);
    expect(steps).toHaveLength(1);
    expect(steps[0].accountName).toBe('Ouvrir un PEA/AV');
    expect(steps[0].hint).not.toContain('CEL');
  });
  it('la répartition personnalisée respecte le plafond légal du CEL', () => {
    const steps = computePlacementStrategy(1000, [cel, av], CFG, [
      { accountId: 'cel', pct: 50 },
      { accountId: 'av', pct: 50 },
    ]);
    expect(steps.filter(s => s.accountId).map(s => [s.accountId, s.fillAmount])).toEqual([
      ['cel', 300],
      ['av', 700],
    ]);
  });
});

describe("compte ajouté en cours d'année", () => {
  const july = '2026-07-01';
  const add = (over: Partial<SavingsAccount>): SavingsAccount => {
    const r = saveAccount(
      { accounts: [] },
      { account: acc({ id: 'la', type: AccountType.LIVRET_A, interestRate: 2.4, ...over }), today: july },
    );
    if (!r.ok) throw new Error(r.error);
    return r.next.accounts![0];
  };
  const yearEnd = new Date(2027, 0, 1);
  const both = { totalAmount: 15000, ownedAmount: 5000, parentalCapital: 10000 };

  it('ouvert en juillet : la part des parents compte depuis juillet, comme la vôtre', () => {
    const a = add({ ...both, openingDate: july });
    expect(a.movements.map(m => [m.kind, m.tag, m.amount])).toEqual([
      [undefined, 'initial', 5000],
      ['parental', 'initial', 10000],
    ]);
    const r = computeCreditedParentalInterest([a], 2026, CFG, yearEnd);
    expect(r.total).toBeCloseTo(165, 6);
    expect(r.parental).toBeCloseTo(110, 6);
    expect(computeRestitutionPlan([a], '2027-01-02', CFG).totalInterest).toBeCloseTo(110, 6);
    // Compte d'avant cette règle : aucun mouvement pour leur part, même résultat.
    const old = computeCreditedParentalInterest([{ ...a, movements: a.movements.slice(0, 1) }], 2026, CFG, yearEnd);
    expect([old.total, old.parental].map(n => Math.round(n * 100) / 100)).toEqual([165, 110]);
  });

  it("ancien compte, date d'ouverture inconnue : l'année entière, dite estimée", () => {
    const a = add({ totalAmount: 5000, ownedAmount: 5000 });
    expect(computeAccruedInterest(a, 2026, yearEnd)).toBeCloseTo(120, 6);
    expect(computeAccruedInterest(a, 2025, new Date(2026, 0, 1))).toBe(0);
    expect(isInterestEstimated(a, 2026)).toBe(true);
    expect(isInterestEstimated(a, 2027)).toBe(false);
    expect(isInterestEstimated({ ...a, openingDate: '2015-03-01' }, 2026)).toBe(false);
    expect(suggestCreditedInterest(a, '2027-01-05', CFG)).toMatchObject({ amount: 120 });
  });

  it("ajouté en janvier sans date d'ouverture : 0 € sur l'année précédente, même au prorata journalier", () => {
    for (const type of [AccountType.LIVRET_A, AccountType.LIVRET_BANCAIRE, AccountType.ASSURANCE_VIE]) {
      const r = saveAccount(
        { accounts: [] },
        {
          account: acc({ id: 'n', type, totalAmount: 50000, ownedAmount: 50000, interestRate: 2.5 }),
          today: '2027-01-05',
        },
      );
      if (!r.ok) throw new Error(r.error);
      const created = r.next.accounts![0];
      expect(computeAccruedInterest(created, 2026, new Date(2027, 0, 1)), type).toBe(0);
      expect(computeAccruedInterest(created, 2027, new Date(2028, 0, 1)), type).toBeCloseTo(1250, 6);
    }
  });

  it("ancien compte dont un mouvement précède la date d'ouverture saisie : propre + parents = total", () => {
    const legacy = acc({
      type: AccountType.LIVRET_BANCAIRE,
      ownedAmount: 3880,
      parentalCapital: 7341,
      totalAmount: 11221,
      interestRate: 2.4,
      openingDate: '2025-08-03',
      movements: [
        { id: 'i', date: '2024-01-01', amount: 4627, label: 'Solde initial', type: 'IN', tag: 'initial' },
        { id: 'm0', date: '2025-03-03', amount: 22, label: 'x', type: 'OUT', kind: 'parental' },
        { id: 'm1', date: '2025-05-17', amount: 369, label: 'x', type: 'OUT' },
        { id: 'm2', date: '2025-07-06', amount: 316, label: 'x', type: 'OUT', kind: 'parental' },
        { id: 'm3', date: '2025-07-20', amount: 224, label: 'x', type: 'IN', kind: 'parental' },
        { id: 'm4', date: '2026-03-11', amount: 232, label: 'x', type: 'IN', kind: 'parental' },
        { id: 'm5', date: '2026-09-05', amount: 378, label: 'x', type: 'OUT' },
      ],
    });
    const b = computeCreditedParentalInterest([legacy], 2025, CFG, new Date(2026, 0, 1));
    const ownOnly = computeCreditedInterest(
      { ...legacy, totalAmount: legacy.ownedAmount, movements: legacy.movements.filter(m => m.kind !== 'parental') },
      2025,
      CFG,
    ).amount;
    expect(b.own).toBeCloseTo(ownOnly, 6);
    expect(b.own + b.parental).toBeCloseTo(b.total, 6);
  });

  it("la part des parents de départ n'est ni votre épargne, ni votre solde initial", () => {
    const a = add({ ...both, ownedAmount: 0, totalAmount: 10000, openingDate: july });
    expect(a.movements).toHaveLength(1);
    expect(computeMonthSavedAmount([a], new Date(2026, 6, 20))).toBe(0);
    expect(a.movements.some(isInitialBalance)).toBe(false);
  });
});

describe('solde initial', () => {
  it("n'est compté ni comme épargne du mois ni dans la reconstitution du passé", () => {
    const a = acc({
      totalAmount: 5300,
      ownedAmount: 5300,
      movements: [
        { id: 'i', date: '2026-09-02', amount: 5000, label: 'Solde initial', type: 'IN' },
        { id: 'v', date: '2026-09-10', amount: 300, label: 'Virement', type: 'IN' },
      ],
    });
    expect(computeMonthSavedAmount([a], NOW)).toBe(300);
  });
});

describe('changement de taux daté', () => {
  it("applique 1,7 % à partir du 1er août, l'ancien taux avant", () => {
    const la = acc({
      interestRate: 1.5,
      totalAmount: 2400,
      ownedAmount: 2400,
      movements: [{ id: 'm', date: '2025-01-01', amount: 2400, label: 'x', type: 'IN' }],
    });
    const next = applyRateChange(la, 1.7, '2026-08-01');
    expect(next.interestRate).toBe(1.7);
    expect(next.rateHistory).toEqual([{ date: '2026-08-01', rate: 1.5 }]);
    // 14 quinzaines à 1,5 % puis 10 à 1,7 % sur 2 400 €.
    expect(computeAccruedInterest(next, 2026, new Date(2027, 0, 1))).toBeCloseTo(
      (2400 * (0.015 * 14 + 0.017 * 10)) / 24,
    );
  });
  it('remplace un changement saisi plus tard par erreur (daté du jour de saisie)', () => {
    const la = acc({ interestRate: 1.7, rateHistory: [{ date: '2026-10-01', rate: 1.5 }] });
    const next = applyRateChange(la, 1.7, '2026-08-01');
    expect(next.rateHistory).toEqual([{ date: '2026-08-01', rate: 1.5 }]);
  });
});

describe('répartition personnalisée', () => {
  const la = acc({ id: 'la', name: 'Livret A', interestRate: 1.7, totalAmount: 8310, ownedAmount: 8310 });
  const av = acc({
    id: 'av',
    name: 'AV',
    type: AccountType.ASSURANCE_VIE,
    interestRate: 3,
    totalAmount: 400,
    ownedAmount: 400,
  });
  const lep = acc({
    id: 'lep',
    name: 'LEP',
    type: AccountType.LEP,
    interestRate: 2.5,
    totalAmount: 1754,
    ownedAmount: 1754,
  });
  const split = [
    { accountId: 'la', pct: 50 },
    { accountId: 'av', pct: 50 },
  ];

  it('répartit 1 000 € à 50/50, même si le LEP a de la place', () => {
    const steps = computePlacementStrategy(1000, [la, av, lep], CFG, split);
    expect(steps.map(s => [s.accountName, s.fillAmount])).toEqual([
      ['Livret A', 500],
      ['AV', 500],
    ]);
  });
  it("reporte l'excédent d'un livret plein sur le compte sans plafond", () => {
    const fullish = { ...la, totalAmount: 22800 };
    const steps = computePlacementStrategy(1000, [fullish, av], CFG, split);
    expect(steps.find(s => s.accountId === 'la')?.fillAmount).toBeCloseTo(150);
    expect(steps.find(s => s.accountId === 'av')?.fillAmount).toBeCloseTo(850);
    expect(steps.some(s => s.infoOnly && s.hint?.includes('plein'))).toBe(true);
  });
  it('ramène les pourcentages à 100 et ne s’applique qu’à partir de la date choisie', () => {
    const steps = computePlacementStrategy(900, [la, av], CFG, [
      { accountId: 'la', pct: 1 },
      { accountId: 'av', pct: 2 },
    ]);
    expect(steps.map(s => s.fillAmount)).toEqual([300, 600]);
    expect(activeSavingsSplit({ savingsSplit: split, savingsSplitFrom: '2027-01-01' }, NOW)).toBeUndefined();
    expect(activeSavingsSplit({ savingsSplit: split, savingsSplitFrom: '2027-01-01' }, new Date(2027, 0, 1))).toEqual(
      split,
    );
  });
  it('signale les lignes dont le compte a été supprimé depuis', () => {
    const withGone = [...split, { accountId: 'supprime', pct: 10 }];
    expect(missingSplitAccounts(withGone, [la, av])).toEqual([{ accountId: 'supprime', pct: 10 }]);
    expect(missingSplitAccounts(split, [la, av])).toEqual([]);
    expect(missingSplitAccounts(undefined, [la, av])).toEqual([]);
  });
});

describe('part des parents tracée', () => {
  const lep = acc({
    id: 'lep',
    name: 'LEP',
    type: AccountType.LEP,
    interestRate: 2.4,
    totalAmount: 10000,
    ownedAmount: 1754,
    parentalCapital: 8246,
    movements: [{ id: 'o', date: '2025-01-01', amount: 1754, label: 'x', type: 'IN' }],
  });

  it('la restitution laisse un mouvement et ne réécrit pas les intérêts de l’année', () => {
    const before = computeAccruedInterest(lep, 2026, new Date(2027, 0, 1));
    const [after] = accountsAfterRestitution([lep], '2027-01-01');
    expect(after.movements?.some(m => m.kind === 'parental' && m.type === 'OUT' && m.amount === 8246)).toBe(true);
    expect(computeAccruedInterest(after, 2026, new Date(2027, 0, 1))).toBeCloseTo(before);
  });

  it("n'est jamais comptée comme votre épargne", () => {
    const a = acc({
      movements: [
        { id: 'p', date: '2026-09-05', amount: 500, label: 'Part des parents (+)', type: 'IN', kind: 'parental' },
        { id: 'v', date: '2026-09-06', amount: 100, label: 'Virement', type: 'IN' },
      ],
    });
    expect(computeMonthSavedAmount([a], NOW)).toBe(100);
  });

  it('un solde initial rapporte depuis l’ouverture du compte', () => {
    const la = acc({
      interestRate: 2.4,
      totalAmount: 2400,
      ownedAmount: 2400,
      openingDate: '2020-01-01',
      movements: [{ id: 'i', date: '2026-06-10', amount: 2400, label: 'Solde initial', type: 'IN' }],
    });
    expect(computeAccruedInterest(la, 2026, new Date(2027, 0, 1))).toBeCloseTo(2400 * 0.024);
  });
});

describe('corrections et point de départ du suivi', () => {
  const a = acc({
    movements: [
      { id: '1', date: '2026-09-27', amount: 850, label: 'Actualisation (+)', type: 'IN', kind: 'adjustment' },
      { id: '2', date: '2026-09-10', amount: 300, label: 'Virement', type: 'IN' },
      { id: '3', date: '2026-09-28', amount: 200, label: 'Virement', type: 'IN' },
    ],
  });
  it("une correction n'est pas de l'épargne", () => {
    expect(computeMonthSavedAmount([a], NOW)).toBe(500);
  });
  it('seuls les mouvements après le point de départ comptent', () => {
    expect(computeMonthSavedAmount([a], NOW, '2026-09-20')).toBe(200);
  });
});

describe('fonds euros et petites cessions de crypto', () => {
  it('ne compte pas de prélèvements sociaux sur la part en fonds euros', () => {
    const av = acc({ type: AccountType.ASSURANCE_VIE, openingDate: '2024-01-01', totalDeposits: 6000 });
    const all = computeWithdrawalTax(av, 1000, CFG, NOW);
    const euro = computeWithdrawalTax({ ...av, euroFundPct: 100 }, 1000, CFG, NOW);
    const half = computeWithdrawalTax({ ...av, euroFundPct: 50 }, 1000, CFG, NOW);
    // 1 000 € retirés d'un contrat de 10 000 € (6 000 € versés) : 400 € de gains, prélèvements
    // sociaux de l'assurance vie à 17,2 %, soit 68,80 €.
    expect(all.socialCharges).toBeCloseTo(68.8, 6);
    expect(euro.socialCharges).toBe(0);
    expect(half.socialCharges).toBeCloseTo(all.socialCharges / 2);
  });
  it('gains de l’année déjà crédités : seule la part en unités de compte reste à prélever (AUDIT-FIN-37)', () => {
    // 1 000 € de gains, moitié fonds euros : 86 € retenus par l'assureur, 914 € crédités, et 86 € au retrait sur les 500 € d'unités de compte.
    const av = acc({ type: AccountType.ASSURANCE_VIE, openingDate: '2024-01-01', euroFundPct: 50 });
    expect(computeGainsWithdrawal(av, 914, CFG, NOW).socialCharges).toBeCloseTo(86, 6);
    expect(computeGainsWithdrawal({ ...av, euroFundPct: 100 }, 828, CFG, NOW).socialCharges).toBeCloseTo(0, 6);
    expect(computeGainsWithdrawal({ ...av, euroFundPct: 0 }, 1000, CFG, NOW).socialCharges).toBeCloseTo(172, 6);
    expect(computeGainsWithdrawal({ ...av, euroFundPct: undefined }, 1000, CFG, NOW).socialCharges).toBeCloseTo(172, 6);
  });
  it('exonère une cession de crypto de 305 € au plus', () => {
    const c = acc({ type: AccountType.CRYPTO, totalDeposits: 6000 });
    expect(computeWithdrawalTax(c, 300, CFG, NOW).incomeTax).toBe(0);
    // 1 000 € cédés sur 10 000 € (6 000 € versés) : 400 € de plus-value, impôt à 12,8 %.
    expect(computeWithdrawalTax(c, 1000, CFG, NOW).incomeTax).toBeCloseTo(51.2, 6);
  });
});

describe('résilier à temps (AUDIT-TIME-01, AUDIT-TIME-04)', () => {
  type Every = 'quarterly' | 'semiannual' | 'yearly';
  const sub = (frequency: Every, anchorDate: string, noticeDays?: number) => ({ frequency, anchorDate, noticeDays });
  const at = (iso: string) => parseISODate(iso);

  it('chaque jour de 2026 à 2028, prélèvements du 28 au 31 : jamais après le vrai dernier jour, jamais déjà passé', () => {
    for (const frequency of ['quarterly', 'semiannual', 'yearly'] as const)
      for (const anchor of ['2025-08-31', '2025-11-30', '2024-02-29', '2025-08-29', '2025-02-28']) {
        const s = sub(frequency, anchor, 30);
        for (let d = new Date(2026, 0, 1); d.getFullYear() < 2029; d.setDate(d.getDate() + 1)) {
          const day = formatISODay(d),
            r = cancelDeadline(s, d);
          const next = nextSubscriptionDate(s, d) ?? assert.fail('date lisible');
          const lastFor = (charge: Date) =>
            formatISODay(new Date(charge.getFullYear(), charge.getMonth(), charge.getDate() - 30));
          const inTime = lastFor(next) >= day;
          const charge = inTime
            ? next
            : (nextSubscriptionDate(s, new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1)) ??
              assert.fail('date lisible'));
          expect(r, `${frequency} ${anchor} le ${day}`).toEqual({
            by: lastFor(charge),
            ...(inTime ? {} : { missed: formatISODay(next) }),
          });
        }
      }
  });

  it('trimestriel le 30 : 28 février 2027 moins 30 jours', () => {
    expect(cancelDeadline(sub('quarterly', '2025-11-30', 30), at('2026-12-31'))).toEqual({ by: '2027-01-29' });
  });

  it('la veille et le jour même : encore possible ; le lendemain : trop tard, et le prochain dernier jour', () => {
    const s = sub('yearly', '2026-01-10', 30);
    expect(cancelDeadline(s, at('2026-12-10'))).toEqual({ by: '2026-12-11' });
    expect(cancelDeadline(s, at('2026-12-11'))).toEqual({ by: '2026-12-11' });
    expect(cancelDeadline(s, at('2026-12-12'))).toEqual({ by: '2027-12-11', missed: '2027-01-10' });
  });

  it('mensuel, sans préavis, ou préavis illisible : rien à annoncer', () => {
    expect(
      cancelDeadline({ frequency: 'monthly', anchorDate: '2026-01-10', noticeDays: 30 }, at('2026-12-01')),
    ).toBeUndefined();
    for (const n of [undefined, 0, -3, 1.5, Number.NaN, 1e9])
      expect(cancelDeadline(sub('yearly', '2026-01-10', n), at('2026-12-01'))).toBeUndefined();
  });
});
