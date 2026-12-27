// Test « par propriétés » : des milliers de séquences aléatoires (mais reproductibles,
// générateur à graine) d'opérations et d'annulations. Après chaque pas, pour chaque compte :
// - total = part propre + part des parents au centime, parts et versements cumulés jamais négatifs ;
// - solde = départ + somme des mouvements, pour votre part comme pour celle des parents ;
// - chaque virement interne (`linkId`) existe en exactement deux moitiés opposées ;
// - chaque `payId` porté par un mouvement renvoie à une paie existante ;
// - `computeAccountBalanceAtDate` concorde avec la somme des `ownedAmountAt` ;
// - ajouter puis supprimer un mouvement sur un placement rend les mêmes versements cumulés ;
// - une annulation refusée ne change rien du tout ; dans l'ordre inverse, tout revient au départ.
import { describe, it, expect } from 'vitest';
import { AccountType, type AccountMovement, type SavingsAccount } from '../../types';
import { findCancellingGroups, round2 } from '../accountOps';
import { computeAccountBalanceAtDate, isInitialBalance, ownedAmountAt, tracksDeposits } from '../finance';
import { EPS, signedAmount } from '../money';
import { mulberry32 } from '../simulator';
import {
  CommandOk, CommandResult, CommandState,
  quickAdd, deleteMovement, removeCancellingMovements, saveAccount, deleteAccount,
  recordRestitution, undoRestitution, updateBalances, linkedTransfer,
  recordPay, uncheckPayLine, deletePay, importStatement, recordYearClosing, recordNeedWithdrawal,
} from './index';
import { KNOWN_COMMAND_GAPS, type CommandGaps } from './knownGaps';
import { applyPatch } from './testHelpers';

const startMoves = (id: string, owned: number, parental = 0): AccountMovement[] => [
  ...(owned > 0 ? [{ id: `init-${id}`, date: '2026-01-01', amount: owned, label: 'Solde initial', type: 'IN' as const, tag: 'initial' as const }] : []),
  ...(parental > 0 ? [{ id: `init-p-${id}`, date: '2026-01-01', amount: parental, label: "Part des parents à l'ajout du compte", type: 'IN' as const, kind: 'parental' as const, tag: 'initial' as const }] : []),
];

const initial = (): CommandState => ({
  accounts: [
    { id: 'la', name: 'Livret A', institution: 'B', type: AccountType.LIVRET_A, totalAmount: 15200, ownedAmount: 8200, parentalCapital: 7000, interestRate: 2.4, movements: startMoves('la', 8200, 7000) },
    { id: 'lep', name: 'LEP', institution: 'B', type: AccountType.LEP, totalAmount: 10000.37, ownedAmount: 7500.25, parentalCapital: 2500.12, interestRate: 3.5, movements: startMoves('lep', 7500.25, 2500.12) },
    { id: 'av', name: 'AV', institution: 'A', type: AccountType.ASSURANCE_VIE, totalAmount: 4300, ownedAmount: 4300, parentalCapital: 0, totalDeposits: 4000, interestRate: 2.5, movements: startMoves('av', 4300) },
    { id: 'cc', name: 'CC', institution: 'B', type: AccountType.COMPTE_COURANT, totalAmount: 0.1, ownedAmount: 0.1, parentalCapital: 0, movements: startMoves('cc', 0.1) },
  ],
  parentalRestitution: { plannedDate: '2027-01-01' },
  pays: [],
});

const SAMPLE_DATES = ['2026-01-01', '2026-10-01', '2026-10-15', '2026-12-31', '2027-01-10'] as const;

const probeDepositRoundTrip = (s: CommandState, where: string, gaps: CommandGaps) => {
  for (const a of s.accounts) {
    if (!tracksDeposits(a.type) || a.totalDeposits === undefined) continue;
    const before = a.totalDeposits;
    const addedIn = quickAdd(s, { accountId: a.id, amount: 123.45, type: 'IN', label: 'sonde', date: '2026-10-12', id: '__probe_in__' });
    if (addedIn.ok) {
      const s1 = applyPatch(s, addedIn.next);
      const removed = deleteMovement(s1, { accountId: a.id, movementId: '__probe_in__' });
      expect(removed.ok, `${where} : suppression sonde IN sur ${a.id}`).toBe(true);
      if (removed.ok) {
        const after = applyPatch(s1, removed.next).accounts.find(x => x.id === a.id)!;
        expect(after.totalDeposits, `${where} : totalDeposits après ajout+suppression IN sur ${a.id}`).toBe(before);
      }
    }
    if (!gaps.withdrawalDeleteDeposits && a.ownedAmount >= 25) {
      const addedOut = quickAdd(s, { accountId: a.id, amount: 25, type: 'OUT', label: 'sonde', date: '2026-10-12', id: '__probe_out__' });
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
    if (!gaps.cancellingMovementsDeposits && a.ownedAmount >= 40) {
      const p1 = quickAdd(s, { accountId: a.id, amount: 40, type: 'IN', label: 'aller', date: '2026-11-19', id: '__cancel_in__' });
      if (p1.ok) {
        const s1 = applyPatch(s, p1.next);
        const p2 = quickAdd(s1, { accountId: a.id, amount: 40, type: 'OUT', label: 'retour', date: '2026-11-19', id: '__cancel_out__' });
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

const checkInvariants = (s: CommandState, where: string, gaps: CommandGaps, hadDeletedAccount: boolean) => {
  const byLink = new Map<string, { accountId: string; m: AccountMovement }[]>();
  const payIds = new Set((s.pays ?? []).map(p => p.id));

  for (const a of s.accounts) {
    const fine = a.parentalCapital >= 0
      && a.ownedAmount >= -EPS
      && (a.totalDeposits === undefined || a.totalDeposits >= 0)
      && round2(a.ownedAmount) === a.ownedAmount
      && round2(a.parentalCapital) === a.parentalCapital
      && a.totalAmount === round2(a.ownedAmount + a.parentalCapital);
    if (!fine) expect.fail(`${where} — ${a.id} ${JSON.stringify({ o: a.ownedAmount, p: a.parentalCapital, t: a.totalAmount })}`);

    // 1. Solde = départ + mouvements (les soldes de départ portent tag: 'initial'), votre part et parents.
    const ownSum = round2(a.movements.filter(m => m.kind !== 'parental').reduce((t, m) => t + signedAmount(m), 0));
    const parSum = round2(a.movements.filter(m => m.kind === 'parental').reduce((t, m) => t + signedAmount(m), 0));
    expect(ownSum, `${where} — ${a.id} : somme des mouvements propres`).toBe(a.ownedAmount);
    expect(parSum, `${where} — ${a.id} : somme des mouvements parents`).toBe(a.parentalCapital);

    for (const m of a.movements) {
      if (m.linkId) byLink.set(m.linkId, [...(byLink.get(m.linkId) ?? []), { accountId: a.id, m }]);
      // 3. Chaque payId d'un mouvement pointe vers une paie présente dans l'état.
      if (m.payId !== undefined) expect(payIds.has(m.payId), `${where} — ${a.id}/${m.id} : payId orphelin ${m.payId}`).toBe(true);
    }
  }

  // 2. Chaque virement interne (`linkId`) a exactement deux moitiés opposées sur deux comptes distincts.
  for (const [linkId, legs] of byLink) {
    if (legs.length === 1 && gaps.orphanLinkOnDeleteAccount && hadDeletedAccount) continue;
    expect(legs.length, `${where} — linkId ${linkId} : nombre de moitiés`).toBe(2);
    const [first, second] = legs;
    expect(first.accountId, `${where} — linkId ${linkId} : même compte`).not.toBe(second.accountId);
    expect([first.m.type, second.m.type].sort(), `${where} — linkId ${linkId} : sens`).toEqual(['IN', 'OUT']);
    expect(first.m.amount, `${where} — linkId ${linkId} : montant`).toBe(second.m.amount);
    expect(first.m.date, `${where} — linkId ${linkId} : date`).toBe(second.m.date);
    expect(first.m.kind, `${where} — linkId ${linkId} : nature 1`).toBeUndefined();
    expect(second.m.kind, `${where} — linkId ${linkId} : nature 2`).toBeUndefined();
  }

  // 4. Concordance du solde passé entre computeAccountBalanceAtDate et ownedAmountAt.
  const latestInitial = s.accounts.flatMap(a => a.movements.filter(isInitialBalance).map(m => m.date)).sort().at(-1) ?? '';
  for (const d of SAMPLE_DATES) {
    if (gaps.balanceAtBeforeInitial && d < latestInitial) continue;
    const fromHistory = gaps.balanceAtBeforeInitial ? round2(computeAccountBalanceAtDate(s.accounts, d)) : computeAccountBalanceAtDate(s.accounts, d);
    const fromOwnedAt = round2(s.accounts.reduce((t, a) => t + ownedAmountAt(a, d), 0));
    expect(fromHistory, `${where} — solde au ${d}`).toBe(fromOwnedAt);
  }
};

/** Une annulation dont les soldes sont refusés (part propre négative) ne doit modifier AUCUN autre champ. */
const checkUndoAtomicity = (s: CommandState, entry: Entry, where: string) => {
  const patch = entry.result.undo(s);
  const after = applyPatch(s, patch);
  const touchedAccounts = entry.result.next.accounts !== undefined && entry.before.accounts !== entry.afterAccounts;
  if (touchedAccounts && after.accounts === s.accounts) {
    expect(after, `${where} : annulation refusée de ${entry.name} a modifié l'état à moitié`).toEqual(s);
  }
};

type Entry = { name: string; result: CommandOk; before: CommandState; afterAccounts: SavingsAccount[]; exact: boolean };

const runSequence = (seed: number, steps: number, gaps: CommandGaps = KNOWN_COMMAND_GAPS) => {
  const rnd = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const cents = (max: number) => Math.round(rnd() * max * 100) / 100;
  let s = initial();
  const stack: Entry[] = [];
  let id = 0;
  let hadDeletedAccount = false;

  checkInvariants(s, `graine ${seed}, départ`, gaps, hadDeletedAccount);

  for (let step = 0; step < steps; step++) {
    const where = `graine ${seed}, pas ${step}`;
    const frozen = JSON.stringify(s);
    const accounts = s.accounts;
    const roll = rnd();
    let name: string;
    let r: CommandResult;

    if (stack.length > 0 && roll < 0.18) {
      // Annulation : en sommet de pile tant que outOfOrderUndo est ouvert, sinon aussi dans le désordre.
      const lifo = gaps.outOfOrderUndo || rnd() < 0.75;
      const idx = lifo ? stack.length - 1 : Math.floor(rnd() * stack.length);
      const [entry] = stack.splice(idx, 1);
      if (!gaps.partialRefusedUndo) checkUndoAtomicity(s, entry, where);
      const patch = entry.result.undo(s);
      const nextState = applyPatch(s, patch);
      const refused = entry.result.next.accounts !== undefined && entry.before.accounts !== entry.afterAccounts && nextState.accounts === s.accounts;
      s = nextState;
      if (refused && !gaps.partialRefusedUndo) expect(s, `${where} : annulation refusée de ${entry.name}`).toEqual(JSON.parse(frozen));
      else if (idx === stack.length && entry.exact && !refused) expect(s, `${where} : annulation de ${entry.name}`).toEqual(entry.before);
      else stack.forEach(e => { e.exact = false; });
      if (s.accounts.length > accounts.length) hadDeletedAccount = true;
      checkInvariants(s, `${where} après annulation de ${entry.name}`, gaps, hadDeletedAccount);
      continue;
    }

    if (accounts.length === 0 || roll < 0.36) {
      const acc = accounts.length > 0 && rnd() < 0.9 ? pick(accounts) : undefined;
      const type = rnd() < 0.5 ? 'IN' : 'OUT';
      // Parfois on vide exactement la part propre : toute annulation d'un dépôt antérieur sera alors refusée.
      const amount = type === 'OUT' && acc && acc.ownedAmount > 0 && rnd() < 0.25 ? acc.ownedAmount : cents(type === 'OUT' ? 12000 : 3000);
      name = `quickAdd ${type} ${amount} ${acc?.id}`;
      r = quickAdd(s, { accountId: acc?.id ?? 'disparu', amount, type, label: 'x', date: '2026-10-01', id: `m${id++}` });
      if (acc && amount > 0) {
        expect(r.ok, `${where} ${name} (part propre ${acc.ownedAmount})`).toBe(type === 'IN' || amount <= acc.ownedAmount + EPS);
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
      r = linkedTransfer(s, { sourceId: src.id, destId: dst.id, amount, date: '2026-10-02', ids: { linkId: `l${id}`, out: `m${id++}`, in: `m${id++}` } });
      if (amount > 0) expect(r.ok, `${where} ${name} (part propre ${src.ownedAmount})`).toBe(src.id !== dst.id && amount <= src.ownedAmount + EPS);
      if (r.ok) {
        const after = applyPatch(s, r.next);
        for (const acc of [src, dst]) expect(after.accounts.find(a => a.id === acc.id)!.parentalCapital, where).toBe(acc.parentalCapital);
        const own = (st: CommandState) => round2(st.accounts.filter(a => a.id === src.id || a.id === dst.id).reduce((t, a) => t + a.ownedAmount, 0));
        expect(own(after), where).toBe(own(s));
      }
    } else if (roll < 0.51) {
      const withMoves = accounts.filter(a => a.movements.length > 0);
      if (withMoves.length === 0) continue;
      const acc = pick(withMoves);
      const m = pick(acc.movements);
      name = `deleteMovement ${m.id}`;
      r = deleteMovement(s, { accountId: acc.id, movementId: m.id });
      if (m.tag === 'restitution') expect(r.ok, where).toBe(false);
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
      r = updateBalances(s, { updates: [{
        accountId: acc.id, date: '2027-01-05', owned, parental: acc.parentalCapital, deposits: acc.totalDeposits,
        interest, cashFlow: rnd() < 0.5 ? cents(200) : 0,
      }] });
      if (owned < 0 || interest > Math.max(0, owned - acc.ownedAmount) + EPS) expect(r.ok, where).toBe(false);
    } else if (roll < 0.66) {
      // Relevé bancaire : opérations + éventuel nouveau solde total.
      const acc = pick(accounts);
      const withClosing = rnd() < 0.6;
      const total = round2(acc.parentalCapital + cents(11000));
      name = `importStatement ${acc.id}`;
      r = importStatement(s, { items: [{
        accountId: acc.id, date: '2027-01-08',
        ...(withClosing ? { closingBalance: total, allowOlder: rnd() < 0.3 } : {}),
        movements: rnd() < 0.7 ? [{ date: '2027-01-06', label: 'Virement reçu', amount: Math.max(0.01, cents(400)), type: rnd() < 0.7 ? 'IN' : 'OUT', interest: rnd() < 0.2 }] : [],
      }] });
    } else if (roll < 0.71) {
      // Clôture de l'année : solde et intérêts au 31 décembre + taux éventuel.
      const acc = pick(accounts);
      const interest = rnd() < 0.6 ? cents(180) : 0;
      const owned = round2(acc.ownedAmount + interest + (rnd() < 0.5 ? cents(300) : 0));
      name = `recordYearClosing ${acc.id}`;
      r = recordYearClosing(s, {
        date: '2027-01-04',
        updates: [{ accountId: acc.id, date: '2026-12-31', owned, parental: acc.parentalCapital, deposits: acc.totalDeposits, interest, interestLabel: 'Intérêts 2026' }],
        rates: acc.type === AccountType.ASSURANCE_VIE ? [{ accountId: acc.id, rate: round2(rnd() * 5) }] : [],
      });
    } else if (roll < 0.76) {
      // « J'ai besoin d'argent » : retrait simple ou virement vers le compte courant.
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
        ? { id: `n${id++}`, name: 'Nouveau', institution: 'X', type: AccountType.LDDS, totalAmount: 0, ownedAmount: cents(2000), parentalCapital: 0, movements: [] }
        : { ...acc, ownedAmount: cents(10000), parentalCapital: rnd() < 0.5 ? acc.parentalCapital : cents(5000), totalAmount: -1 };
      name = `saveAccount ${edited.id}`;
      r = saveAccount(s, { account: edited, today: '2026-10-07' });
    } else if (roll < 0.85) {
      const target = pick(accounts);
      name = `deleteAccount ${target.id}`;
      r = deleteAccount(s, { accountId: target.id });
      if (r.ok) hadDeletedAccount = true;
    } else if (roll < 0.93) {
      const pays = s.pays ?? [];
      const op = pays.length === 0 ? 0 : Math.floor(rnd() * 3);
      if (op === 0) {
        const targets = [...accounts.map(a => a.id), ...(rnd() < 0.15 ? ['disparu'] : [])].filter(() => rnd() < 0.5);
        const lines = targets.map(t => ({ key: `s:${t}`, label: t, amount: Math.max(10, cents(800)), kind: 'saving' as const, accountId: t }));
        name = `recordPay ${targets.join(',')}`;
        r = recordPay(s, {
          pay: { receivedOn: '2026-10-27', amount: cents(3000), kind: pays.length > 0 ? 'extra' : undefined }, lines,
          done: lines.map(l => ({ key: l.key, amount: l.amount, alreadyRecorded: rnd() < 0.2 })), transferDate: '2026-10-28',
          ids: { movements: lines.map(() => `m${id++}`) },
        });
        if (r.ok) {
          const after = applyPatch(s, r.next);
          for (const a of after.accounts) expect(a.parentalCapital, where).toBe(accounts.find(x => x.id === a.id)!.parentalCapital);
        }
      } else {
        const pay = pick(pays);
        if (op === 1) {
          const keys = Object.keys(pay.done);
          if (keys.length === 0) continue;
          name = `uncheckPayLine ${pay.id}`;
          r = uncheckPayLine(s, { payId: pay.id, key: pick(keys) });
        } else {
          const withMovements = rnd() < 0.5;
          name = `deletePay ${pay.id} ${withMovements}`;
          r = deletePay(s, { payId: pay.id, withMovements });
        }
      }
    } else if (roll < 0.97) {
      name = 'recordRestitution';
      const wasDone = !!s.parentalRestitution?.done;
      r = recordRestitution(s, { date: pick(['2026-12-16', '2027-01-01', '2027-01-04']), today: '2027-01-31' });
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
    } else {
      name = 'undoRestitution';
      r = undoRestitution(s);
    }

    // Une commande ne modifie jamais l'état qu'on lui passe.
    if (JSON.stringify(s) !== frozen) expect.fail(`${where} ${name} a modifié son entrée`);
    if (r.ok) {
      const before = s;
      s = applyPatch(s, r.next);
      stack.push({ name, result: r, before, afterAccounts: s.accounts, exact: true });
    }
    checkInvariants(s, `${where} après ${name}`, gaps, hadDeletedAccount);
    if (step % 10 === 0) probeDepositRoundTrip(s, where, gaps);
    if (!gaps.partialRefusedUndo && stack.length >= 2) {
      for (let i = Math.max(0, stack.length - 4); i < stack.length - 1; i++) checkUndoAtomicity(s, stack[i], where);
    }
  }

  // Tout annuler dans l'ordre inverse : retour à l'état de départ si rien n'a été annulé dans le désordre.
  const allExact = stack.every(e => e.exact);
  const start = stack[0]?.before;
  while (stack.length > 0) {
    const entry = stack.pop()!;
    if (!gaps.partialRefusedUndo) checkUndoAtomicity(s, entry, `graine ${seed}, annulation finale`);
    s = applyPatch(s, entry.result.undo(s));
    checkInvariants(s, `graine ${seed}, annulation finale de ${entry.name}`, gaps, hadDeletedAccount);
  }
  if (allExact && start) expect(s, `graine ${seed} : annulation complète`).toEqual(start);
};

describe('invariants des commandes (séquences aléatoires)', () => {
  it('tient tous les invariants sur 200 graines (10 000 pas), hors écarts connus listés dans knownGaps.ts', () => {
    for (let seed = 1; seed <= 200; seed++) runSequence(seed, 50);
  }, 30_000);

  const gapNames = Object.keys(KNOWN_COMMAND_GAPS) as (keyof CommandGaps)[];
  it.each(gapNames)('échoue dès qu’on lève la dérogation « %s » (preuve que le banc détecte le défaut)', gap => {
    const gaps: CommandGaps = { ...KNOWN_COMMAND_GAPS, [gap]: false };
    expect(() => {
      for (let seed = 1; seed <= 80; seed++) runSequence(seed, 50, gaps);
    }).toThrow();
  }, 30_000);
});
