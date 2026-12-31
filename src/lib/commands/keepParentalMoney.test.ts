// « Garder cet argent » : la part des parents devient la vôtre. Rien ne bouge à la banque (total,
// intérêts, versements cumulés), rien ne compte comme épargné ou gagné, les rappels s'arrêtent, et
// l'annulation remet tout, ou refuse en disant pourquoi.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../../types';
import { emptyData } from '../schema';
import {
  computeAccruedInterest,
  computeCreditedParentalInterest,
  computePeeAvailability,
  isSavingsFlow,
} from '../finance';
import { buildAgenda, computeYearReview } from '../agenda';
import { accountPerformance } from '../performance';
import { buildYearClosing, movementsCsvRows } from '../yearClosing';
import { buildYearInReview } from '../yearReview';
import { curveMarks } from '../curveStory';
import { reviewMovements } from '../statementImport';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { applyPatch } from './testHelpers';
import {
  type CommandState,
  deleteMovement,
  keepParentalMoney,
  recordRestitution,
  renameMovement,
  toggleMovementAdjustment,
  undoRestitution,
} from './index';

const TODAY = '2026-12-30';
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const accounts = (): SavingsAccount[] => [
  {
    id: 'la',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 5200.33,
    ownedAmount: 2200.21,
    parentalCapital: 3000.12,
    interestRate: 2.4,
    movements: [
      { id: 'd', date: '2026-01-02', amount: 2000.21, label: 'Solde initial', type: 'IN', tag: 'initial' },
      {
        id: 'p',
        date: '2026-01-02',
        amount: 3000.12,
        label: 'Part des parents',
        type: 'IN',
        kind: 'parental',
        tag: 'initial',
      },
      { id: 'v', date: '2026-12-03', amount: 200, label: 'Versement', type: 'IN' },
    ],
  },
  {
    id: 'av',
    name: 'Assurance vie',
    institution: 'A',
    type: AccountType.ASSURANCE_VIE,
    totalAmount: 4300,
    ownedAmount: 3300,
    parentalCapital: 1000,
    totalDeposits: 4000,
    interestRate: 2.6,
    movements: [
      { id: 'd2', date: '2026-01-02', amount: 3000, label: 'Solde initial', type: 'IN', tag: 'initial' },
      {
        id: 'p2',
        date: '2026-01-02',
        amount: 1000,
        label: 'Part des parents',
        type: 'IN',
        kind: 'parental',
        tag: 'initial',
      },
      { id: 'g', date: '2026-06-30', amount: 300, label: 'Valeur', type: 'IN', kind: 'valuation' },
    ],
  },
  {
    id: 'lep',
    name: 'LEP',
    institution: 'B',
    type: AccountType.LEP,
    totalAmount: 7500,
    ownedAmount: 7500,
    parentalCapital: 0,
    interestRate: 3.5,
    movements: [],
  },
];
const initial = (): CommandState => ({ accounts: accounts(), parentalRestitution: { plannedDate: '2027-01-01' } });
const keep = (s: CommandState, today = TODAY) => {
  const r = ok(keepParentalMoney(s, { today, fiscal: DEFAULT_FISCAL_CONFIG }));
  return { r, s: applyPatch(s, r.next) };
};
const doc = (s: CommandState): GlobalAppData => ({
  ...emptyData(),
  accounts: s.accounts,
  parentalRestitution: s.parentalRestitution,
});

describe("garder l'argent des parents", () => {
  it('leur part devient la vôtre au centime ; total, versements cumulés et autres comptes ne bougent pas', () => {
    const s0 = initial();
    const { r, s } = keep(s0);
    expect(s.accounts.map(a => [a.ownedAmount, a.parentalCapital, a.totalAmount, a.totalDeposits])).toEqual([
      [5200.33, 0, 5200.33, undefined],
      [4300, 0, 4300, 4000],
      [7500, 0, 7500, undefined],
    ]);
    expect(s.accounts[2]).toBe(s0.accounts[2]);
    expect(r.message).toMatch(/^4\s000,12\s€ de vos parents sont maintenant à vous$/);
    expect(s.parentalRestitution).toMatchObject({
      plannedDate: '2027-01-01',
      done: {
        kept: true,
        date: TODAY,
        accounts: [
          { accountId: 'la', name: 'Livret A', amount: 3000.12 },
          { accountId: 'av', name: 'Assurance vie', amount: 1000 },
        ],
      },
    });
    expect(s0).toEqual(initial());
  });

  it('aucun intérêt perdu ni gagné, quel que soit le jour ; leur capital, lui, cesse de rapporter', () => {
    for (const today of ['2026-05-10', '2026-06-01', '2026-10-16', '2026-12-30', '2026-12-31']) {
      const s0 = initial();
      s0.accounts[0].movements = s0.accounts[0].movements.filter(m => m.id !== 'v');
      s0.accounts[0].ownedAmount = 2000.21;
      s0.accounts[0].totalAmount = 5000.33;
      const { s } = keep(s0, today);
      for (const at of [new Date(2026, 11, 31), new Date(2027, 0, 1)])
        for (const i of [0, 1]) {
          expect(computeAccruedInterest(s.accounts[i], 2026, at), `${today} ${s.accounts[i].name}`).toBeCloseTo(
            computeAccruedInterest(s0.accounts[i], 2026, at),
            8,
          );
        }
      expect(computeAccruedInterest(s.accounts[0], 2027, new Date(2028, 0, 1))).toBeCloseTo(5000.33 * 0.024, 6);
      expect(computeCreditedParentalInterest(s.accounts, 2027, DEFAULT_FISCAL_CONFIG).parental).toBe(0);
    }
  });

  it('ouverture connue : la même chose, sans solde inventé', () => {
    const s0 = initial();
    s0.accounts[0] = { ...s0.accounts[0], openingDate: '2020-01-01' };
    const { s } = keep(s0);
    expect(computeAccruedInterest(s.accounts[0], 2026, new Date(2027, 0, 1))).toBeCloseTo(
      computeAccruedInterest(s0.accounts[0], 2026, new Date(2027, 0, 1)),
      8,
    );
  });

  it('ni épargne du mois, ni gain, ni écart inexpliqué dans le bilan', () => {
    const s0 = initial();
    const { s } = keep(s0);
    const lines = s.accounts.flatMap(a => a.movements.filter(m => m.tag === 'kept'));
    expect(lines).toHaveLength(4);
    expect(lines.some(m => isSavingsFlow(m))).toBe(false);
    const at = new Date(2026, 11, 31, 12);
    const [perfBefore, perfAfter] = [s0, s].map(x => accountPerformance(x.accounts[1], at)!);
    expect(perfAfter.gain).toBe(perfBefore.gain);
    expect(perfAfter.periodReturn).toBeCloseTo(perfBefore.periodReturn!, 8);
    // Sans variation de valeur, garder cet argent ne se fait pas passer pour une mesure.
    expect(accountPerformance(s.accounts[0], at)!.measured).toBe(false);
    const history = [
      { id: 'h', date: '2026-01-31', totalAmount: 9000.33, ownedAmount: 5000.21, parentalCapital: 4000.12 },
    ] as unknown as GlobalAppData['history'];
    const gaps = [s0, s].map(x => computeYearReview({ ...doc(x), history }, 2026, at));
    expect(gaps[1].saved).toBe(gaps[0].saved);
    expect(gaps[1].unexplainedGap! - gaps[0].unexplainedGap!).toBeCloseTo(0, 6);
    expect(gaps[1].restitution).toEqual({ date: TODAY, amount: 4000.12, kept: true });
  });

  it("PEE : cet argent n'est pas un versement du jour", () => {
    const pee: SavingsAccount = {
      ...accounts()[2],
      id: 'pee',
      type: AccountType.PEE,
      totalAmount: 1500,
      ownedAmount: 1000,
      parentalCapital: 500,
      openingDate: '2015-01-01',
      movements: [
        { id: 'x', date: '2018-01-10', amount: 1000, label: 'Versement', type: 'IN' },
        { id: 'y', date: '2018-01-10', amount: 500, label: 'Part des parents', type: 'IN', kind: 'parental' },
      ],
    };
    const { s } = keep({ accounts: [pee], pays: undefined, parentalRestitution: undefined });
    expect(computePeeAvailability(s.accounts[0], DEFAULT_FISCAL_CONFIG, new Date(2026, 11, 31)).available).toBe(1500);
  });

  it('plus aucun rappel ni étape de restitution ; le bilan et la courbe le racontent', () => {
    const { s } = keep(initial());
    const at = new Date(2027, 0, 3, 9);
    expect(buildAgenda(doc(initial()), new Date(2026, 11, 30, 9)).events.some(e => e.kind === 'restitution')).toBe(
      true,
    );
    expect(buildAgenda(doc(s), new Date(2026, 11, 30, 9)).events.some(e => e.kind === 'restitution')).toBe(false);
    expect(buildYearClosing(doc(initial()), 2026, at).steps.some(x => x.id === 'restitution')).toBe(true);
    expect(buildYearClosing(doc(s), 2026, at).steps.some(x => x.id === 'restitution')).toBe(false);
    const page = buildYearInReview(doc(s), 2026, at).pages.find(p => p.id === 'restitution')!;
    expect(page.label).toBe('Argent gardé');
    expect(page.text).toBe("Vos parents vous ont laissé leur capital le 30 décembre 2026. La suite s'écrit en solo.");
    const marks = curveMarks(
      [
        { id: 'a', date: '2026-11-30' },
        { id: 'b', date: '2026-12-30' },
      ] as unknown as GlobalAppData['history'],
      doc(s),
    );
    expect(marks.flatMap(m => m.texts).join(' ')).toMatch(/Vos parents vous laissent leur capital \(4\s000\s€\)/);
    expect(
      movementsCsvRows(s).filter(row => row.some(c => String(c).startsWith('Argent des parents gardé'))),
    ).toHaveLength(4);
  });

  it('un relevé de la banque ne prend pas ces lignes pour des opérations déjà saisies', () => {
    const { s } = keep(initial());
    const [line] = reviewMovements(
      { movements: [{ date: TODAY, amount: 1000, type: 'IN', label: 'Argent de vos parents, gardé' }] } as Parameters<
        typeof reviewMovements
      >[0],
      s.accounts[1],
      '2026-12-31',
    );
    expect(line.status).toBe('new');
  });

  it("les deux lignes ne se suppriment, ne se renomment et ne changent de nature qu'ensemble, depuis Part parentale", () => {
    const { s } = keep(initial());
    for (const m of s.accounts[0].movements.filter(x => x.tag === 'kept')) {
      expect(deleteMovement(s, { accountId: 'la', movementId: m.id })).toMatchObject({
        ok: false,
        code: 'forbidden',
        error: "L'argent gardé s'annule depuis Part parentale.",
      });
      expect(renameMovement(s.accounts, 'la', m.id, 'Autre')).toBe(s.accounts);
      expect(toggleMovementAdjustment(s.accounts, 'la', m.id)[0]).toBe(s.accounts[0]);
    }
  });

  it('refus : rien à garder, déjà fait, déjà rendu', () => {
    const { s } = keep(initial());
    expect(keepParentalMoney(s, { today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG })).toMatchObject({
      ok: false,
      code: 'already-done',
      error: 'Cet argent est déjà le vôtre (depuis le 30/12/2026).',
    });
    expect(recordRestitution(s, { date: TODAY, today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG })).toMatchObject({
      ok: false,
      code: 'already-done',
    });
    const given = applyPatch(
      initial(),
      ok(recordRestitution(initial(), { date: TODAY, today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG })).next,
    );
    expect(keepParentalMoney(given, { today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG })).toMatchObject({
      ok: false,
      code: 'already-done',
      error: 'La restitution est déjà enregistrée (le 30/12/2026).',
    });
    expect(
      keepParentalMoney(
        { accounts: [accounts()[2]], pays: undefined, parentalRestitution: undefined },
        { today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG },
      ),
    ).toMatchObject({ ok: false, code: 'nothing-to-do' });
    expect(keepParentalMoney(initial(), { today: '', fiscal: DEFAULT_FISCAL_CONFIG })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
  });
});

describe('annuler « garder cet argent »', () => {
  it("tout de suite ou plus tard : comptes et relevé d'avant, à l'identique", () => {
    const { r, s } = keep(initial());
    expect(applyPatch(s, r.undo(s))).toEqual(initial());
    const later = ok(undoRestitution(s));
    expect(applyPatch(s, later.next)).toEqual(initial());
    // « Rétablir » le rejoue.
    const back = applyPatch(s, later.next);
    expect(applyPatch(back, later.undo(back))).toEqual(s);
  });

  it('argent dépensé depuis : refus avec la raison, rien ne bouge', () => {
    const { r, s } = keep(initial());
    const spend: AccountMovement = { id: 'r', date: TODAY, amount: 2500, label: 'Retrait', type: 'OUT' };
    const spent: CommandState = {
      ...s,
      accounts: s.accounts.map(a =>
        a.id !== 'la' ? a : { ...a, ownedAmount: 2700.33, totalAmount: 2700.33, movements: [...a.movements, spend] },
      ),
    };
    const why = expect.stringMatching(/^Annulation impossible : il ne reste plus 3\s000,12\s€ à vous sur Livret A\.$/);
    expect(r.undo(spent)).toMatchObject({ ok: false, error: why });
    expect(undoRestitution(spent)).toMatchObject({ ok: false, code: 'forbidden', error: why });
  });

  it("compte supprimé depuis : jamais à moitié, que l'argent ait été gardé ou rendu", () => {
    const given = applyPatch(
      initial(),
      ok(recordRestitution(initial(), { date: TODAY, today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG })).next,
    );
    for (const s of [keep(initial()).s, given]) {
      const without = { ...s, accounts: s.accounts.filter(a => a.id !== 'av') };
      expect(undoRestitution(without)).toMatchObject({
        ok: false,
        code: 'forbidden',
        error: expect.stringMatching(/Assurance vie, ou sa ligne du 30\/12\/2026, n'est plus dans l'app/),
      });
    }
  });

  it('propriété : total exact, puis retour exact, pour tous les montants', () => {
    const cents = fc.integer({ min: 0, max: 5_000_000 });
    fc.assert(
      fc.property(fc.array(fc.tuple(cents, cents), { minLength: 1, maxLength: 5 }), rows => {
        const s0: CommandState = {
          pays: undefined,
          parentalRestitution: undefined,
          accounts: rows.map(([mine, theirs], i) => ({
            id: `a${i}`,
            name: `Compte ${i}`,
            institution: 'B',
            type: AccountType.LIVRET_A,
            ownedAmount: mine / 100,
            parentalCapital: theirs / 100,
            totalAmount: (mine + theirs) / 100,
            movements: [],
          })),
        };
        const r = keepParentalMoney(s0, { today: TODAY, fiscal: DEFAULT_FISCAL_CONFIG });
        if (!r.ok) return rows.every(([, theirs]) => theirs === 0);
        const s1 = applyPatch(s0, r.next);
        expect(s1.accounts.map(a => Math.round(a.ownedAmount * 100))).toEqual(
          rows.map(([mine, theirs]) => mine + theirs),
        );
        expect(
          s1.accounts.every((a, i) => a.parentalCapital === 0 && a.totalAmount === s0.accounts[i].totalAmount),
        ).toBe(true);
        expect(applyPatch(s1, r.undo(s1)).accounts).toEqual(s0.accounts);
        return true;
      }),
      { numRuns: 150 },
    );
  });
});
