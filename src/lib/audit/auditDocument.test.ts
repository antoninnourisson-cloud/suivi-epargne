import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../../types';
import { DEMO_DATA } from '../../dev/demoData';
import { formatISODay } from '../dates';
import { migrate } from '../schema';
import { balanceAt } from '../finance/balanceAt';
import fc from 'fast-check';
import { must } from '../must';
import { deleteAccount, isUndoError, linkedTransfer, toggleMovementAdjustment, type CommandState } from '../commands';
import { repairGaps } from '../commands/repair';
import { auditAccounts, auditDocument, type DataGap } from './auditDocument';
import { auditSummary, gapText, noteText } from './auditText';

const mv = (id: string, date: string, amount: number, over: Partial<AccountMovement> = {}): AccountMovement => ({
  id,
  date,
  amount,
  label: 'Versement',
  type: 'IN',
  ...over,
});
const start = (amount: number, over: Partial<AccountMovement> = {}) =>
  mv('depart', '2026-01-05', amount, { label: 'Solde initial', tag: 'initial', ...over });
const account = (
  id: string,
  owned: number,
  movements: AccountMovement[],
  over: Partial<SavingsAccount> = {},
): SavingsAccount => ({
  id,
  name: id,
  institution: 'Banque',
  type: AccountType.LIVRET_A,
  ownedAmount: owned,
  parentalCapital: 0,
  totalAmount: owned + (over.parentalCapital ?? 0),
  movements,
  ...over,
});
const doc = (over: Partial<GlobalAppData>): GlobalAppData => ({ ...migrate({}), ...over });
const kinds = (gaps: DataGap[]) => gaps.map(g => g.kind);
const DAYS = ['2026-01-04', '2026-01-05', '2026-02-10', '2026-03-10', '2026-12-31'];
const balances = (a: SavingsAccount) =>
  DAYS.filter(d => d >= '2026-01-05').map(d => [balanceAt(a, d, 'own'), balanceAt(a, d, 'parental')]);

/** Corrige tout, et vérifie qu'aucun solde, présent ou passé, n'a bougé ; puis annule. */
const repairAll = (state: CommandState) => {
  const gaps = auditAccounts(state).gaps;
  const r = repairGaps(state, { keys: gaps.map(g => g.key) });
  if (!r.ok) return expect.fail(r.error);
  const next: CommandState = { ...state, ...r.next };
  expect(auditAccounts(next).gaps).toEqual([]);
  next.accounts.forEach((a, i) => {
    const before = state.accounts[i];
    expect([a.ownedAmount, a.parentalCapital, a.totalAmount]).toEqual([
      before.ownedAmount,
      before.parentalCapital,
      before.totalAmount,
    ]);
    expect(balances(a)).toEqual(balances(before));
  });
  const back = r.undo(next);
  if (isUndoError(back)) return expect.fail(back.error);
  expect({ ...next, ...back }).toEqual(state);
  return { next, r };
};

describe('auditDocument : rien à signaler', () => {
  it('la démo et les fichiers d’exemple de chaque époque', () => {
    expect(auditDocument(migrate(DEMO_DATA)).gaps).toEqual([]);
    const dir = 'src/lib/__fixtures__';
    const files = readdirSync(dir).filter(f => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files)
      expect(auditDocument(migrate(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')))).gaps, f).toEqual([]);
  });

  it('un fichier vide, un compte sans mouvement, des centimes qui s’additionnent mal à virgule', () => {
    expect(auditDocument(doc({}))).toEqual({ gaps: [], accounts: [] });
    expect(auditSummary({ gaps: [], accounts: [] })).toMatch(/^Aucun compte à vérifier/);
    const tenths = account('Livret A', 0.3, [start(0.1), mv('m2', '2026-02-10', 0.2)]);
    const audit = auditDocument(doc({ accounts: [tenths] }));
    expect(audit.gaps).toEqual([]);
    expect(auditSummary(audit)).toBe("Aucun écart : l'historique de votre compte explique son solde.");
  });

  it('compte à découvert sans aucun mouvement : son solde était déjà là', () => {
    expect(
      auditAccounts({ accounts: [account('Courant', -50, [], { type: AccountType.COMPTE_COURANT })] }),
    ).toMatchObject({ gaps: [], accounts: [{ notes: [{ kind: 'start', amount: -50 }] }] });
  });

  it('« Pas de l’épargne » sur une moitié de virement, ou sur les deux, ne le casse pas', () => {
    const r = linkedTransfer(
      { accounts: [account('Livret A', 500, [start(500)]), account('LDDS', 200, [start(200, { id: 'd2' })])] },
      { sourceId: 'Livret A', destId: 'LDDS', amount: 200, date: '2026-02-10' },
    );
    if (!r.ok) return expect.fail(r.error);
    let { accounts = [] } = r.next;
    for (const id of ['Livret A', 'LDDS']) {
      accounts = toggleMovementAdjustment(
        accounts,
        id,
        accounts.find(a => a.id === id)?.movements.find(m => m.linkId)?.id ?? '',
      );
      expect(accounts.find(a => a.id === id)?.movements.some(m => m.linkId && m.kind === 'adjustment')).toBe(true);
      expect(auditAccounts({ accounts }).gaps).toEqual([]);
    }
  });

  it('un solde de départ jamais noté est dit, sans être un écart, part des parents comprise', () => {
    const old = account('LEP', 7500, [mv('m1', '2026-02-10', 100)], { parentalCapital: 2500 });
    const { gaps, accounts } = auditDocument(doc({ accounts: [old] }));
    expect(gaps).toEqual([]);
    expect(accounts[0].notes).toEqual([{ kind: 'start', amount: 9900 }]);
    expect(noteText(accounts[0].notes[0])).toMatch(
      /^solde de départ jamais noté : 9\s900,00\s€, déduit du solde affiché$/,
    );
  });

  it('compte supprimé avec de l’argent : la moitié qui reste est dite, pas signalée', () => {
    const state: CommandState = {
      accounts: [
        account('Livret A', 500, [start(500)]),
        account('Compte joint', 900, [start(900)], { type: AccountType.COMPTE_COURANT }),
      ],
    };
    const t = linkedTransfer(state, { sourceId: 'Compte joint', destId: 'Livret A', amount: 200, date: '2026-02-10' });
    if (!t.ok) return expect.fail(t.error);
    const d = deleteAccount({ ...state, ...t.next }, { accountId: 'Compte joint', today: '2026-03-10' });
    if (!d.ok) return expect.fail(d.error);
    const { gaps, accounts } = auditAccounts({ ...state, ...d.next });
    expect(gaps).toEqual([]);
    expect(accounts[0].notes).toEqual([{ kind: 'other-gone', count: 1 }]);
    // Recréé plus tard sous le même nom : ce n'est pas l'autre compte de ce virement.
    const again = account('nouveau', 10, [start(10, { id: 'n', date: '2026-04-01' })], {
      name: 'Compte joint',
      type: AccountType.COMPTE_COURANT,
      openingDate: '2019-05-01',
    });
    expect(auditAccounts({ ...state, ...d.next, accounts: [...(d.next.accounts ?? []), again] }).gaps).toEqual([]);
    // Recréé à 0 €, ou nommé comme la fin d'un autre nom : pas lui non plus.
    for (const other of [
      { ...again, ownedAmount: 0, totalAmount: 0, movements: [] },
      { ...again, name: 'oint', movements: [start(10, { id: 'n', date: '2026-01-01' })] },
    ]) {
      expect(auditAccounts({ ...state, ...d.next, accounts: [...(d.next.accounts ?? []), other] }).gaps).toEqual([]);
    }
  });
});

describe('auditDocument : une famille d’écart à la fois, corrigée sans changer un solde', () => {
  it('historique plus petit ou plus grand que le solde : le solde de départ absorbe l’écart', () => {
    for (const [owned, startAfter, amount] of [
      [650.05, 550.05, 50.05],
      [580, 480, -20],
    ] as const) {
      const state = { accounts: [account('Livret A', owned, [start(500), mv('m2', '2026-02-10', 100)])] };
      expect(auditAccounts(state).gaps).toEqual([
        { kind: 'balance', key: 'balance:Livret A:own', accountId: 'Livret A', name: 'Livret A', part: 'own', amount },
      ]);
      expect(repairAll(state).next.accounts[0].movements[0].amount).toBe(startAfter);
    }
  });

  it('écart d’un centime vu, part des parents à part', () => {
    const state = {
      accounts: [
        account('Livret A', 500.01, [start(500), mv('p', '2026-01-05', 300, { kind: 'parental', tag: 'initial' })], {
          parentalCapital: 310,
          totalAmount: 810.01,
        }),
      ],
    };
    expect(auditAccounts(state).gaps).toMatchObject([
      { kind: 'balance', part: 'own', amount: 0.01 },
      { kind: 'balance', part: 'parental', amount: 10 },
    ]);
    repairAll(state);
  });

  it('le départ tombe juste à zéro : sa ligne disparaît', () => {
    const state = { accounts: [account('Livret A', 100, [start(50), mv('m2', '2026-02-10', 100)])] };
    expect(repairAll(state).next.accounts[0].movements.map(m => m.id)).toEqual(['m2']);
  });

  it('une sortie manque : ligne au premier jour, ni retrait ni épargne, soldes passés inchangés', () => {
    const state = { accounts: [account('Livret A', 100, [mv('m2', '2026-02-10', 400), mv('m3', '2026-03-10', 100)])] };
    expect(auditAccounts(state).gaps).toMatchObject([{ kind: 'balance', amount: -400 }]);
    const r = repairGaps(state, { keys: ['balance:Livret A:own'] });
    if (!r.ok) return expect.fail(r.error);
    const [fixed] = r.next.accounts ?? [];
    expect(fixed.movements[0]).toMatchObject({
      date: '2026-02-10',
      amount: 400,
      type: 'OUT',
      kind: 'adjustment',
      label: "Écart avec l'historique",
    });
    expect(auditAccounts({ accounts: [fixed] }).gaps).toEqual([]);
    for (const d of ['2026-02-10', '2026-03-09', '2026-03-10', '2026-12-31'])
      expect(balanceAt(fixed, d, 'own')).toBe(balanceAt(state.accounts[0], d, 'own'));
    const back = r.undo({ ...state, ...r.next });
    expect(isUndoError(back) ? back.error : back.accounts).toEqual(state.accounts);
  });

  it('les deux parts corrigées ensemble gardent le premier jour du compte, même si le solde de départ s’en va', () => {
    const state: CommandState = {
      accounts: [
        account('Livret A', 0, [start(500), mv('p', '2026-01-06', 0.01, { type: 'IN', kind: 'parental' })], {
          parentalCapital: 0,
          totalAmount: 0,
        }),
      ],
    };
    const r = repairGaps(state, { keys: ['balance:Livret A:own', 'balance:Livret A:parental'] });
    if (!r.ok) return expect.fail(r.error);
    const fixed = must(r.next.accounts?.[0], 'compte corrigé');
    expect(fixed.movements.map(m => [m.date, m.type, m.amount])).toEqual([
      ['2026-01-05', 'OUT', 0.01],
      ['2026-01-06', 'IN', 0.01],
    ]);
    for (const d of ['2026-01-05', '2026-01-06'])
      expect(balanceAt(fixed, d, 'parental')).toBe(balanceAt(must(state.accounts[0], 'compte'), d, 'parental'));
  });

  it('tirages au hasard : depuis le premier jour du compte, aucun solde ne bouge, puis « Annuler » rend tout', () => {
    const day = fc.integer({ min: 0, max: 1400 }).map(n => formatISODay(new Date(2023, 0, 1 + n)));
    const move = fc.record({
      date: day,
      amount: fc.integer({ min: 1, max: 300_000 }).map(n => n / 100),
      type: fc.constantFrom<'IN' | 'OUT'>('IN', 'OUT'),
      kind: fc.constantFrom(undefined, 'adjustment' as const, 'valuation' as const, 'parental' as const),
    });
    fc.assert(
      fc.property(
        fc.array(move, { minLength: 1, maxLength: 6 }),
        fc.integer({ min: 0, max: 500_000 }),
        fc.integer({ min: 0, max: 100_000 }),
        fc.constantFrom(undefined, '1998-05-01', '2019-03-01', '2024-06-01'),
        fc.boolean(),
        (moves, own, parental, openingDate, withStart) => {
          const list = moves.map(({ kind, ...m }, i): AccountMovement => ({
            id: `m${i}`,
            label: 'x',
            ...m,
            ...(kind ? { kind } : {}),
          }));
          const a = account('Livret A', own / 100, withStart ? [start(500), ...list] : list, {
            parentalCapital: parental / 100,
            totalAmount: (own + parental) / 100,
            ...(openingDate ? { openingDate } : {}),
          });
          const state: CommandState = { accounts: [a] };
          const gaps = auditAccounts(state).gaps;
          if (gaps.length === 0) return;
          const r = repairGaps(state, { keys: gaps.map(g => g.key) });
          if (!r.ok) return expect.fail(r.error);
          const fixed = r.next.accounts?.[0] ?? a;
          expect(auditDocument({ accounts: [fixed] }).gaps).toEqual([]);
          const first = a.movements.reduce((min, m) => (m.date < min ? m.date : min), a.movements[0].date);
          const days = [
            '2018-12-31',
            '2019-03-01',
            '2020-01-01',
            '2023-05-05',
            '2024-05-31',
            '2024-06-01',
            '2026-01-04',
            '2026-01-05',
            '2026-12-31',
            ...a.movements.map(m => m.date),
          ].filter(d => openingDate || d >= first);
          for (const d of days)
            for (const part of ['own', 'parental'] as const)
              expect([d, part, balanceAt(fixed, d, part)]).toEqual([d, part, balanceAt(a, d, part)]);
          const back = r.undo({ ...state, ...r.next });
          expect(isUndoError(back) ? back.error : back.accounts).toEqual(state.accounts);
        },
      ),
      { numRuns: 1500 },
    );
  });

  const leg = (id: string, type: 'IN' | 'OUT', label: string, over: Partial<AccountMovement> = {}) =>
    mv(id, '2026-02-10', 50, { type, label, linkId: 'v1', ...over });
  const pair = (inLeg: AccountMovement[], outLeg: AccountMovement[], owned: [number, number]): CommandState => ({
    accounts: [
      account('Livret A', owned[0], [start(500), ...outLeg]),
      account('LDDS', owned[1], [start(200, { id: 'depart2' }), ...inLeg]),
    ],
  });
  it('virement à une seule moitié, alors que l’autre compte est toujours là', () => {
    const state = pair([], [leg('a', 'OUT', 'Virement vers LDDS')], [450, 200]);
    const { gaps } = auditAccounts(state);
    expect(gaps).toMatchObject([{ kind: 'transfer', key: 'transfer:v1', name: 'Livret A', legs: 1, amount: 50 }]);
    expect(gapText(gaps[0]).title).toMatch(/^Virement de 50,00\s€ du 10 février 2026 : l'autre moitié manque$/);
    expect(repairAll(state).next.accounts[0].movements[1]).toEqual({
      id: 'a',
      date: '2026-02-10',
      amount: 50,
      type: 'OUT',
      label: 'Virement vers LDDS',
    });
  });
  it('moitiés qui ne concordent pas : montant, date, sens, nature, même compte, trois moitiés', () => {
    const out = leg('a', 'OUT', 'Virement vers LDDS');
    for (const [state, legs] of [
      [pair([leg('b', 'IN', 'Virement', { amount: 40 })], [out], [450, 240]), 2],
      [pair([leg('b', 'IN', 'Virement', { date: '2026-02-11' })], [out], [450, 250]), 2],
      [pair([leg('b', 'OUT', 'Virement')], [out], [450, 150]), 2],
      [pair([leg('b', 'IN', 'Virement', { kind: 'valuation' })], [out], [450, 250]), 2],
      [pair([], [out, leg('b', 'IN', 'Virement')], [500, 200]), 2],
      [pair([leg('b', 'IN', 'Virement'), leg('c', 'IN', 'Virement')], [out], [450, 300]), 3],
    ] as const) {
      expect(auditAccounts(state).gaps).toMatchObject([{ kind: 'transfer', legs }]);
      repairAll(state);
    }
  });
  it('moitié sur un compte supprimé : séparée des deux côtés, puis rendue par « Annuler »', () => {
    const state = pair([], [leg('a', 'OUT', 'Virement vers LDDS')], [450, 200]);
    const closed = {
      ...account('Ancien livret', 0, [
        leg('b', 'IN', 'Virement', { amount: 45 }),
        mv('z', '2026-03-10', 45, { type: 'OUT', kind: 'adjustment' }),
      ]),
    };
    const { next } = repairAll({ accounts: [state.accounts[0]], closedAccounts: [closed] });
    expect(next.closedAccounts?.[0].movements.some(m => m.linkId)).toBe(false);
  });

  it('mouvements rattachés à une paie disparue', () => {
    const state: CommandState = {
      accounts: [
        account('Livret A', 700, [
          start(500),
          mv('m2', '2026-02-10', 120, { payId: 'p-perdue' }),
          mv('m3', '2026-02-10', 80, { payId: 'p-perdue' }),
        ]),
      ],
      pays: [],
    };
    const { gaps } = auditAccounts(state);
    expect(gaps).toMatchObject([{ kind: 'pay', payId: 'p-perdue', count: 2 }]);
    expect(gapText(gaps[0]).title).toBe("2 mouvements rattachés à une paie qui n'existe plus");
    repairAll(state);
  });

  it('versements cumulés plus petits que les versements notés', () => {
    const av = account(
      'Assurance vie',
      1300,
      [start(1000), mv('m2', '2026-02-10', 200), mv('m3', '2026-03-10', 100, { kind: 'valuation' })],
      { type: AccountType.ASSURANCE_VIE, totalDeposits: 150 },
    );
    const state = { accounts: [av] };
    expect(auditAccounts(state).gaps).toMatchObject([{ kind: 'deposits', total: 150, noted: 200 }]);
    expect(repairAll(state).next.accounts[0].totalDeposits).toBe(200);
    expect(auditAccounts({ accounts: [{ ...av, totalDeposits: 1200 }] }).gaps).toEqual([]);
  });

  it('dates et montants illisibles : nommés, à corriger dans leur écran, jamais devinés', () => {
    const raw = migrate({
      subscriptions: [
        { id: 's1', name: 'Salle', amount: 30, frequency: 'monthly', anchorDate: '05/01/2026', active: true },
        { id: 's2', name: 'Presse', amount: 'gratuit', frequency: 'monthly', anchorDate: '2026-01-05', active: true },
      ],
      donations: [{ id: 'd1', date: 'hier', amount: 40, organization: 'Asso', rate: 66 }],
    });
    const { gaps } = auditDocument(raw);
    expect(gaps.map(g => gapText(g).title)).toEqual([
      'Abonnement « Salle » : date illisible',
      'Abonnement « Presse » : montant illisible',
      'Don « Asso » : date illisible',
    ]);
    expect(gaps.every(g => gapText(g).action === undefined)).toBe(true);
    expect(auditAccounts({ accounts: [account('Livret A', 100, [mv('m', '2026-13-45', 100)])] }).gaps).toMatchObject([
      { kind: 'unreadable', where: 'account', what: 'date' },
    ]);
    expect(repairGaps({ accounts: [] }, { keys: gaps.map(g => g.key) })).toMatchObject({
      ok: false,
      code: 'nothing-to-do',
    });
  });

  it('plusieurs familles à la fois : tout se corrige en un geste, et s’annule en un geste', () => {
    const state: CommandState = {
      accounts: [
        account('Livret A', 900, [
          start(500),
          mv('a', '2026-02-10', 50, { type: 'OUT', linkId: 'v1', label: 'Virement vers PEA' }),
          mv('m2', '2026-02-10', 120, { payId: 'x' }),
        ]),
        account('PEA', 300, [start(100, { id: 'depart2' }), mv('m4', '2026-03-10', 200)], {
          type: AccountType.PEA,
          totalDeposits: 20,
        }),
      ],
      pays: [],
    };
    expect(kinds(auditAccounts(state).gaps).sort()).toEqual(['balance', 'deposits', 'pay', 'transfer']);
    const { r } = repairAll(state);
    expect(r.message).toBe("4 écarts corrigés, vos soldes n'ont pas bougé");
  });
});

describe('repairGaps : annulation après d’autres gestes', () => {
  const state: CommandState = {
    accounts: [
      account('Livret A', 650, [start(500), mv('m2', '2026-02-10', 100)]),
      account('LDDS', 10, [start(10, { id: 'd2' })]),
    ],
  };
  const repaired = () => {
    const r = repairGaps(state, { keys: ['balance:Livret A:own'] });
    if (!r.ok) return expect.fail(r.error);
    return { r, now: { ...state, ...r.next } as CommandState };
  };
  it('garde un mouvement ajouté et un nom changé depuis', () => {
    const { r, now } = repaired();
    const later: CommandState = {
      accounts: now.accounts.map(a =>
        a.id === 'LDDS'
          ? a
          : {
              ...a,
              name: 'Livret bleu',
              ownedAmount: 660,
              totalAmount: 660,
              movements: [...a.movements, mv('m9', '2026-03-10', 10)],
            },
      ),
    };
    const back = r.undo(later);
    if (isUndoError(back)) return expect.fail(back.error);
    expect(back.accounts?.[0]).toMatchObject({ name: 'Livret bleu', ownedAmount: 660 });
    expect(back.accounts?.[0].movements.map(m => [m.id, m.amount])).toEqual([
      ['depart', 500],
      ['m2', 100],
      ['m9', 10],
    ]);
  });
  it('refuse, avec la raison, si la ligne corrigée a changé ou si le compte a disparu', () => {
    const { r, now } = repaired();
    const touched = {
      accounts: now.accounts.map(a => ({
        ...a,
        movements: a.movements.map(m => (m.id === 'depart' ? { ...m, amount: 1 } : m)),
      })),
    };
    expect(r.undo(touched)).toMatchObject({
      ok: false,
      error: expect.stringContaining('« Livret A » a changé depuis'),
    });
    expect(r.undo({ accounts: [now.accounts[1]] })).toMatchObject({
      ok: false,
      error: expect.stringContaining('« Livret A » a été supprimé depuis'),
    });
  });
  it('un écart déjà disparu n’est pas corrigé une seconde fois', () => {
    const { now } = repaired();
    expect(repairGaps(now, { keys: ['balance:Livret A:own'] })).toMatchObject({ ok: false, code: 'nothing-to-do' });
  });
});
