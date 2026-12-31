// Argent avancé : nettoyage, règlement par une paie, reconnaissance d'un écart de paie, solde par
// personne, message, rappels.
import { describe, it, expect } from 'vitest';
import type { Advance, PayRecord } from '../types';
import {
  advanceReminders,
  advancesMatching,
  isSettled,
  knownPeople,
  pendingAdvances,
  personBalances,
  sanitizeAdvances,
  settleMessage,
  workAdvancesFor,
} from './advances';

const flat = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const work = (id: string, amount: number, over: Partial<Advance> = {}): Advance => ({
  id,
  kind: 'work',
  amount,
  date: '2026-12-05',
  ...over,
});
const person = (id: string, who: string, amount: number, over: Partial<Advance> = {}): Advance => ({
  id,
  kind: 'person',
  who,
  amount,
  date: '2026-12-05',
  ...over,
});
const pay = (id: string, receivedOn: string, over: Partial<PayRecord> = {}): PayRecord => ({
  id,
  receivedOn,
  savingsMonth: '2027-01',
  amount: 2000,
  lines: [],
  done: {},
  ...over,
});

describe('Argent avancé', () => {
  it('nettoyage : montant, date ou prénom manquants écartés ; un champ inconnu est gardé', () => {
    expect(sanitizeAdvances(undefined)).toBeUndefined();
    const out = sanitizeAdvances([
      { ...work('a', 87.004), label: '  Train ', futur: 1 },
      work('a', 5),
      work('b', -3),
      work('c', 5, { date: 'hier' }),
      person('d', '  ', 5),
      { ...person('e', ' Léa ', 24), iOwe: 'oui', settledOn: 'demain' },
      person('f', 'Tom', 9, { iOwe: true, settledOn: '2026-12-09' }),
      null,
    ])!;
    expect(out).toEqual([
      { id: 'a', kind: 'work', amount: 87, date: '2026-12-05', label: 'Train', futur: 1 },
      { id: 'e', kind: 'person', who: 'Léa', amount: 24, date: '2026-12-05' },
      { id: 'f', kind: 'person', who: 'Tom', iOwe: true, amount: 9, date: '2026-12-05', settledOn: '2026-12-09' },
    ]);
  });

  it('réglé à la main ou par une paie ; la paie supprimée, la ligne revient', () => {
    const a = work('a', 87);
    expect(isSettled(a)).toBe(false);
    expect(isSettled({ ...a, settledOn: '2026-12-20' })).toBe(true);
    const paid = pay('p', '2026-12-28', { advanceIds: ['a'], reimbursed: 87 });
    expect(pendingAdvances([a], [paid])).toEqual([]);
    expect(pendingAdvances([a], [])).toEqual([a]);
    // La feuille de cette paie la montre encore (modifiable), celle d'une autre paie non.
    expect(workAdvancesFor([a], [paid], 'p', '2026-12-28')).toEqual([a]);
    expect(workAdvancesFor([a], [paid], undefined, '2027-01-28')).toEqual([]);
    // Frais avancés après la paie : elle ne peut pas les rembourser.
    expect(workAdvancesFor([a], [], undefined, '2026-12-01')).toEqual([]);
  });

  it("reconnaît l'écart de paie : tous les frais, sinon un seul, sinon rien", () => {
    const list = [work('a', 87), work('b', 40)];
    expect(advancesMatching(list, 127.4).map(x => x.id)).toEqual(['a', 'b']);
    expect(advancesMatching(list, 88).map(x => x.id)).toEqual(['a']);
    expect(advancesMatching(list, 300)).toEqual([]);
    expect(advancesMatching(list, -87)).toEqual([]);
    expect(advancesMatching([], 87)).toEqual([]);
  });

  it('un solde par personne, ce que vous devez compris ; « Léa » et « lea » sont la même', () => {
    const [lea, tom] = personBalances([
      person('1', 'Léa', 30, { label: 'courses' }),
      person('2', 'lea', 6, { iOwe: true, label: 'cinéma' }),
      person('3', 'Tom', 12.5, { iOwe: true }),
      work('4', 87),
    ]);
    expect(lea).toMatchObject({ who: 'Léa', net: 24 });
    expect(tom).toMatchObject({ who: 'Tom', net: -12.5 });
    expect(flat(settleMessage(lea))).toBe('On est quittes si tu me fais 24 € (courses, cinéma).');
    expect(flat(settleMessage(tom))).toBe("Je te dois 12,50 €, je m'en occupe.");
    expect(settleMessage({ who: 'Tom', net: 0, items: [] })).toBe('On est quittes !');
    expect(
      knownPeople([
        person('1', 'Léa', 3),
        person('2', 'Tom', 3, { date: '2026-12-08' }),
        person('3', 'lea', 3, { date: '2026-12-01' }),
      ]),
    ).toEqual(['Tom', 'Léa']);
  });

  it('rappels : frais oubliés par une paie, prêt vieux de 30 jours ; jamais ce que vous devez', () => {
    const list = [work('a', 87, { label: 'Train' }), person('1', 'Léa', 24), person('2', 'Tom', 10, { iOwe: true })];
    expect(advanceReminders(list, [], '2026-12-20')).toEqual([]);
    expect(
      advanceReminders(list, [pay('avant', '2026-12-01'), pay('extra', '2026-12-10', { kind: 'extra' })], '2026-12-20'),
    ).toEqual([]);
    const late = advanceReminders(list, [pay('p', '2026-12-28')], '2027-01-04');
    expect(late.map(r => flat(r.text))).toEqual(['Toujours pas remboursé : 87 €', 'Léa vous doit 24 €']);
    expect(late[0].detail).toBe('Train : avancé pour votre travail, et votre dernière paie ne le comprenait pas.');
    expect(late[1].detail).toMatch(/^Depuis un mois\./);
    expect(advanceReminders([person('1', 'Léa', 24)], [], '2027-02-10')[0].detail).toMatch(/^Depuis 2 mois\./);
  });
});
