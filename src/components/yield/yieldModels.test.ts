// @vitest-environment node
// Fonctions pures de « Rendement » (intérêts, compte courant, placements, retrait) et garde des textes.
import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { DEFAULT_FISCAL_CONFIG as fiscal } from '../../constants';
import { AccountType } from '../../types';
import { makeAccount, makeMovement } from '../../test/factories';
import { yearInterest } from '../../lib/yearClosing';
import { must } from '../../lib/must';
import { readNear } from '../../test/readNear';
import {
  buildLastYearRows,
  buildRateRows,
  isTaxedAtCredit,
  lastYearTotal,
  namesBeforeCharges,
  showsParentalShare,
  totalAnnualInterest,
} from './interestModel';
import { currentAccountStatus } from './cashModel';
import { accountsMissingDeposits, buildLatentRows, buildPerformanceRows, peaRoom } from './placementModel';
import { buildTaxRows, fiscalCsvRows, flatRate, netTaxRows, progressiveOptionFor, taxTotals } from './taxModel';
import { cryptoThresholdNote, signedPct } from './yieldText';

const today = new Date(2026, 8, 15);
const opening = makeMovement({ id: 'i', date: '2024-01-01', amount: 1000, label: 'Solde initial', tag: 'initial' });
const livret = makeAccount({ id: 'l', ownedAmount: 1000, interestRate: 2, movements: [opening] });
const pea = makeAccount({
  id: 'p',
  name: 'PEA',
  type: AccountType.PEA,
  ownedAmount: 1100,
  totalDeposits: 1000,
  openingDate: '2025-01-01',
  isTaxable: true,
});
const cto = makeAccount({
  id: 'c',
  name: 'CTO',
  type: AccountType.CTO,
  ownedAmount: 1500,
  totalDeposits: 1000,
  isTaxable: true,
});

describe('taux et intérêts', () => {
  it('lignes : comptes rémunérés et non vides seulement, le plus rapporteur en premier', () => {
    const big = makeAccount({ id: 'g', ownedAmount: 5000, interestRate: 2 });
    const rows = buildRateRows([livret, big, makeAccount({ id: 'z', interestRate: 2 }), pea], 2026, fiscal, 0.9, today);
    expect(rows.map(r => r.id)).toEqual(['g', 'l']);
    expect(must(rows[1], 'ligne du livret')).toMatchObject({ rate: 2, annual: 20, base: 1000 });
    expect(totalAnnualInterest(rows)).toBe(120);
    expect(totalAnnualInterest([])).toBe(0);
  });

  it("année passée : au premier trimestre seulement, avec la mention d'un compte supprimé", () => {
    const input = { accounts: [], closedAccounts: [livret], fiscalConfig: fiscal };
    const rows = buildLastYearRows(input, 2026, new Date(2027, 2, 31));
    expect(rows.map(r => r.name)).toEqual(['Livret A (supprimé)']);
    expect(lastYearTotal(rows)).toBe(must(rows[0], 'ligne').amount);
    expect(buildLastYearRows(input, 2026, new Date(2027, 3, 1))).toEqual([]);
    expect(lastYearTotal([])).toBe(0);
  });

  it('année passée : les lignes écrites font le total écrit, au centime', () => {
    // 16,70 € à 2 % : 0,334 € par compte. Trois lignes de 0,33 € font 0,99 €, pas 1 €.
    const accounts = ['x', 'y', 'z'].map(id =>
      makeAccount({ id, interestRate: 2, ownedAmount: 16.7, movements: [{ ...opening, amount: 16.7 }] }),
    );
    const data = { accounts, fiscalConfig: fiscal };
    const rows = buildLastYearRows(data, 2026, new Date(2027, 1, 1));
    expect(rows.map(r => r.amount)).toEqual([0.33, 0.33, 0.33]);
    expect(lastYearTotal(rows)).toBe(0.99);
    expect(yearInterest(data, 2026, new Date(2027, 1, 1)).total).toBe(0.99);
  });

  it('impôt à la source, fonds euros non noté et part des parents', () => {
    expect(isTaxedAtCredit([livret], 2026, fiscal)).toBe(false);
    const taxed = makeAccount({ ...livret, id: 'b', type: AccountType.LIVRET_BANCAIRE });
    expect(isTaxedAtCredit([livret, taxed], 2026, fiscal)).toBe(true);
    expect(isTaxedAtCredit([{ ...taxed, heldAbroad: true }], 2026, fiscal)).toBe(false);
    const av = makeAccount({ name: 'AV', type: AccountType.ASSURANCE_VIE, ownedAmount: 100, interestRate: 2 });
    expect(namesBeforeCharges(buildRateRows([av, livret], 2026, fiscal, 0.9, today))).toEqual(['AV']);
    expect(showsParentalShare(0, [livret])).toBe(false);
    expect(showsParentalShare(0.49, [])).toBe(false);
    expect(showsParentalShare(0.5, [])).toBe(true);
    expect(showsParentalShare(0, [makeAccount({ parentalCapital: 1 })])).toBe(true);
  });
});

describe('compte courant', () => {
  it('solde ancien à vérifier, solde récent accepté, aucun compte courant', () => {
    const current = (checked: string) =>
      makeAccount({ type: AccountType.COMPTE_COURANT, ownedAmount: 50, balanceCheckedAt: checked });
    expect(currentAccountStatus([current('2026-01-01')], today).staleCurrent?.a.ownedAmount).toBe(50);
    expect(currentAccountStatus([current('2026-09-14')], today)).toEqual({ staleCurrent: undefined, hasCash: true });
    expect(currentAccountStatus([livret], today)).toEqual({ staleCurrent: undefined, hasCash: false });
  });
});

describe('placements', () => {
  it('performance : placements non vides seulement', () => {
    const empty = makeAccount({ type: AccountType.CTO });
    expect(buildPerformanceRows([livret, empty, pea], today).map(r => r.account.id)).toEqual(['p']);
  });

  it('plus-values : gain, impôt et net ; versements absents à renseigner', () => {
    const unknown = makeAccount({ id: 'u', type: AccountType.CTO, ownedAmount: 10 });
    const rows = buildLatentRows([cto, unknown], fiscal, 0, today);
    const row = must(rows[0], 'plus-value du CTO');
    expect(rows).toHaveLength(1);
    expect(row.gain).toBe(500);
    expect(row.totalTax).toBe(row.tax.socialCharges + row.tax.incomeTax);
    expect(row.totalTax).toBeGreaterThan(0);
    expect(row.netGain).toBeCloseTo(500 - row.totalTax, 2);
    expect(accountsMissingDeposits([cto, unknown, livret]).map(a => a.id)).toEqual(['u']);
  });

  it('PEA : versements restants, signalés à 10 % du plafond', () => {
    const at = (totalDeposits: number) => peaRoom(makeAccount({ type: AccountType.PEA, totalDeposits }), fiscal);
    expect(at(0)).toEqual({ room: 150000, low: false });
    expect(at(135000)).toEqual({ room: 15000, low: true });
    expect(at(134999)).toEqual({ room: 15001, low: false });
  });
});

describe('retrait des gains', () => {
  const gaining = makeAccount({ ...pea, interestRate: 5, movements: [opening] });
  const rows = buildTaxRows([livret, gaining, cto], fiscal, 2026, 0, today);

  it('comptes à fiscalité différée ; un PEA qui fermerait sort du total net', () => {
    expect(rows.map(r => r.id)).toEqual(['p', 'c']);
    const net = netTaxRows(rows);
    expect(net.map(r => r.id)).toEqual(['c']);
    expect(taxTotals(rows, net)).toMatchObject({ hasClosing: true, hasUnmodeled: false });
    expect(taxTotals([], [])).toEqual({
      gross: 0,
      net: 0,
      hasClosing: false,
      hasUnmodeled: false,
      hasProRata: false,
    });
  });

  it('option au barème : rien sans revenu connu', () => {
    const gains = buildTaxRows(
      [makeAccount({ ...cto, interestRate: 5, movements: [opening] })],
      fiscal,
      2026,
      0,
      today,
    );
    expect(progressiveOptionFor(gains, undefined, fiscal)).toBeFalsy();
    expect(progressiveOptionFor(gains, 0, fiscal)).toBeFalsy();
    expect(progressiveOptionFor(gains, 15000, fiscal)?.securities).toBeTruthy();
  });

  it('CSV : en-tête daté, une ligne par compte, PEA fermé sans montants', () => {
    const [head, first] = fiscalCsvRows(rows, 2026);
    expect(head).toContain('Intérêts bruts acquis 2026 (€)');
    expect(first?.slice(6)).toEqual(['', '', '', 'Ferme le PEA', '2025-01-01']);
    expect(fiscalCsvRows([], 2026)).toHaveLength(1);
  });

  it('taux forfaitaire et mentions', () => {
    expect(flatRate(AccountType.CTO, fiscal, today)).toMatch(/^31,4\u00a0%$/);
    expect(cryptoThresholdNote()).toBe('');
    expect(cryptoThresholdNote('already-past')).toContain('dépassent déjà');
    expect(cryptoThresholdNote('with-this-sale')).toContain('dépasserait');
    expect(signedPct(1.234)).toMatch(/^\+1,23\s%$/);
    expect(signedPct(0)).toMatch(/^0\s%$/);
    expect(signedPct(-1)).toMatch(/^−1\s%$/);
  });
});

// materialScreens.palette.test.ts ne lit que Yield.tsx : les cartes gardent la même exigence.
describe('cartes de « Rendement »', () => {
  const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.tsx'));

  it('aucun texte de moins de 12 px', () => {
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(readNear(`./${f}`, import.meta.url)).not.toMatch(/text-\[(?:\d|1[01])(?:\.\d+)?px\]/);
  });
});
