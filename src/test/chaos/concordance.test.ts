// Concordance entre les vues (lot 5.2) : un même chiffre, calculé par le témoin et par chaque écran,
// est le même partout, au centime, sur 10 graines et 24 dates.
import { setMovementNature } from '../../lib/commands';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountType, type GlobalAppData } from '../../types';
import { type Cents, ZERO, fromCents, minus, plus, toCents } from '../../lib/cents';
import { addDays, formatISODay, parseISODate, shiftMonth } from '../../lib/dates';
import { formatEUR, formatSignedEUR } from '../../lib/format';
import { toCsv } from '../../lib/csv';
import { auditDocument } from '../../lib/audit/auditDocument';
import { savingsBefore, savingsOn } from '../../lib/homeAlerts';
import { payPeriodSavings } from '../../lib/homeGauge';
import { deltaOverDays, homeSparkline } from '../../lib/homeSeries';
import { buildYearInReview } from '../../lib/yearReview';
import { movementsCsvRows, yearArchiveCsv, yearInterest, yearInterestByAccount } from '../../lib/yearClosing';
import { periodCsvExport } from '../../lib/homeExport';
import { buildAskSnapshot } from '../../lib/askSnapshot';
import { must } from '../../lib/must';
import { computeAccruedInterest } from '../../lib/finance';
import { makeAccount, makeDoc, makeMovement, makePayRecord } from '../factories';
import { generateChaos } from './generate';
import { parseCsvCents, parseStrictCsv } from './csvReader';
import {
  witnessAccountAt,
  witnessAccruedInterest,
  witnessBalancesAt,
  witnessCivilPeriod,
  witnessOwnedChange,
  witnessPaySavingsMonth,
  witnessSavingsByMonthRange,
  witnessSavingsWindows,
  witnessYearSavings,
} from './witness';

// Seize 31 décembre / 1er janvier (2019-2020 à 2026-2027), trois 29 février, et cinq fins de mois variées.
const CONCORDANCE_DATES: readonly string[] = [
  '2019-12-31',
  '2020-01-01',
  '2020-12-31',
  '2021-01-01',
  '2021-12-31',
  '2022-01-01',
  '2022-12-31',
  '2023-01-01',
  '2023-12-31',
  '2024-01-01',
  '2024-12-31',
  '2025-01-01',
  '2025-12-31',
  '2026-01-01',
  '2026-12-31',
  '2027-01-01',
  '2020-02-29',
  '2024-02-29',
  '2028-02-29',
  '2019-03-31',
  '2020-06-30',
  '2022-02-28',
  '2025-08-31',
  '2027-10-31',
];

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
// Graine 1 au volume complet (25 000 mouvements) ; les autres à 1 000 mouvements : mêmes pièges, en moins long.
const MOVEMENTS_FOR_SEED = (seed: number): number => (seed === 1 ? 25_000 : 1_000);
// Au volume complet, « Votre année » se recalcule 24 fois : jusqu'à une demi-minute sur une machine occupée.
const FULL_VOLUME = { timeout: 120_000 };

const cachedDocs = new Map<number, GlobalAppData>();
const docForSeed = (seed: number): GlobalAppData => {
  const hit = cachedDocs.get(seed);
  if (hit) return hit;
  const created = generateChaos({ seed, movements: MOVEMENTS_FOR_SEED(seed) });
  cachedDocs.set(seed, created);
  return created;
};

const cachedBalances = new Map<string, ReturnType<typeof witnessBalancesAt>>();
const witnessAt = (seed: number, asOf: string, ignoreFutureOpening = false) => {
  const key = `${seed}|${asOf}|${ignoreFutureOpening ? 1 : 0}`;
  const hit = cachedBalances.get(key);
  if (hit) return hit;
  const res = witnessBalancesAt(docForSeed(seed).accounts, asOf, { ignoreFutureOpening });
  cachedBalances.set(key, res);
  return res;
};

/** Livrets à la règle des quinzaines (Livret A, LDDS, LEP) : écrits ici, pas repris de l'app. */
const isRegulated = (type: AccountType): boolean =>
  type === AccountType.LIVRET_A || type === AccountType.LDDS || type === AccountType.LEP;

const sumCents = (xs: readonly Cents[]): Cents => xs.reduce((s, c) => plus(s, c), ZERO);

afterEach(() => {
  vi.useRealTimers();
});

describe('witness : isolement et cas minimaux vérifiés à la main', () => {
  it('contient exactement les 24 dates demandées', () => {
    expect(CONCORDANCE_DATES).toHaveLength(24);
    expect(new Set(CONCORDANCE_DATES).size).toBe(24);
  });

  it('n’importe ni src/lib/finance ni aucune fonction comparée', () => {
    const imports = readFileSync('src/test/chaos/witness.ts', 'utf8')
      .split(/\r?\n/)
      .filter(l => !l.trimStart().startsWith('//'))
      .join('\n');
    for (const forbidden of [
      'lib/finance',
      'homeAlerts',
      'homeGauge',
      'homeSeries',
      'yearReview',
      'yearClosing',
      'homeExport',
      'askSnapshot',
      'motivation',
      'agenda',
      'homeChart',
      'payCalendar',
    ]) {
      expect(imports.includes(forbidden), forbidden).toBe(false);
    }
  });

  it('reconstitue votre part, la part des parents et le total par date', () => {
    const livret = makeAccount({
      id: 'la',
      type: AccountType.LIVRET_A,
      ownedAmount: 265.1,
      parentalCapital: 500,
      movements: [
        makeMovement({ id: 'm1', date: '2025-01-10', type: 'IN', amount: 200, tag: 'initial' }),
        makeMovement({ id: 'm2', date: '2025-01-10', type: 'IN', amount: 500, kind: 'parental', tag: 'initial' }),
        makeMovement({ id: 'm3', date: '2025-03-15', type: 'IN', amount: 100.25 }),
        makeMovement({ id: 'm4', date: '2025-06-01', type: 'OUT', amount: 35.15 }),
      ],
    });

    expect(witnessAccountAt(livret, '2025-01-09')).toEqual({
      own: toCents(0),
      parental: toCents(0),
      total: toCents(0),
    });
    expect(witnessAccountAt(livret, '2025-02-01')).toEqual({
      own: toCents(200),
      parental: toCents(500),
      total: toCents(700),
    });
    expect(witnessAccountAt(livret, '2025-04-01')).toEqual({
      own: toCents(300.25),
      parental: toCents(500),
      total: toCents(800.25),
    });
    expect(witnessBalancesAt([livret], '2025-12-31').own).toBe(toCents(265.1));
    expect(witnessOwnedChange([livret], '2025-01-01', '2025-12-31')).toBe(toCents(65.1));
  });

  it('applique la table de CLAUDE.md § 4 : virement interne nul, hors intérêts, cours, parents et initial', () => {
    const la = makeAccount({
      id: 'la',
      type: AccountType.LIVRET_A,
      movements: [
        makeMovement({ id: 'i1', date: '2025-01-01', type: 'IN', amount: 1000, label: 'Solde initial' }),
        makeMovement({ id: 'v1', date: '2025-02-10', type: 'IN', amount: 400.5 }),
        makeMovement({ id: 't1', date: '2025-02-15', type: 'OUT', amount: 150.25, linkId: 'lnk-1' }),
        makeMovement({ id: 'int', date: '2025-12-31', type: 'IN', amount: 22.3, kind: 'adjustment', tag: 'interest' }),
        makeMovement({ id: 'par', date: '2025-05-01', type: 'IN', amount: 300, kind: 'parental' }),
      ],
    });
    const pea = makeAccount({
      id: 'pea',
      type: AccountType.PEA,
      movements: [
        makeMovement({ id: 't2', date: '2025-02-15', type: 'IN', amount: 150.25, linkId: 'lnk-1' }),
        makeMovement({ id: 'val', date: '2025-07-01', type: 'IN', amount: 88.4, kind: 'valuation' }),
        makeMovement({ id: 'r1', date: '2025-09-01', type: 'OUT', amount: 50.1 }),
      ],
    });
    const courant = makeAccount({
      id: 'cc',
      type: AccountType.COMPTE_COURANT,
      movements: [makeMovement({ id: 'sal', date: '2025-02-27', type: 'IN', amount: 2200 })],
    });

    const p = witnessCivilPeriod([la, pea, courant], '2025-01-01', '2025-12-31');
    expect(p.netSavings).toBe(toCents(350.4));
    expect(p.adjustments).toBe(toCents(22.3));
    expect(p.recordedInterests).toBe(toCents(22.3));
    expect(p.valuations).toBe(toCents(88.4));
    expect(p.parental).toBe(toCents(300));
  });

  it('rattache un mouvement lié à une paie au mois d’épargne de cette paie', () => {
    const payDec = makePayRecord({ id: 'p-dec', receivedOn: '2025-12-26', savingsMonth: '2026-01', amount: 2100 });
    const payJan = makePayRecord({ id: 'p-jan', receivedOn: '2026-01-27', savingsMonth: '2026-02', amount: 2100 });
    expect(witnessPaySavingsMonth({ receivedOn: '2025-12-26', savingsMonth: '' })).toBe('2026-01');

    const la = makeAccount({
      id: 'la',
      type: AccountType.LIVRET_A,
      ownedAmount: 750,
      movements: [
        makeMovement({ id: 'm-nov', date: '2025-11-10', type: 'IN', amount: 250 }),
        makeMovement({ id: 'm-dec', date: '2025-12-28', type: 'IN', amount: 500, payId: 'p-dec' }),
      ],
    });
    const doc = makeDoc({
      accounts: [la],
      pays: [payDec, payJan],
      config: {
        grossAnnual: 36000,
        leisureBudget: 300,
        projectSavings: 0,
        taxRateManual: 0,
        extraMonthlyIncome: 0,
        paydayDay: 27,
      },
    });

    expect(witnessYearSavings(doc, 2025, '2026-02-15').saved).toBe(toCents(250));
    expect(witnessYearSavings(doc, 2026, '2026-02-15').saved).toBe(toCents(500));
    const windows = witnessSavingsWindows(
      { accounts: doc.accounts, today: '2026-01-15', paydayDay: 27, pays: doc.pays },
      2,
    );
    expect(windows.at(-1)?.key).toBe('2026-01');
    expect(windows.at(-1)?.saved).toBe(toCents(500));
  });
});

interface AskParsed {
  date: string;
  totaux: { solde: number; partPropre: number; capitalParental: number };
  epargne: {
    moisEpargneEnCours: string;
    ceMois: number;
    ceTrimestre: number;
    depuisLe1erJanvier: number;
    sur12DerniersMois: number;
  };
  interets: {
    annee: number;
    acquisADate: number;
    estimationAnneeComplete: number;
  };
  comptes: { nom: string; solde: number; partPropre: number; capitalParental?: number }[];
  epargneParMois: { moisEpargne: string; depuisLe: string; epargne: number }[];
  soldesParMois: { mois: string; total: number; partPropre: number }[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const numField = (obj: Record<string, unknown>, key: string): number => {
  const v = obj[key];
  if (typeof v !== 'number') throw new Error(`Champ numérique attendu : ${key}`);
  return v;
};
const strField = (obj: Record<string, unknown>, key: string): string => {
  const v = obj[key];
  if (typeof v !== 'string') throw new Error(`Champ texte attendu : ${key}`);
  return v;
};

const parseAskJson = (json: string): AskParsed => {
  const root: unknown = JSON.parse(json);
  if (!isRecord(root)) throw new Error('Objet JSON attendu');
  const tot = root.totaux;
  const ep = root.epargne;
  const intr = root.interets;
  if (!isRecord(tot) || !isRecord(ep) || !isRecord(intr)) throw new Error('Sections JSON manquantes');
  const comptesRaw = Array.isArray(root.comptes) ? root.comptes : [];
  const epMoisRaw = Array.isArray(root.epargneParMois) ? root.epargneParMois : [];
  const soldesMoisRaw = Array.isArray(root.soldesParMois) ? root.soldesParMois : [];
  return {
    date: strField(root, 'date'),
    totaux: {
      solde: numField(tot, 'solde'),
      partPropre: numField(tot, 'partPropre'),
      capitalParental: numField(tot, 'capitalParental'),
    },
    epargne: {
      moisEpargneEnCours: strField(ep, 'moisEpargneEnCours'),
      ceMois: numField(ep, 'ceMois'),
      ceTrimestre: numField(ep, 'ceTrimestre'),
      depuisLe1erJanvier: numField(ep, 'depuisLe1erJanvier'),
      sur12DerniersMois: numField(ep, 'sur12DerniersMois'),
    },
    interets: {
      annee: numField(intr, 'annee'),
      acquisADate: numField(intr, 'acquisADate'),
      estimationAnneeComplete: numField(intr, 'estimationAnneeComplete'),
    },
    comptes: comptesRaw.filter(isRecord).map(c => ({
      nom: strField(c, 'nom'),
      solde: numField(c, 'solde'),
      partPropre: numField(c, 'partPropre'),
      ...(typeof c.capitalParental === 'number' ? { capitalParental: c.capitalParental } : {}),
    })),
    epargneParMois: epMoisRaw.filter(isRecord).map(m => ({
      moisEpargne: strField(m, 'moisEpargne'),
      depuisLe: strField(m, 'depuisLe'),
      epargne: numField(m, 'epargne'),
    })),
    soldesParMois: soldesMoisRaw.filter(isRecord).map(s => ({
      mois: strField(s, 'mois'),
      total: numField(s, 'total'),
      partPropre: numField(s, 'partPropre'),
    })),
  };
};

describe.each(SEEDS)('concordance au centime : graine %i', FULL_VOLUME, seed => {
  it('auditDocument ne signale aucun écart', () => {
    expect(auditDocument(docForSeed(seed)).gaps).toEqual([]);
  });

  it('Accueil : savingsOn et savingsBefore aux 24 dates', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const wNow = witnessAt(seed, today, true).own;
      expect(toCents(savingsOn(doc.accounts, today)), `g${seed} ${today}`).toBe(wNow);

      const before30 = addDays(today, -30);
      const wBefore30 = minus(wNow, witnessOwnedChange(doc.accounts, before30, today));
      expect(toCents(savingsBefore(doc.accounts, today)(before30)), `g${seed} ${today} -30j`).toBe(wBefore30);

      const prevYearEnd = `${Number(today.slice(0, 4)) - 1}-12-31`;
      const wPrevYear = minus(wNow, witnessOwnedChange(doc.accounts, prevYearEnd, today));
      expect(toCents(savingsBefore(doc.accounts, today)(prevYearEnd)), `g${seed} ${today} an-1`).toBe(wPrevYear);
    }
  });

  it('Accueil : payPeriodSavings aux 24 dates', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const actual = payPeriodSavings({
        accounts: doc.accounts,
        today,
        paydayDay: doc.config.paydayDay,
        payslips: doc.payslips,
        pays: doc.pays,
        monthlyPay: 2000,
        trackingStartISO: doc.config.trackingStartDate,
      });
      const wAll = witnessSavingsWindows(
        {
          accounts: doc.accounts,
          today,
          paydayDay: doc.config.paydayDay,
          payslips: doc.payslips,
          pays: doc.pays,
          trackingStartISO: doc.config.trackingStartDate,
        },
        12,
      );
      const wShown = wAll.filter((w, i) => i === wAll.length - 1 || w.tracked);
      const wCurrent = must(wAll.at(-1), 'fenêtre témoin en cours');

      expect(actual.key, `g${seed} ${today}`).toBe(wCurrent.key);
      expect(actual.start, `g${seed} ${today}`).toBe(wCurrent.start);
      expect(actual.declared, `g${seed} ${today}`).toBe(wCurrent.declared);
      expect(toCents(actual.saved), `g${seed} ${today} saved`).toBe(wCurrent.saved);
      expect(actual.history.length, `g${seed} ${today} len`).toBe(wShown.length);
      actual.history.forEach((h, idx) => {
        const w = must(wShown[idx], 'fenêtre témoin');
        expect(h.month, `g${seed} ${today} [${idx}]`).toBe(w.key);
        expect(toCents(h.saved), `g${seed} ${today} [${idx}] ${w.key}`).toBe(w.saved);
      });
    }
  });

  it('Évolution : homeSparkline et deltaOverDays aux 24 dates', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const current = savingsOn(doc.accounts, today);
      const savingsAt = savingsBefore(doc.accounts, today);

      const delta = deltaOverDays(current, savingsAt, today, 30);
      expect(toCents(delta), `g${seed} ${today} delta30`).toBe(
        witnessOwnedChange(doc.accounts, addDays(today, -30), today),
      );

      const spark = homeSparkline({ history: doc.history, current, today, savingsAt, months: 12 });
      const thisMonth = today.slice(0, 7);
      const firstMonth = shiftMonth(thisMonth, -11);
      const pastMonths: string[] = [];
      for (let m = firstMonth; m < thisMonth; m = shiftMonth(m, 1)) {
        if (doc.history.some(h => h.date.slice(0, 7) === m)) pastMonths.push(m);
      }
      if (pastMonths.length >= 2) {
        expect(spark).toHaveLength(pastMonths.length + 1);
        pastMonths.forEach((m, idx) => {
          const [y = 2019, mo = 1] = m.split('-').map(Number);
          const monthEnd = formatISODay(new Date(y, mo, 0));
          expect(toCents(must(spark[idx], 'point sparkline')), `g${seed} ${today} ${monthEnd}`).toBe(
            witnessAt(seed, monthEnd).own,
          );
        });
      }
      expect(toCents(must(spark.at(-1), 'dernier point sparkline')), `g${seed} ${today} fin`).toBe(
        witnessAt(seed, today, true).own,
      );
    }
  });

  it('« Votre année » : buildYearInReview (épargne et soldes en centimes) aux 24 dates', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const currentYear = Number(today.slice(0, 4));
      // Le 1er janvier, on vérifie l'année qui vient de s'achever (complete = true) ; les autres dates, l'année en cours.
      const year = today.endsWith('-01-01') ? currentYear - 1 : currentYear;
      const res = buildYearInReview(doc, year, parseISODate(today));
      const w = witnessYearSavings(doc, year, today);
      expect(res.complete, `g${seed} ${today} y${year}`).toBe(w.complete);
      expect(toCents(res.review.saved), `g${seed} ${today} y${year} saved`).toBe(w.saved);
      expect(toCents(res.review.netStart), `g${seed} ${today} y${year} netStart`).toBe(w.netStart);
      expect(toCents(res.review.netEnd), `g${seed} ${today} y${year} netEnd`).toBe(w.netEnd);
      expect(res.review.monthly.length, `g${seed} ${today} y${year} months`).toBe(w.months.length);
      res.review.monthly.forEach((m, idx) => {
        const wm = must(w.months[idx], 'mois témoin');
        expect(m.month, `g${seed} ${today} y${year} m[${idx}]`).toBe(wm.month);
        expect(toCents(m.saved), `g${seed} ${today} y${year} m[${idx}]`).toBe(wm.saved);
      });
      const savedEur = fromCents(w.saved);
      const expectedHeadline = savedEur >= 0 ? formatEUR(savedEur, 0) : formatSignedEUR(savedEur, 0);
      expect(res.headline.value, `g${seed} ${today} y${year} headline`).toBe(expectedHeadline);
    }
  });

  it('Clôture : yearInterest égale la somme de yearInterestByAccount aux 24 dates', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const currentYear = Number(today.slice(0, 4));
      const year = today.endsWith('-01-01') ? currentYear - 1 : currentYear;
      const byAcc = yearInterestByAccount(doc, year, parseISODate(today));
      const tot = yearInterest(doc, year, parseISODate(today));
      const sumByAcc = sumCents(byAcc.map(r => toCents(r.amount)));
      expect(toCents(tot.total), `g${seed} ${today} y${year} somme`).toBe(sumByAcc);
      expect(toCents(tot.parental) <= toCents(tot.total), `g${seed} ${today} y${year} parental`).toBe(true);
    }
  });

  it('Rendement : intérêts acquis par compte, quinzaine par quinzaine ou jour par jour, aux 24 dates', () => {
    const withRates = docForSeed(seed).accounts.map((a, i) => ({
      ...a,
      interestRate: 1.5 + (i % 4) * 0.35,
      rateHistory: [
        { date: '2020-02-01', rate: 0.75 },
        { date: '2023-02-01', rate: 2 },
        { date: '2025-08-13', rate: 2.4 },
      ],
    }));
    for (const today of CONCORDANCE_DATES) {
      const year = Number(today.slice(0, 4));
      for (const a of withRates) {
        const expected = witnessAccruedInterest(a, year, today, isRegulated(a.type));
        expect(Math.abs(computeAccruedInterest(a, year, parseISODate(today)) - expected), `g${seed} ${today} ${a.id}`)
          // Nombres réels des deux côtés : même montant au dixième de centime, sur des soldes de plusieurs millions.
          .toBeLessThan(0.001);
      }
    }
  });

  it('Archive et tableur : movementsCsvRows, yearArchiveCsv et periodCsvExport relus depuis leur texte', () => {
    const doc = docForSeed(seed);

    const allMoveRows = parseStrictCsv(toCsv(movementsCsvRows(doc)));
    const totalMovements = doc.accounts.reduce((n, a) => n + a.movements.length, 0);
    expect(allMoveRows.length).toBe(totalMovements + 1);
    const byName = new Map<string, Cents>();
    for (const row of allMoveRows.slice(1)) {
      const accName = must(row[1], 'nom du compte CSV');
      const cents = parseCsvCents(must(row[5], 'montant CSV'));
      byName.set(accName, plus(byName.get(accName) ?? ZERO, cents));
    }
    const wEnd = witnessAt(seed, '2028-02-29');
    for (const a of doc.accounts) {
      expect(byName.get(a.name) ?? ZERO, `g${seed} movementsCsv ${a.id}`).toBe(
        must(wEnd.byAccount.get(a.id), a.id).total,
      );
    }

    const archiveYears = [...new Set(CONCORDANCE_DATES.map(d => Number(d.slice(0, 4))))].filter(y => y <= 2027);
    for (const year of archiveYears) {
      const parsed = parseStrictCsv(toCsv(yearArchiveCsv(doc, year).rows));
      const blankIdx = parsed.findIndex(r => r.length === 1 && r[0] === '');
      expect(blankIdx).toBeGreaterThanOrEqual(2);
      const moveSection = parsed.slice(2, blankIdx);
      const yearDelta = sumCents(moveSection.map(r => parseCsvCents(must(r[5], 'montant archive'))));
      const wYearEnd = witnessAt(seed, `${year}-12-31`);
      const wPrevEnd = witnessAt(seed, `${year - 1}-12-31`);
      const expectedDelta = minus(wYearEnd.total, wPrevEnd.total);
      expect(yearDelta, `g${seed} archive ${year} flux`).toBe(expectedDelta);

      const balanceHeader = must(parsed[blankIdx + 2], 'en-tête soldes archive');
      const hasParentsCol = balanceHeader.includes('Part des parents (€)');
      const balanceRows = parsed.slice(blankIdx + 3);
      expect(balanceRows).toHaveLength(doc.accounts.length);
      for (const r of balanceRows) {
        const acc = must(
          doc.accounts.find(a => a.name === r[0]),
          `compte archive ${String(r[0])}`,
        );
        const w = must(wYearEnd.byAccount.get(acc.id), acc.id);
        expect(parseCsvCents(must(r[3], 'part propre archive')), `g${seed} ${year} ${acc.id} own`).toBe(w.own);
        if (hasParentsCol) {
          expect(parseCsvCents(must(r[4], 'parents archive')), `g${seed} ${year} ${acc.id} par`).toBe(w.parental);
          expect(parseCsvCents(must(r[5], 'total archive')), `g${seed} ${year} ${acc.id} tot`).toBe(w.total);
        }
      }
    }

    for (const today of CONCORDANCE_DATES) {
      const start = addDays(today, -2);
      const exported = must(periodCsvExport(doc.accounts, { start, end: today }), `periodCsv ${today}`);
      const rows = parseStrictCsv(toCsv(exported.rows));
      expect(rows).toHaveLength(4);
      for (const row of rows.slice(1)) {
        const day = must(row[0], 'jour periodCsv');
        const w = witnessAt(seed, day);
        doc.accounts.forEach((a, idx) => {
          const wAcc = must(w.byAccount.get(a.id), a.id);
          expect(parseCsvCents(must(row[idx + 1], a.id)), `g${seed} ${today} ${day} ${a.id}`).toBe(wAcc.own);
        });
        expect(parseCsvCents(must(row[doc.accounts.length + 1], 'total periodCsv')), `g${seed} ${today} ${day}`).toBe(
          w.own,
        );
      }
    }
  });

  it('Résumé donné à Gemini : buildAskSnapshot (épargne et soldes aux 24 dates)', () => {
    const doc = docForSeed(seed);
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const today of CONCORDANCE_DATES) {
      vi.setSystemTime(parseISODate(today));
      const snap = buildAskSnapshot(doc, parseISODate(today));
      expect(snap.asOf).toBe(today);
      expect(snap.truncated).toBe(false);
      const parsed = parseAskJson(snap.json);
      expect(parsed.date).toBe(today);

      const fromKey = shiftMonth(today.slice(0, 7), -24);
      const wMonths = witnessSavingsByMonthRange({
        accounts: doc.accounts,
        today,
        paydayDay: doc.config.paydayDay,
        payslips: doc.payslips,
        pays: doc.pays,
        trackingStartISO: doc.config.trackingStartDate,
        fromKey,
        toKey: '9999-12',
      }).slice(-24);
      expect(parsed.epargneParMois.length, `g${seed} ${today} epargneParMois`).toBe(wMonths.length);
      parsed.epargneParMois.forEach((m, idx) => {
        const wm = must(wMonths[idx], 'mois témoin Gemini');
        expect(m.moisEpargne).toBe(wm.key);
        expect(toCents(m.epargne), `g${seed} ${today} ${wm.key}`).toBe(wm.saved);
      });

      const wYear = `${today.slice(0, 4)}-01`;
      const wNextYear = `${Number(today.slice(0, 4)) + 1}-01`;
      const wYtd = sumCents(wMonths.filter(w => w.key >= wYear && w.key < wNextYear).map(w => w.saved));
      expect(toCents(parsed.epargne.depuisLe1erJanvier), `g${seed} ${today} ytd`).toBe(wYtd);
      expect(toCents(parsed.epargne.sur12DerniersMois), `g${seed} ${today} 12m`).toBe(
        sumCents(wMonths.slice(-12).map(w => w.saved)),
      );

      // Soldes du jour, comme sur l'Accueil : les mouvements datés de plus tard n'y sont pas.
      const wBal = witnessAt(seed, today, true);
      expect(toCents(parsed.totaux.partPropre), `g${seed} ${today} totaux.partPropre`).toBe(wBal.own);
      expect(toCents(parsed.totaux.capitalParental), `g${seed} ${today} totaux.capitalParental`).toBe(wBal.parental);
      expect(toCents(parsed.totaux.solde), `g${seed} ${today} totaux.solde`).toBe(wBal.total);
      expect(parsed.comptes).toHaveLength(doc.accounts.length);
      for (const c of parsed.comptes) {
        const acc = must(
          doc.accounts.find(a => a.name === c.nom),
          c.nom,
        );
        const w = must(wBal.byAccount.get(acc.id), acc.id);
        expect(toCents(c.partPropre), `g${seed} ${today} ${acc.id} own`).toBe(w.own);
        expect(toCents(c.solde), `g${seed} ${today} ${acc.id} total`).toBe(w.total);
      }
    }
  });
});

describe('écarts trouvés par la concordance : reproductions minimales', () => {
  it('« Votre année » : douze mois additionnés au centime, puis arrondis à l’euro', () => {
    const la = makeAccount({
      id: 'la',
      type: AccountType.LIVRET_A,
      ownedAmount: 200000.5,
      movements: [
        makeMovement({ id: 'm1', date: '2024-01-10', type: 'IN', amount: 100000.01 }),
        makeMovement({ id: 'm2', date: '2024-02-10', type: 'IN', amount: 100000.03 }),
        makeMovement({ id: 'm3', date: '2024-03-10', type: 'IN', amount: 0.46 }),
      ],
    });
    const minDoc = makeDoc({ accounts: [la] });
    const wMin = witnessYearSavings(minDoc, 2024, '2024-12-31');
    expect(wMin.saved).toBe(toCents(200000.5));
    const resMin = buildYearInReview(minDoc, 2024, parseISODate('2024-12-31'));
    expect(resMin.headline.value).toBe(formatEUR(fromCents(wMin.saved), 0));
  });

  it('« Votre année » : 287 027 € et non 287 026 € (graine 10, 5 000 mouvements, 31 décembre 2024)', () => {
    const doc = generateChaos({ seed: 10, movements: 5_000 });
    vi.useFakeTimers({ toFake: ['Date'], now: parseISODate('2024-12-31') });
    const w = witnessYearSavings(doc, 2024, '2024-12-31');
    const res = buildYearInReview(doc, 2024, parseISODate('2024-12-31'));
    expect(res.headline.value).toBe(formatEUR(fromCents(w.saved), 0));
  });

  describe('un versement dont le libellé parle d’intérêts ne compte jamais deux fois (AUDIT-FIN-40)', () => {
    const asked = (type: AccountType) =>
      makeDoc({
        accounts: [
          makeAccount({
            id: 'la',
            type,
            interestRate: 0,
            ownedAmount: 12.35,
            movements: [
              makeMovement({
                id: 'm1',
                date: '2020-02-29',
                type: 'IN',
                amount: 12.35,
                label: 'Régularisation trimestrielle des intérêts créditeurs',
              }),
            ],
          }),
        ],
      });
    it.each([
      [AccountType.LIVRET_A, undefined, 12.35, 0],
      [AccountType.LIVRET_A, 'savings', 12.35, 0],
      [AccountType.LIVRET_A, 'interest', 0, 12.35],
      [AccountType.PEA, undefined, 12.35, 0],
      [AccountType.PEA, 'savings', 12.35, 0],
      // Un PEA n'a pas d'intérêts d'une année : ils font partie de son gain, hors de ce total.
      [AccountType.PEA, 'interest', 0, 0],
    ] as const)('%s, réponse %s : %s € d’épargne, %s € d’intérêts', (type, answer, saved, interest) => {
      let doc = asked(type);
      if (answer) {
        const r = setMovementNature({ accounts: doc.accounts }, { accountId: 'la', movementId: 'm1', nature: answer });
        if (!r.ok) throw new Error(r.error);
        doc = { ...doc, ...r.next };
      }
      expect(toCents(buildYearInReview(doc, 2020, parseISODate('2020-12-31')).review.saved)).toBe(toCents(saved));
      // Crédités en février : les intérêts de 2019.
      expect(toCents(yearInterest(doc, 2019, parseISODate('2020-12-31')).total)).toBe(toCents(interest));
    });
  });

  it('résumé donné à Gemini : un mouvement daté de plus tard n’est pas encore dans les totaux', () => {
    const la = makeAccount({
      id: 'la',
      type: AccountType.LIVRET_A,
      ownedAmount: 1500,
      movements: [
        makeMovement({ id: 'm1', date: '2025-01-10', type: 'IN', amount: 1000 }),
        makeMovement({ id: 'm2', date: '2025-02-10', type: 'IN', amount: 500 }),
      ],
    });
    const minDoc = makeDoc({ accounts: [la] });
    const today = '2025-01-31';
    expect(toCents(savingsOn(minDoc.accounts, today))).toBe(toCents(1000));
    const w = witnessBalancesAt(minDoc.accounts, today);
    expect(w.own).toBe(toCents(1000));
    const parsed = parseAskJson(buildAskSnapshot(minDoc, parseISODate(today)).json);
    expect(toCents(parsed.totaux.partPropre)).toBe(w.own);
  });
});
