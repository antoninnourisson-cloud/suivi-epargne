// Test « par propriétés » : 100 000 pas aléatoires (mais reproductibles, générateur à graine)
// d'opérations et d'annulations, y compris tardives (dans le désordre). Après chaque pas :
// - total = part propre + part des parents au centime, parts et versements cumulés jamais négatifs ;
// - solde = départ + somme des mouvements, pour votre part comme pour celle des parents ;
// - chaque virement interne (`linkId`) existe en exactement deux moitiés opposées ;
// - chaque `payId` porté par un mouvement renvoie à une paie existante ;
// - `balanceAt`, qui remonte le temps, concorde avec les mouvements additionnés depuis le début ;
// - ajouter puis supprimer un mouvement (ou nettoyer un couple qui s'annule) rend les mêmes versements cumulés ;
// - une annulation tardive ne ressuscite aucun mouvement étranger, et une annulation refusée ne change rien du tout.
import { auditAccounts } from '../audit/auditDocument';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { AccountTouchedField } from './accounts';
import { describe, it, expect } from 'vitest';
import { AccountType, type AccountMovement, type SavingsAccount } from '../../types';
import { findCancellingGroups, isRestitutionMovement } from '../accountOps';
import { parseISODate } from '../dates';
import { EPS, round2, signedAmount } from '../money';
import { mulberry32 } from '../simulator';
import {
  CommandOk,
  CommandResult,
  CommandState,
  isUndoError,
  quickAdd,
  deleteMovement,
  removeCancellingMovements,
  saveAccount,
  deleteAccount,
  recordRestitution,
  keepParentalMoney,
  undoRestitution,
  applyRateChanges,
  revertRateChange,
  updateBalances,
  linkedTransfer,
  recordPay,
  uncheckPayLine,
  deletePay,
  updatePay,
  importStatement,
  recordYearClosing,
  recordNeedWithdrawal,
  toggleMovementAdjustment,
  editMovement,
} from './index';
import { withClosedAccounts } from '../closedAccounts';
import { explanationsFor, reconcile } from '../reconcile';
import { explainGaps } from './reconcile';
import { balanceAt, isInitialBalance, isSavingsAccount, ownedTotalAt, rateOn, tracksDeposits } from '../finance';
import { applyPatch } from './testHelpers';

const startMoves = (id: string, owned: number, parental = 0): AccountMovement[] => [
  ...(owned > 0
    ? [
        {
          id: `init-${id}`,
          date: '2026-01-01',
          amount: owned,
          label: 'Solde initial',
          type: 'IN' as const,
          tag: 'initial' as const,
        },
      ]
    : []),
  ...(parental > 0
    ? [
        {
          id: `init-p-${id}`,
          date: '2026-01-01',
          amount: parental,
          label: "Part des parents à l'ajout du compte",
          type: 'IN' as const,
          kind: 'parental' as const,
          tag: 'initial' as const,
        },
      ]
    : []),
];

const initial = (): CommandState => ({
  accounts: [
    {
      id: 'la',
      name: 'Livret A',
      institution: 'B',
      type: AccountType.LIVRET_A,
      totalAmount: 15200,
      ownedAmount: 8200,
      parentalCapital: 7000,
      interestRate: 2.4,
      movements: startMoves('la', 8200, 7000),
    },
    {
      id: 'lep',
      name: 'LEP',
      institution: 'B',
      type: AccountType.LEP,
      totalAmount: 10000.37,
      ownedAmount: 7500.25,
      parentalCapital: 2500.12,
      interestRate: 3.5,
      movements: startMoves('lep', 7500.25, 2500.12),
    },
    {
      id: 'av',
      name: 'AV',
      institution: 'A',
      type: AccountType.ASSURANCE_VIE,
      totalAmount: 4300,
      ownedAmount: 4300,
      parentalCapital: 0,
      totalDeposits: 4000,
      interestRate: 2.5,
      movements: startMoves('av', 4300),
    },
    {
      id: 'cc',
      name: 'CC',
      institution: 'B',
      type: AccountType.COMPTE_COURANT,
      totalAmount: 0.1,
      ownedAmount: 0.1,
      parentalCapital: 0,
      movements: startMoves('cc', 0.1),
    },
  ],
  parentalRestitution: { plannedDate: '2027-01-01' },
  pays: [],
});

const SAMPLE_DATES = ['2026-01-01', '2026-10-01', '2026-10-15', '2026-12-31', '2027-01-10'] as const;

const probeDepositRoundTrip = (s: CommandState, where: string) => {
  for (const a of s.accounts) {
    if (!tracksDeposits(a.type) || a.totalDeposits === undefined) continue;
    const before = a.totalDeposits;
    const addedIn = quickAdd(s, {
      accountId: a.id,
      amount: 123.45,
      type: 'IN',
      label: 'sonde',
      date: '2026-10-12',
      id: '__probe_in__',
    });
    if (addedIn.ok) {
      const s1 = applyPatch(s, addedIn.next);
      const removed = deleteMovement(s1, { accountId: a.id, movementId: '__probe_in__' });
      expect(removed.ok, `${where} : suppression sonde IN sur ${a.id}`).toBe(true);
      if (removed.ok) {
        const after = applyPatch(s1, removed.next).accounts.find(x => x.id === a.id)!;
        expect(after.totalDeposits, `${where} : totalDeposits après ajout+suppression IN sur ${a.id}`).toBe(before);
      }
      // Marqué « Pas de l'épargne » entre-temps : sa suppression rend le même chiffre.
      const marked: CommandState = { ...s1, accounts: toggleMovementAdjustment(s1.accounts, a.id, '__probe_in__') };
      const removedMarked = deleteMovement(marked, { accountId: a.id, movementId: '__probe_in__' });
      expect(removedMarked.ok, `${where} : suppression sonde marquée sur ${a.id}`).toBe(true);
      if (removedMarked.ok) {
        const after = applyPatch(marked, removedMarked.next).accounts.find(x => x.id === a.id)!;
        expect(after.totalDeposits, `${where} : totalDeposits après ajout+marque+suppression sur ${a.id}`).toBe(before);
      }
    }
    if (a.ownedAmount >= 25) {
      const addedOut = quickAdd(s, {
        accountId: a.id,
        amount: 25,
        type: 'OUT',
        label: 'sonde',
        date: '2026-10-12',
        id: '__probe_out__',
      });
      if (addedOut.ok) {
        const s1 = applyPatch(s, addedOut.next);
        const removed = deleteMovement(s1, { accountId: a.id, movementId: '__probe_out__' });
        expect(removed.ok, `${where} : suppression sonde OUT sur ${a.id}`).toBe(true);
        if (removed.ok) {
          const after = applyPatch(s1, removed.next).accounts.find(x => x.id === a.id)!;
          expect(after.totalDeposits, `${where} : totalDeposits après ajout+suppression OUT sur ${a.id}`).toBe(before);
        }
      }
    }
    if (a.ownedAmount >= 40) {
      const p1 = quickAdd(s, {
        accountId: a.id,
        amount: 40,
        type: 'IN',
        label: 'aller',
        date: '2026-11-19',
        id: '__cancel_in__',
      });
      if (p1.ok) {
        const s1 = applyPatch(s, p1.next);
        const p2 = quickAdd(s1, {
          accountId: a.id,
          amount: 40,
          type: 'OUT',
          label: 'retour',
          date: '2026-11-19',
          id: '__cancel_out__',
        });
        if (p2.ok) {
          const s2 = applyPatch(s1, p2.next);
          const group = findCancellingGroups(s2.accounts).find(g => g.accountId === a.id && g.date === '2026-11-19');
          if (group) {
            const cleaned = removeCancellingMovements(s2, [group]);
            if (cleaned.ok) {
              const after = applyPatch(s2, cleaned.next).accounts.find(x => x.id === a.id)!;
              expect(after.totalDeposits, `${where} : totalDeposits après nettoyage sur ${a.id}`).toBe(before);
            }
          }
        }
      }
    }
  }
};

/**
 * `forgotten` : virements entre un livret et un compte courant, l'un des deux supprimé avec de l'argent
 * dessus. Leur autre moitié reste seule, et c'est juste : l'argent venu du compte courant est bien de l'épargne.
 */
const checkInvariants = (s: CommandState, where: string, forgotten: ReadonlySet<string>) => {
  const byLink = new Map<string, { accountId: string; m: AccountMovement }[]>();
  const payIds = new Set((s.pays ?? []).map(p => p.id));

  for (const a of s.accounts) {
    const fine =
      a.parentalCapital >= 0 &&
      a.ownedAmount >= -EPS &&
      (a.totalDeposits === undefined || a.totalDeposits >= 0) &&
      round2(a.ownedAmount) === a.ownedAmount &&
      round2(a.parentalCapital) === a.parentalCapital &&
      a.totalAmount === round2(a.ownedAmount + a.parentalCapital);
    if (!fine)
      expect.fail(`${where} — ${a.id} ${JSON.stringify({ o: a.ownedAmount, p: a.parentalCapital, t: a.totalAmount })}`);

    // 1. Solde = départ + mouvements (les soldes de départ portent tag: 'initial'), votre part et parents.
    const ownSum = round2(a.movements.filter(m => m.kind !== 'parental').reduce((t, m) => t + signedAmount(m), 0));
    const parSum = round2(a.movements.filter(m => m.kind === 'parental').reduce((t, m) => t + signedAmount(m), 0));
    expect(ownSum, `${where} — ${a.id} : somme des mouvements propres`).toBe(a.ownedAmount);
    expect(parSum, `${where} — ${a.id} : somme des mouvements parents`).toBe(a.parentalCapital);

    for (const m of a.movements) {
      if (m.linkId) byLink.set(m.linkId, [...(byLink.get(m.linkId) ?? []), { accountId: a.id, m }]);
      // 3. Chaque payId d'un mouvement pointe vers une paie présente dans l'état.
      if (m.payId !== undefined)
        expect(payIds.has(m.payId), `${where} — ${a.id}/${m.id} : payId orphelin ${m.payId}`).toBe(true);
    }
  }

  // Comptes supprimés : à 0 €, expliqués par leurs mouvements, jamais négatifs dans le passé, jamais en double.
  const closed = s.closedAccounts ?? [];
  expect(s.closedAccounts === undefined || closed.length > 0, `${where} : liste vide gardée`).toBe(true);
  expect(new Set(withClosedAccounts(s).map(a => a.id)).size, `${where} : compte en double`).toBe(
    s.accounts.length + closed.length,
  );
  for (const a of closed) {
    expect([a.ownedAmount, a.parentalCapital, a.totalAmount], `${where} — ${a.id} supprimé`).toEqual([0, 0, 0]);
    expect(
      round2(a.movements.filter(m => m.kind !== 'parental').reduce((t, m) => t + signedAmount(m), 0)),
      `${where} — ${a.id} supprimé : mouvements`,
    ).toBe(0);
    // Un compte vidé garde l'ordre de ses saisies, que l'aléa ne range pas par date : seul le résumé est borné.
    if (a.movements.some(m => m.id === `${a.id}:before` || m.id === `${a.id}:closed`)) {
      for (const d of [...SAMPLE_DATES, ...a.movements.map(m => m.date)])
        expect(balanceAt(a, d), `${where} — ${a.id} supprimé, au ${d}`).toBeGreaterThanOrEqual(0);
    }
    for (const m of a.movements)
      if (m.linkId) byLink.set(m.linkId, [...(byLink.get(m.linkId) ?? []), { accountId: a.id, m }]);
  }

  // 2. Chaque virement interne (`linkId`) a exactement deux moitiés opposées sur deux comptes distincts.
  for (const [linkId, legs] of byLink) {
    if (legs.length === 1 && forgotten.has(linkId)) continue;
    expect(legs.length, `${where} — linkId ${linkId} : nombre de moitiés`).toBe(2);
    const [first, second] = legs;
    expect(first.accountId, `${where} — linkId ${linkId} : même compte`).not.toBe(second.accountId);
    expect([first.m.type, second.m.type].sort(), `${where} — linkId ${linkId} : sens`).toEqual(['IN', 'OUT']);
    expect(first.m.amount, `${where} — linkId ${linkId} : montant`).toBe(second.m.amount);
    expect(first.m.date, `${where} — linkId ${linkId} : date`).toBe(second.m.date);
    expect(first.m.kind, `${where} — linkId ${linkId} : nature 1`).toBeUndefined();
    expect(second.m.kind, `${where} — linkId ${linkId} : nature 2`).toBeUndefined();
  }

  // « Vérifier mes données » ne trouve rien à redire à ce que les commandes ont écrit. Deux exceptions :
  // des versements cumulés retapés à la main sous le total des versements notés, et un virement oublié
  // dont le compte supprimé avait un homonyme (`forgotten`).
  expect(
    auditAccounts(s).gaps.filter(
      g => g.kind !== 'deposits' && !(g.kind === 'transfer' && g.legs === 1 && forgotten.has(g.linkId)),
    ),
    `${where} : écarts`,
  ).toEqual([]);

  // 4. Solde passé : ce que l'historique n'explique pas, plus les mouvements additionnés EN AVANT.
  for (const d of SAMPLE_DATES) {
    const forward = round2(
      s.accounts.reduce((t, a) => {
        const own = a.movements.filter(m => m.kind !== 'parental');
        if (a.openingDate && a.openingDate > d && !a.movements.some(m => m.date <= d)) return t;
        const untraced = a.ownedAmount - own.reduce((n, m) => n + signedAmount(m), 0);
        return (
          t +
          untraced +
          own
            .filter(
              m =>
                (isInitialBalance(m) ? [a.openingDate || m.date, ...a.movements.map(x => x.date)].sort()[0] : m.date) <=
                d,
            )
            .reduce((n, m) => n + signedAmount(m), 0)
        );
      }, 0),
    );
    expect(ownedTotalAt(s.accounts, d), `${where} — solde au ${d}`).toBe(forward);
  }
};

type Entry = {
  name: string;
  result: CommandOk;
  before: CommandState;
  removedMovementIds: Set<string>;
  exact: boolean;
};

/** Mouvements retirés par une commande (seuls autorisés à réapparaître quand on l'annule plus tard). */
const collectRemovedIds = (before: SavingsAccount[], after: SavingsAccount[]): Set<string> => {
  const afterIds = new Set(after.flatMap(a => a.movements.map(m => m.id)));
  return new Set(before.flatMap(a => a.movements.map(m => m.id)).filter(id => !afterIds.has(id)));
};

const runSequence = (seed: number, steps: number) => {
  const rnd = mulberry32(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const cents = (max: number) => Math.round(rnd() * max * 100) / 100;
  let s = initial();
  const stack: Entry[] = [];
  let id = 0;
  const forgotten = new Set<string>();

  checkInvariants(s, `graine ${seed}, départ`, forgotten);

  for (let step = 0; step < steps; step++) {
    const where = `graine ${seed}, pas ${step}`;
    const frozen = JSON.stringify(s);
    const accounts = s.accounts;
    const roll = rnd();
    let name: string;
    let r: CommandResult;

    if (stack.length > 0 && roll < 0.2) {
      // Annulation : souvent en sommet de pile (LIFO), et dans 30 % des cas une opération plus ancienne.
      const lifo = rnd() < 0.7;
      const idx = lifo ? stack.length - 1 : Math.floor(rnd() * stack.length);
      const entry = stack[idx];
      const beforeUndoIds = new Set(s.accounts.flatMap(a => a.movements.map(m => m.id)));
      const undoRes = entry.result.undo(s);

      // Une annulation refusée renvoie un CommandError avec raison non vide, et ne modifie pas `s`.
      if (isUndoError(undoRes)) {
        expect(undoRes.error.length, `${where} : refus muet de ${entry.name}`).toBeGreaterThan(0);
        expect(JSON.stringify(s), `${where} : état muté malgré refus de ${entry.name}`).toBe(frozen);
        continue;
      }

      stack.splice(idx, 1);
      const nextState = applyPatch(s, undoRes);
      s = nextState;

      // AUDIT-DATA-01 : aucun mouvement présent après annulation qui n'était ni là juste avant,
      // ni retiré par la commande qu'on vient d'annuler (zéro résurrection parasite).
      for (const a of s.accounts) {
        for (const m of a.movements) {
          if (!beforeUndoIds.has(m.id) && !entry.removedMovementIds.has(m.id)) {
            expect.fail(`${where} : annulation de ${entry.name} a ressuscité le mouvement étranger ${a.id}/${m.id}`);
          }
        }
      }

      if (idx === stack.length && entry.exact)
        expect(s, `${where} : annulation LIFO de ${entry.name}`).toEqual(entry.before);
      else
        stack.forEach(e => {
          e.exact = false;
        });
      checkInvariants(s, `${where} après annulation de ${entry.name}`, forgotten);
      continue;
    }

    if (accounts.length === 0 || roll < 0.36) {
      const acc = accounts.length > 0 && rnd() < 0.9 ? pick(accounts) : undefined;
      const type = rnd() < 0.5 ? 'IN' : 'OUT';
      const amount =
        type === 'OUT' && acc && acc.ownedAmount > 0 && rnd() < 0.25
          ? acc.ownedAmount
          : cents(type === 'OUT' ? 12000 : 3000);
      name = `quickAdd ${type} ${amount} ${acc?.id}`;
      r = quickAdd(s, {
        accountId: acc?.id ?? 'disparu',
        amount,
        type,
        label: 'x',
        date: '2026-10-01',
        id: `m${id++}`,
      });
      if (acc && amount > 0) {
        expect(r.ok, `${where} ${name} (part propre ${acc.ownedAmount})`).toBe(
          type === 'IN' || amount <= acc.ownedAmount + EPS,
        );
      }
      if (r.ok && acc) {
        const after = applyPatch(s, r.next).accounts.find(a => a.id === acc.id)!;
        expect(after.parentalCapital, where).toBe(acc.parentalCapital);
      }
    } else if (roll < 0.44) {
      const src = pick(accounts);
      const dst = pick(accounts);
      const amount = cents(9000);
      name = `linkedTransfer ${src.id}→${dst.id} ${amount}`;
      r = linkedTransfer(s, {
        sourceId: src.id,
        destId: dst.id,
        amount,
        date: '2026-10-02',
        ids: { linkId: `l${id}`, out: `m${id++}`, in: `m${id++}` },
      });
      if (amount > 0)
        expect(r.ok, `${where} ${name} (part propre ${src.ownedAmount})`).toBe(
          src.id !== dst.id && amount <= src.ownedAmount + EPS,
        );
      if (r.ok) {
        const after = applyPatch(s, r.next);
        for (const acc of [src, dst])
          expect(after.accounts.find(a => a.id === acc.id)!.parentalCapital, where).toBe(acc.parentalCapital);
        const own = (st: CommandState) =>
          round2(st.accounts.filter(a => a.id === src.id || a.id === dst.id).reduce((t, a) => t + a.ownedAmount, 0));
        expect(own(after), where).toBe(own(s));
      }
    } else if (roll < 0.51) {
      const withMoves = accounts.filter(a => a.movements.length > 0);
      if (withMoves.length === 0) continue;
      const acc = pick(withMoves);
      const m = pick(acc.movements);
      const gap = reconcile(acc, '2027-01-08')?.gaps[0];
      if (gap && rnd() < 0.3) {
        const answer = pick(explanationsFor(gap, tracksDeposits(acc.type)));
        name = `explainGaps ${acc.id} ${gap.key} ${answer}`;
        r = explainGaps(s, { accountId: acc.id, keys: [gap.key], answer, today: '2027-01-08' });
        expect(r.ok, `${where} ${name}`).toBe(true);
        if (r.ok) {
          const after = applyPatch(s, r.next).accounts.find(a => a.id === acc.id)!;
          expect([after.ownedAmount, after.parentalCapital], `${where} ${name}`).toEqual([
            acc.ownedAmount,
            acc.parentalCapital,
          ]);
          expect(
            (reconcile(after, '2027-01-08')?.gaps ?? []).some(g => g.key === gap.key),
            `${where} ${name}`,
          ).toBe(false);
        }
      } else if (rnd() < 0.5) {
        const amount = rnd() < 0.3 ? m.amount : Math.max(0.01, cents(4000));
        const date = rnd() < 0.5 ? m.date : pick(SAMPLE_DATES);
        name = `editMovement ${m.id} ${m.amount} → ${amount}, ${date}`;
        r = editMovement(s, { accountId: acc.id, movementId: m.id, amount, date, label: rnd() < 0.5 ? m.label : 'y' });
        if (r.ok) {
          // Seuls ce mouvement et l'autre moitié de son virement bougent, et les soldes de leur seul écart.
          const after = applyPatch(s, r.next).accounts;
          for (const a of after) {
            const was = accounts.find(x => x.id === a.id)!;
            const mine = was.movements.find(x => x.id === m.id || (!!m.linkId && x.linkId === m.linkId));
            const gap = mine ? round2(signedAmount({ ...mine, amount }) - signedAmount(mine)) : 0;
            expect(round2(a.totalAmount - was.totalAmount), `${where} ${name} sur ${a.id}`).toBe(gap);
            expect(
              a.movements.map(x => x.id),
              `${where} ${name}`,
            ).toEqual(was.movements.map(x => x.id));
          }
        }
      } else {
        name = `deleteMovement ${m.id}`;
        r = deleteMovement(s, { accountId: acc.id, movementId: m.id });
      }
      if (isRestitutionMovement(m) && !name.startsWith('explainGaps')) expect(r.ok, where).toBe(false);
    } else if (roll < 0.55) {
      const groups = findCancellingGroups(accounts);
      name = 'removeCancellingMovements';
      r = removeCancellingMovements(s, groups.slice(0, 1));
      if (groups.length === 0) expect(r.ok, where).toBe(false);
    } else if (roll < 0.61) {
      const acc = pick(accounts);
      const owned = rnd() < 0.1 ? -cents(100) - 0.01 : cents(12000);
      const interest = rnd() < 0.3 ? cents(300) : 0;
      name = `updateBalances ${acc.id} ${owned}`;
      r = updateBalances(s, {
        updates: [
          {
            accountId: acc.id,
            date: '2027-01-05',
            owned,
            parental: acc.parentalCapital,
            deposits: acc.totalDeposits,
            interest,
            cashFlow: rnd() < 0.5 ? cents(200) : 0,
          },
        ],
      });
      if (owned < 0 || interest > Math.max(0, owned - acc.ownedAmount) + EPS) expect(r.ok, where).toBe(false);
    } else if (roll < 0.66) {
      const acc = pick(accounts);
      const withClosing = rnd() < 0.6;
      const total = round2(acc.parentalCapital + cents(11000));
      name = `importStatement ${acc.id}`;
      r = importStatement(s, {
        items: [
          {
            accountId: acc.id,
            date: '2027-01-08',
            ...(withClosing ? { closingBalance: total, allowOlder: rnd() < 0.3 } : {}),
            movements:
              rnd() < 0.7
                ? [
                    {
                      date: '2027-01-06',
                      label: 'Virement reçu',
                      amount: Math.max(0.01, cents(400)),
                      type: rnd() < 0.7 ? 'IN' : 'OUT',
                      interest: rnd() < 0.2,
                    },
                  ]
                : [],
          },
        ],
      });
    } else if (roll < 0.71) {
      const acc = pick(accounts);
      const interest = rnd() < 0.6 ? cents(180) : 0;
      const owned = round2(acc.ownedAmount + interest + (rnd() < 0.5 ? cents(300) : 0));
      name = `recordYearClosing ${acc.id}`;
      r = recordYearClosing(s, {
        date: '2027-01-04',
        updates: [
          {
            accountId: acc.id,
            date: '2026-12-31',
            owned,
            parental: acc.parentalCapital,
            deposits: acc.totalDeposits,
            interest,
            interestLabel: 'Intérêts 2026',
          },
        ],
        rates: acc.type === AccountType.ASSURANCE_VIE ? [{ accountId: acc.id, rate: round2(rnd() * 5) }] : [],
      });
    } else if (roll < 0.76) {
      const src = pick(accounts);
      const cc = accounts.find(a => a.type === AccountType.COMPTE_COURANT && a.id !== src.id);
      const amount = cents(2500);
      name = `recordNeedWithdrawal ${src.id}`;
      r = recordNeedWithdrawal(s, {
        lines: [{ accountId: src.id, amount }],
        destId: cc && rnd() < 0.6 ? cc.id : undefined,
        date: '2026-10-18',
      });
    } else if (roll < 0.81) {
      const acc = pick(accounts);
      const isNew = rnd() < 0.25;
      const edited: SavingsAccount = isNew
        ? {
            id: `n${id++}`,
            name: 'Nouveau',
            institution: 'X',
            type: AccountType.LDDS,
            totalAmount: 0,
            ownedAmount: cents(2000),
            parentalCapital: 0,
            movements: [],
          }
        : {
            ...acc,
            ownedAmount: cents(10000),
            parentalCapital: rnd() < 0.5 ? acc.parentalCapital : cents(5000),
            totalAmount: -1,
          };
      name = `saveAccount ${edited.id}`;
      // Comme la fiche : seuls les champs touchés comptent (`undefined` : ancienne fiche entière).
      const fields: (AccountTouchedField[] | undefined)[] = [undefined, ['owned'], ['parental'], ['owned', 'parental']];
      const picked = isNew ? undefined : pick(fields);
      // Versements cumulés retouchés sur un placement : simple correction, ou argent vraiment versé ou retiré.
      const typedDeposits = !isNew && acc.totalDeposits !== undefined && seed % 2 === 0 ? cents(6000) : undefined;
      if (typedDeposits !== undefined) edited.totalDeposits = typedDeposits;
      const touched =
        picked &&
        new Set<AccountTouchedField>([...picked, ...(typedDeposits !== undefined ? ['totalDeposits' as const] : [])]);
      const depositsChange =
        typedDeposits === undefined ? undefined : step % 2 === 0 ? ('cash' as const) : ('correction' as const);
      r = saveAccount(s, {
        account: edited,
        today: '2026-10-07',
        ...(touched ? { touched } : {}),
        ...(depositsChange ? { depositsChange } : {}),
      });
      if (r.ok && depositsChange === 'correction') {
        const saved = applyPatch(s, r.next).accounts.find(a => a.id === acc.id)!;
        expect(
          saved.movements.slice(acc.movements.length).filter(m => !m.kind),
          `${where} ${name} : une correction n'est pas un versement`,
        ).toEqual([]);
        expect(saved.totalDeposits, `${where} ${name}`).toBe(typedDeposits);
      }
      if (r.ok && touched && !touched.has('owned')) {
        // Part des parents seule : le total de la banque ne bouge pas.
        expect(applyPatch(s, r.next).accounts.find(a => a.id === acc.id)!.totalAmount, `${where} ${name}`).toBe(
          acc.totalAmount,
        );
      }
    } else if (roll < 0.85) {
      const target = pick(accounts);
      name = `deleteAccount ${target.id}`;
      r = deleteAccount(s, { accountId: target.id, today: '2026-12-30' });
      if (r.ok) {
        const kept = new Set(r.next.closedAccounts?.find(a => a.id === target.id)?.movements.map(m => m.linkId));
        for (const m of target.movements) {
          if (!m.linkId || kept.has(m.linkId)) continue;
          const other = withClosedAccounts(s).find(
            a => a.id !== target.id && a.movements.some(x => x.linkId === m.linkId),
          );
          // Une moitié ne s'efface que si le virement était un versement ou un retrait (l'un des deux n'est pas de l'épargne).
          expect(
            !other || !isSavingsAccount(target.type) || !isSavingsAccount(other.type),
            `${where} ${name} : virement interne ${m.linkId} oublié`,
          ).toBe(true);
          forgotten.add(m.linkId);
        }
      }
    } else if (roll < 0.94) {
      const pays = s.pays ?? [];
      const op = pays.length === 0 ? 0 : Math.floor(rnd() * 4);
      if (op === 0) {
        const targets = [...accounts.map(a => a.id), ...(rnd() < 0.15 ? ['disparu'] : [])].filter(() => rnd() < 0.5);
        const lines = targets.map(t => ({
          key: `s:${t}`,
          label: t,
          amount: Math.max(10, cents(800)),
          kind: 'saving' as const,
          accountId: t,
        }));
        const cc = accounts.find(a => a.type === AccountType.COMPTE_COURANT);
        const withCurrent = cc && pays.length === 0 && rnd() < 0.5;
        name = `recordPay ${targets.join(',')}`;
        r = recordPay(s, {
          pay: {
            receivedOn: '2026-10-27',
            amount: cents(3000),
            kind: pays.length > 0 ? 'extra' : undefined,
            ...(withCurrent ? { balance: { seen: 3100, before: 100, source: 'typed' as const } } : {}),
          },
          lines,
          done: lines.map(l => ({ key: l.key, amount: l.amount, alreadyRecorded: rnd() < 0.2 })),
          transferDate: '2026-10-28',
          ...(withCurrent ? { currentAccountId: cc.id } : {}),
          ids: { movements: lines.map(() => `m${id++}`) },
        });
        if (r.ok) {
          const after = applyPatch(s, r.next);
          for (const a of after.accounts)
            expect(a.parentalCapital, where).toBe(accounts.find(x => x.id === a.id)!.parentalCapital);
        }
      } else {
        const pay = pick(pays);
        if (op === 1) {
          const keys = Object.keys(pay.done);
          if (keys.length === 0) continue;
          name = `uncheckPayLine ${pay.id}`;
          r = uncheckPayLine(s, { payId: pay.id, key: pick(keys) });
        } else if (op === 2) {
          name = `updatePay ${pay.id}`;
          r = updatePay(s, { payId: pay.id, amount: cents(3200) });
        } else {
          const withMovements = rnd() < 0.5;
          name = `deletePay ${pay.id} ${withMovements}`;
          r = deletePay(s, { payId: pay.id, withMovements });
        }
      }
    } else if (roll < 0.95) {
      name = 'keepParentalMoney';
      const wasDone = !!s.parentalRestitution?.done;
      r = keepParentalMoney(s, { today: '2027-01-06', fiscal: DEFAULT_FISCAL_CONFIG });
      if (wasDone) expect(r.ok, where).toBe(false);
      if (r.ok) {
        // L'argent gardé change de propriétaire, jamais de compte : aucun total ne bouge.
        for (const a of applyPatch(s, r.next).accounts) {
          const was = accounts.find(x => x.id === a.id)!;
          expect([a.parentalCapital, a.ownedAmount, a.totalAmount], `${where} ${a.id}`).toEqual([
            0,
            was.totalAmount,
            was.totalAmount,
          ]);
          expect(a.totalDeposits, `${where} ${a.id}`).toBe(was.totalDeposits);
        }
      }
    } else if (roll < 0.97) {
      name = 'recordRestitution';
      const wasDone = !!s.parentalRestitution?.done;
      r = recordRestitution(s, {
        date: pick(['2026-12-16', '2027-01-01', '2027-01-04']),
        today: '2027-01-31',
        fiscal: DEFAULT_FISCAL_CONFIG,
      });
      if (wasDone) expect(r.ok, where).toBe(false);
      if (r.ok) {
        const after = applyPatch(s, r.next);
        for (const a of after.accounts) {
          expect(a.parentalCapital, where).toBe(0);
          expect(a.ownedAmount, where).toBe(accounts.find(x => x.id === a.id)!.ownedAmount);
        }
        const restituted = after.parentalRestitution!.done!.accounts.reduce((t, x) => t + x.amount, 0);
        expect(round2(restituted), where).toBe(round2(accounts.reduce((t, a) => t + a.parentalCapital, 0)));
      }
    } else if (roll < 0.98) {
      name = 'undoRestitution';
      r = undoRestitution(s);
    } else {
      // Un taux ne touche ni solde, ni mouvement, et vaut dès le jour demandé, même noté dans le désordre.
      const date = pick(['2026-08-01', '2026-10-10', '2027-02-01']);
      const dated = accounts.filter(a => a.rateHistory?.length);
      if (dated.length > 0 && rnd() < 0.3) {
        const acc = pick(dated);
        name = `revertRateChange ${acc.id}`;
        r = revertRateChange(s, { accountId: acc.id, entryDate: pick(acc.rateHistory ?? []).date });
      } else {
        const rate = round2(rnd() * 5);
        const target = pick(accounts);
        name = `applyRateChanges ${date} ${rate}`;
        r = applyRateChanges(s, {
          groups: rnd() < 0.6 ? [{ key: 'livretA', rate, date }] : [],
          accounts: [{ accountId: target.id, rate, date }],
        });
        if (r.ok)
          expect(
            rateOn(
              applyPatch(s, r.next).accounts.find(a => a.id === target.id)!,
              parseISODate(date),
            ),
            `${where} ${name}`,
          ).toBe(rate);
      }
      if (r.ok) {
        const amounts = (a: SavingsAccount) => [a.id, a.ownedAmount, a.parentalCapital, a.totalDeposits, a.movements];
        expect(applyPatch(s, r.next).accounts.map(amounts), `${where} ${name}`).toEqual(accounts.map(amounts));
      }
    }

    if (JSON.stringify(s) !== frozen) expect.fail(`${where} ${name} a modifié son entrée`);
    if (r.ok) {
      const before = s;
      s = applyPatch(s, r.next);
      stack.push({
        name,
        result: r,
        before,
        removedMovementIds: collectRemovedIds(before.accounts, s.accounts),
        exact: true,
      });
    }
    checkInvariants(s, `${where} après ${name}`, forgotten);
    if (step % 25 === 0) probeDepositRoundTrip(s, where);
  }

  // Tout annuler dans l'ordre inverse : retour à l'état de départ si rien n'a été annulé dans le désordre.
  const allExact = stack.every(e => e.exact);
  const start = stack[0]?.before;
  while (stack.length > 0) {
    const entry = stack.pop()!;
    const undoRes = entry.result.undo(s);
    if (allExact) expect(isUndoError(undoRes), `graine ${seed}, refus LIFO inattendu sur ${entry.name}`).toBe(false);
    if (!isUndoError(undoRes)) s = applyPatch(s, undoRes);
    checkInvariants(s, `graine ${seed}, annulation finale de ${entry.name}`, forgotten);
  }
  if (allExact && start) expect(s, `graine ${seed} : annulation complète`).toEqual(start);
};

describe('invariants des commandes (séquences aléatoires)', () => {
  // 100 000 pas en huit parts : chacune a sa propre limite de temps, qu'une seule grande boucle
  // dépassait sur un ordinateur occupé (133 s le 30 décembre 2026) sans qu'aucun invariant ne tombe.
  const SEEDS_PER_PART = 250;
  it.each(Array.from({ length: 8 }, (_, part) => part * SEEDS_PER_PART + 1))(
    'tient tous les invariants sur 100 000 pas (2 000 graines × 50 pas) avec annulations tardives : 250 graines dès la n° %i',
    first => {
      for (let seed = first; seed < first + SEEDS_PER_PART; seed++) runSequence(seed, 50);
    },
    120_000,
  );
});
