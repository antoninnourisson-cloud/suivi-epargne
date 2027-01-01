// Versements cumulés d'un placement : supprimer un mouvement rend exactement l'effet qu'il avait eu
// (AUDIT-FIN-12). Un retrait emporte une part des gains : rendre son montant entier gonflerait les
// versements, donc sous-estimerait la plus-value et l'impôt.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type AccountMovement, type SavingsAccount } from '../types';
import { applyMovement, depositsEffect, findCancellingGroups } from './accountOps';
import {
  deleteMovement,
  isUndoError,
  linkedTransfer,
  planMovementDeletion,
  quickAdd,
  removeCancellingMovements,
  saveAccount,
  toggleMovementAdjustment,
  updateBalances,
  type CommandState,
} from './commands';
import { applyPatch } from './commands/testHelpers';
import { computeWithdrawalTax } from './finance';
import { migrate } from './schema';

const DAY = '2026-12-30';
const pea = (value: number, deposits: number | undefined, over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'pea',
  name: 'PEA',
  type: AccountType.PEA,
  institution: 'B',
  totalAmount: value,
  ownedAmount: value,
  parentalCapital: 0,
  ...(deposits !== undefined ? { totalDeposits: deposits } : {}),
  movements: [],
  ...over,
});
const mv = (over: Partial<AccountMovement>): AccountMovement => ({
  id: 'm',
  date: '2026-09-01',
  amount: 100,
  label: 'x',
  type: 'IN',
  ...over,
});
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const only = (s: CommandState) => s.accounts.find(a => a.id === 'pea')!;
const add = (s: CommandState, id: string, amount: number, date = DAY): CommandState =>
  applyPatch(
    s,
    ok(
      quickAdd(s, { accountId: 'pea', amount: Math.abs(amount), type: amount > 0 ? 'IN' : 'OUT', label: id, date, id }),
    ).next,
  );
const remove = (s: CommandState, movementId: string, accountId = 'pea'): CommandState =>
  applyPatch(s, ok(deleteMovement(s, { accountId, movementId })).next);
/** Le même mouvement tel que l'enregistrait l'app avant la note (29 décembre 2026). */
const unnoted = (s: CommandState): CommandState => ({
  ...s,
  accounts: s.accounts.map(a => ({ ...a, movements: a.movements.map(({ depositsDelta: _noted, ...m }) => m) })),
});

describe('supprimer un retrait rend les versements cumulés d’avant (AUDIT-FIN-12)', () => {
  it.each([
    ['avec des gains', 10000, 8000, 1000, 7200, -800],
    ['en perte', 10000, 12000, 1000, 10800, -1200],
    ['retrait total', 10000, 8000, 10000, 0, -8000],
    ['sans gain ni perte', 10000, 10000, 1000, 9000, -1000],
    ['aux centimes', 1234.56, 1000.01, 100.1, 918.93, -81.08],
  ])('%s', (_case, value, deposits, out, between, noted) => {
    const s0: CommandState = { accounts: [pea(value, deposits)] };
    const s1 = add(s0, 'r', -out);
    expect(only(s1).totalDeposits).toBe(between);
    expect(only(s1).movements[0].depositsDelta).toBe(noted);
    expect(remove(s1, 'r')).toEqual(s0);
  });

  it('un versement fait entre-temps reste, au montant près', () => {
    const s = remove(add(add({ accounts: [pea(10000, 8000)] }, 'r', -1000), 'v', 1000), 'r');
    expect(only(s)).toMatchObject({ totalAmount: 11000, totalDeposits: 9000 });
  });

  it('virement vers un livret : supprimé depuis l’une ou l’autre moitié, tout revient ; « Annuler » le remet', () => {
    const livret: SavingsAccount = { ...pea(100, undefined), id: 'la', name: 'Livret A', type: AccountType.LIVRET_A };
    const s0: CommandState = { accounts: [pea(10000, 8000), livret] };
    const s1 = applyPatch(s0, ok(linkedTransfer(s0, { sourceId: 'pea', destId: 'la', amount: 5000, date: DAY })).next);
    expect(only(s1)).toMatchObject({ totalAmount: 5000, totalDeposits: 4000 });
    for (const a of s1.accounts) {
      const r = ok(deleteMovement(s1, { accountId: a.id, movementId: a.movements[0].id }));
      const s2 = applyPatch(s1, r.next);
      expect(s2).toEqual(s0);
      const undone = r.undo(s2);
      if (isUndoError(undone)) throw new Error(undone.error);
      expect(applyPatch(s2, undone)).toEqual(s1);
    }
  });

  it('assurance vie de plus de 8 ans : l’impôt annoncé redevient celui d’avant', () => {
    const av = pea(40000, 20000, { type: AccountType.ASSURANCE_VIE, openingDate: '2010-01-01' });
    const tax = (s: CommandState) => {
      const w = computeWithdrawalTax(only(s), only(s).totalAmount, DEFAULT_FISCAL_CONFIG, new Date(2026, 11, 30));
      return w.socialCharges + w.incomeTax;
    };
    const s0: CommandState = { accounts: [av] };
    const s1 = add(s0, 'r', -20000);
    expect(only(s1).totalDeposits).toBe(10000);
    expect(tax(remove(s1, 'r'))).toBe(tax(s0));
  });

  it('pour tout montant, toute valeur et tous versements : exactement le chiffre d’avant', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50_000_000 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (valueCents, depositCents, part) => {
          const a = pea(valueCents / 100, depositCents / 100);
          const out = mv({ type: 'OUT', amount: Math.max(1, Math.round(valueCents * part)) / 100 });
          const after = applyMovement(a, out, 1, { trackDeposits: true });
          expect(applyMovement(after, after.movements[0], -1, { trackDeposits: true })).toEqual(a);
        },
      ),
      { numRuns: 2000 },
    );
  });
});

describe('retraits d’avant la note : leur part se retrouve en remontant ce qui a suivi', () => {
  it.each([
    ['dernier mouvement', 10000, 8000, 1000, null, 8000],
    ['dernier mouvement, en perte', 10000, 12000, 1000, null, 12000],
    ['suivi d’un cours en hausse', 10000, 8000, 1000, mv({ id: 'c', amount: 2000, kind: 'valuation' }), 8000],
    ['suivi d’un versement', 10000, 8000, 9500, mv({ id: 'v', amount: 5000 }), 13000],
    ['suivi d’un autre retrait', 10000, 8000, 1000, mv({ id: 'o', amount: 500, type: 'OUT' }), 7600],
    ['suivi d’un apport des parents', 10000, 8000, 1000, mv({ id: 'p', amount: 3000, kind: 'parental' }), 8000],
  ])('%s', (_case, value, deposits, out, then, expected) => {
    let a = applyMovement(pea(value, deposits), mv({ id: 'r', type: 'OUT', amount: out }), 1, { trackDeposits: true });
    if (then) a = applyMovement(a, then, 1, { trackDeposits: true });
    const s = unnoted({ accounts: [a] });
    expect(only(remove(s, 'r')).totalDeposits).toBeCloseTo(expected, 1);
  });

  it('nettoyer un aller-retour ancien, malgré un cours passé depuis', () => {
    const up = {
      id: 'c',
      date: '2026-10-09',
      amount: 2000,
      label: 'Valorisation',
      type: 'IN',
      kind: 'valuation',
    } as const;
    const moved = add(add({ accounts: [pea(10000, 8000)] }, 'plus', 1000, '2026-10-05'), 'moins', -1000, '2026-10-05');
    const s = unnoted({ accounts: [applyMovement(only(moved), up, 1, { trackDeposits: true })] });
    const cleaned = applyPatch(s, ok(removeCancellingMovements(s, findCancellingGroups(s.accounts))).next);
    expect(only(cleaned)).toMatchObject({ totalAmount: 12000, totalDeposits: 8000 });
  });

  it('compte vidé par ce retrait : versements inconnus, annoncés, et rendus par « Annuler »', () => {
    const s0 = unnoted(add({ accounts: [pea(10000, 8000)] }, 'r', -10000));
    expect(planMovementDeletion(s0.accounts, 'pea', 'r')).toMatchObject({ ok: true, depositsLost: 'PEA' });
    const r = ok(deleteMovement(s0, { accountId: 'pea', movementId: 'r' }));
    const s1 = applyPatch(s0, r.next);
    expect(only(s1)).toMatchObject({ totalAmount: 10000 });
    expect(only(s1).totalDeposits).toBeUndefined();
    const undone = r.undo(s1);
    if (isUndoError(undone)) throw new Error(undone.error);
    expect(only(applyPatch(s1, undone))).toEqual(only(s0));
    // Vidé ensuite par un autre ancien retrait : introuvable aussi.
    const twice = unnoted(add(add({ accounts: [pea(10000, 8000)] }, 'a', -1000), 'b', -9000));
    expect(planMovementDeletion(twice.accounts, 'pea', 'a')).toMatchObject({ depositsLost: 'PEA' });
  });

  it('retrait noté : rien n’est perdu, rien n’est annoncé', () => {
    const s = add({ accounts: [pea(10000, 8000)] }, 'r', -10000);
    expect(planMovementDeletion(s.accounts, 'pea', 'r')).not.toHaveProperty('depositsLost');
  });

  it('la note l’emporte sur la formule quand les versements ont été corrigés depuis', () => {
    const s = add({ accounts: [pea(10000, 10000)] }, 'r', -1000);
    const corrected: CommandState = { accounts: [{ ...only(s), totalDeposits: 8900 }] };
    expect(only(remove(corrected, 'r')).totalDeposits).toBe(9900);
    expect(depositsEffect(only(unnoted(corrected)), only(unnoted(corrected)).movements[0])).toBe(-988.89);
  });
});

describe('nature changée après coup : l’effet sur les versements suit le mouvement', () => {
  it('versement marqué « Pas de l’épargne » puis supprimé', () => {
    const s0: CommandState = { accounts: [pea(9000, 8000)] };
    const s1 = add(s0, 'v', 1000);
    const marked: CommandState = { accounts: toggleMovementAdjustment(s1.accounts, 'pea', 'v') };
    expect(only(marked)).toMatchObject({
      totalDeposits: 9000,
      movements: [{ kind: 'adjustment', depositsDelta: 1000 }],
    });
    expect(only(remove(marked, 'v')).totalDeposits).toBe(8000);
    // Marquer puis démarquer rend le mouvement d'origine, sans champ en trop.
    expect(toggleMovementAdjustment(marked.accounts, 'pea', 'v')).toEqual(s1.accounts);
  });

  it('ancien retrait total marqué « Pas de l’épargne » : son effet reste introuvable, et c’est annoncé', () => {
    const s0 = unnoted(add({ accounts: [pea(10000, 8000)] }, 'r', -10000));
    const marked = toggleMovementAdjustment(s0.accounts, 'pea', 'r');
    expect(marked[0].movements[0]).toMatchObject({ kind: 'adjustment', depositsDelta: null });
    expect(planMovementDeletion(marked, 'pea', 'r')).toMatchObject({ depositsLost: 'PEA' });
    expect(only(remove({ accounts: marked }, 'r'))).toMatchObject({ totalAmount: 10000, totalDeposits: undefined });
    expect(migrate({ accounts: marked }).accounts[0].movements[0].depositsDelta).toBeNull();
    expect(toggleMovementAdjustment(marked, 'pea', 'r')).toEqual(s0.accounts);
  });

  it('intérêts comptés comme épargne puis supprimés : ils n’avaient jamais augmenté les versements', () => {
    const a = applyMovement(pea(4300, 4000), mv({ id: 'i', kind: 'adjustment', tag: 'interest' }), 1, {
      trackDeposits: true,
    });
    expect(a.totalDeposits).toBe(4000);
    const counted: CommandState = { accounts: toggleMovementAdjustment([a], 'pea', 'i') };
    expect(only(remove(counted, 'i'))).toMatchObject({ totalAmount: 4300, totalDeposits: 4000 });
  });
});

describe('dans n’importe quel ordre, même en passant par 0 €', () => {
  it('versement supprimé avant le retrait qui l’a suivi : les 2 000 € de départ reviennent', () => {
    const s0: CommandState = { accounts: [pea(10000, 2000)] };
    const s2 = add(add(s0, 'v', 3000), 'r', -8000);
    expect(only(s2).totalDeposits).toBe(1923.08);
    const s3 = remove(s2, 'v');
    // Les 3 000 € n'ont jamais été là : le retrait a emporté les 2 000 € versés, pas 3 076,92 €.
    expect(only(s3)).toMatchObject({
      totalAmount: 2000,
      totalDeposits: 0,
      movements: [{ id: 'r', depositsDelta: -2000 }],
    });
    expect(remove(s3, 'r')).toEqual(s0);
    expect(remove(remove(s2, 'r'), 'v')).toEqual(s0);
  });

  it('« Annuler » dans cet ordre, puis annuler cette annulation après un autre versement', () => {
    const s0: CommandState = { accounts: [pea(10000, 2000)] };
    const deposit = ok(quickAdd(s0, { accountId: 'pea', amount: 3000, type: 'IN', label: 'v', date: DAY, id: 'v' }));
    const s1 = applyPatch(s0, deposit.next);
    const withdrawal = ok(
      quickAdd(s1, { accountId: 'pea', amount: 8000, type: 'OUT', label: 'r', date: DAY, id: 'r' }),
    );
    const s2 = applyPatch(s1, withdrawal.next);
    const undo = (s: CommandState, r: { undo: (c: CommandState) => ReturnType<typeof deposit.undo> }) => {
      const patch = r.undo(s);
      if (isUndoError(patch)) throw new Error(patch.error);
      return applyPatch(s, patch);
    };
    expect(only(undo(undo(s2, deposit), withdrawal))).toMatchObject({
      totalAmount: 10000,
      totalDeposits: 2000,
      movements: [],
    });
    // Suppression annulée alors qu'un versement de 100 € est venu depuis : tout reste d'aplomb.
    const deleted = ok(deleteMovement(s2, { accountId: 'pea', movementId: 'v' }));
    const back = undo(add(applyPatch(s2, deleted.next), 'plus', 100), deleted);
    expect(only(back)).toMatchObject({ totalAmount: 5100, totalDeposits: 2023.08 });
    expect(only(back).movements.find(m => m.id === 'r')?.depositsDelta).toBe(-3076.92);
    expect(['r', 'v', 'plus'].reduce((s, id) => remove(s, id), back)).toEqual(s0);
  });

  it('au hasard : versements, retraits et cours, supprimés dans un ordre quelconque, rendent le départ', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 2_000_000 }),
        fc.integer({ min: 0, max: 2_000_000 }),
        fc.array(fc.tuple(fc.constantFrom('in', 'out', 'value'), fc.integer({ min: 1, max: 1_000_000 }), fc.nat()), {
          minLength: 1,
          maxLength: 7,
        }),
        (value, deposits, steps) => {
          const start = pea(value / 100, deposits / 100);
          let a = start;
          steps.forEach(([what, cents], i) => {
            const amount = what === 'out' ? Math.min(cents / 100, a.ownedAmount) : cents / 100;
            if (amount <= 0) return;
            a = applyMovement(
              a,
              mv({
                id: String(i),
                amount,
                type: what === 'out' ? 'OUT' : 'IN',
                ...(what === 'value' ? { kind: 'valuation' as const } : {}),
              }),
              1,
              { trackDeposits: true },
            );
          });
          const order = [...a.movements].sort((x, y) => steps[Number(x.id)][2] - steps[Number(y.id)][2]);
          for (const m of order)
            a = applyMovement(
              a,
              a.movements.find(x => x.id === m.id)!,
              -1,
              { trackDeposits: true },
            );
          expect(a).toEqual(start);
        },
      ),
      { numRuns: 3000 },
    );
  });
});

describe('lignes supprimées ensemble : la dernière saisie d’abord', () => {
  it('versement et sa correction, sur un compte vide', () => {
    const a = pea(300, 300, {
      movements: [
        mv({ id: 'v', amount: 500 }),
        mv({ id: 'c', amount: 200, type: 'OUT', tag: 'deposit-correction', correctionOf: 'v' }),
      ],
    });
    expect(only(remove({ accounts: [a] }, 'v'))).toMatchObject({ totalAmount: 0, totalDeposits: 0, movements: [] });
  });

  it('nettoyer un aller-retour, puis supprimer un retrait venu après : le chiffre de départ', () => {
    let s: CommandState = { accounts: [pea(10000, 8000)] };
    s = add(add(add(s, 'plus', 1000, '2026-10-05'), 'moins', -1000, '2026-10-05'), 'apres', -500, '2026-10-09');
    s = applyPatch(s, ok(removeCancellingMovements(s, findCancellingGroups(s.accounts))).next);
    // Le retrait suivant garde l'effet qu'il a eu (409,09 €, et non 400 €) : écart assumé de 9,09 €, sans rejeu.
    expect(only(s).totalDeposits).toBe(7590.91);
    expect(only(remove(s, 'apres')).totalDeposits).toBe(8000);
  });
});

describe('retraits notés par Actualiser et par la fiche', () => {
  it('Actualiser : la ligne « Retrait » porte sa part de versements', () => {
    const s0: CommandState = { accounts: [pea(10000, 8000)] };
    const s1 = applyPatch(
      s0,
      ok(
        updateBalances(s0, {
          updates: [{ accountId: 'pea', owned: 9500, parental: 0, date: DAY, cashFlow: -1000, deposits: 8000 }],
        }),
      ).next,
    );
    const out = only(s1).movements.find(m => m.type === 'OUT')!;
    expect(only(s1).totalDeposits).toBe(7200);
    expect(out).toMatchObject({ amount: 1000, depositsDelta: -800 });
    expect(only(remove(s1, out.id))).toMatchObject({ totalAmount: 10500, totalDeposits: 8000 });
  });

  it('versements relevés à la main en même temps, plus haut qu’avant : aucune note trompeuse', () => {
    const s0: CommandState = { accounts: [pea(10000, 8000)] };
    const s1 = applyPatch(
      s0,
      ok(
        updateBalances(s0, {
          updates: [{ accountId: 'pea', owned: 9000, parental: 0, date: DAY, cashFlow: -1000, deposits: 8500 }],
        }),
      ).next,
    );
    expect(only(s1).movements.find(m => m.type === 'OUT')).not.toHaveProperty('depositsDelta');
  });

  it('correction de clôture arrêtée à 0 € : elle note ce qu’elle a retiré, supprimée elle le rend', () => {
    const s0: CommandState = { accounts: [pea(5000, 300, { movements: [mv({ id: 'v', amount: 1000 })] })] };
    const s1 = applyPatch(
      s0,
      ok(
        updateBalances(s0, {
          updates: [
            {
              accountId: 'pea',
              owned: 4500,
              parental: 0,
              date: DAY,
              cashFlow: -500,
              deposits: 0,
              depositCorrections: [{ amount: -500, date: DAY, of: 'v' }],
            },
          ],
        }),
      ).next,
    );
    const line = only(s1).movements.find(m => m.tag === 'deposit-correction')!;
    expect(line).toMatchObject({ amount: 500, depositsDelta: -300 });
    expect(only(remove(s1, line.id)).totalDeposits).toBe(300);
  });

  it('fiche, « vrai retrait » : le montant sorti comprend sa part de gains, comme « Actualiser »', () => {
    const s0: CommandState = { accounts: [pea(10000, 8000)] };
    const typed = { ...only(s0), ownedAmount: 9000, totalAmount: 9000, totalDeposits: 7200 };
    const s1 = applyPatch(s0, ok(saveAccount(s0, { account: typed, today: DAY, depositsChange: 'cash' })).next);
    expect(only(s1).movements).toHaveLength(1);
    expect(only(s1).movements[0]).toMatchObject({ amount: 1000, type: 'OUT', depositsDelta: -800 });
    expect(only(remove(s1, only(s1).movements[0].id))).toMatchObject({ totalAmount: 10000, totalDeposits: 8000 });
  });

  it('fiche, « vrai retrait » : supprimé, les versements reviennent', () => {
    const s0: CommandState = { accounts: [pea(4300, 4000)] };
    const s1 = applyPatch(
      s0,
      ok(saveAccount(s0, { account: { ...only(s0), totalDeposits: 3800 }, today: DAY, depositsChange: 'cash' })).next,
    );
    const out = only(s1).movements.find(m => m.type === 'OUT')!;
    expect(out).toMatchObject({ amount: 215, depositsDelta: -200 });
    expect(only(remove(s1, out.id)).totalDeposits).toBe(4000);
  });
});

describe('retrait ancien qui a presque vidé le compte : un centime resté pour des milliards sortis', () => {
  it('effet introuvable, jamais un plantage : se supprime, et les versements cumulés sont à ressaisir', () => {
    const huge = mv({ id: 'sortie', amount: 1e12, type: 'OUT' });
    const state = { ...migrate({}), accounts: [pea(0.01, 1e12, { movements: [huge] })] };
    expect(depositsEffect(only(state), huge)).toBeUndefined();
    const after = only(remove(state, 'sortie'));
    expect(after.movements).toEqual([]);
    expect(after.totalDeposits).toBeUndefined();
  });
});
