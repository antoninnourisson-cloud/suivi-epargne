import { describe, expect, it } from 'vitest';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { curveMarks, yearAgo } from './curveStory';
import { withNewCeiling } from './finance';

const nb = (s: string) => s.replace(/\s/g, ' ');
const point = (month: string, owned: number, total = owned) => ({
  date: `${month}-03`,
  ownedAmount: owned,
  totalAmount: total,
});
const mv = (date: string, amount: number, over: Partial<AccountMovement> = {}): AccountMovement => ({
  id: date + amount,
  date,
  amount,
  label: 'Mouvement',
  type: 'IN',
  ...over,
});
const acc = (over: Partial<SavingsAccount> = {}) =>
  ({
    id: 'a',
    name: 'Livret A',
    institution: 'B',
    type: AccountType.LIVRET_A,
    totalAmount: 0,
    ownedAmount: 0,
    parentalCapital: 0,
    movements: [],
    ...over,
  }) as unknown as SavingsAccount;
const data = (over: Partial<GlobalAppData> = {}) => ({ accounts: [], ...over }) as unknown as GlobalAppData;
const texts = (marks: ReturnType<typeof curveMarks>) => marks.map(m => [m.n, m.month, ...m.texts.map(nb)]);

describe('repères de la courbe', () => {
  it('rien à raconter : aucun repère', () => {
    expect(curveMarks([], data())).toEqual([]);
    expect(curveMarks([point('2026-10', 5000), point('2026-11', 5400)], data())).toEqual([]);
  });

  it('la restitution est expliquée, et ne ressemble pas à une perte', () => {
    const marks = curveMarks(
      [point('2026-12', 8000, 17500), point('2027-01', 8300)],
      data({
        parentalRestitution: {
          done: {
            date: '2027-01-01',
            accounts: [{ accountId: 'a', name: 'Livret A', amount: 9500 }],
            interestsOffered: [],
          },
        },
      }),
    );
    expect(texts(marks)).toEqual([
      [1, '2027-01', "Capital rendu à vos parents (9 500 €). Votre part, elle, n'a pas baissé."],
    ]);
  });

  it('plafond relevé ensuite : le mois où le livret s’est rempli garde son repère, au plafond d’alors (AUDIT-FIN-36)', () => {
    const a = acc({ totalAmount: 22950, movements: [mv('2026-10-28', 500), mv('2026-11-28', 450)] });
    const before = { ...DEFAULT_FISCAL_CONFIG, ceilings: { ...DEFAULT_FISCAL_CONFIG.ceilings, livretA: 22950 } };
    const history = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map(m => point(m, 1000));
    const fiscalConfig = withNewCeiling(before, 'livretA', 25000, '2027-02-01');
    expect(texts(curveMarks(history, data({ accounts: [a], fiscalConfig })))).toEqual([
      [1, '2026-11', 'Livret A plein (22 950 €).'],
    ]);
    // Arrivé à l'ancien plafond après la hausse : il n'est pas plein.
    const late = acc({ totalAmount: 22950, movements: [mv('2026-10-28', 500), mv('2027-02-10', 450)] });
    expect(curveMarks(history, data({ accounts: [late], fiscalConfig }))).toEqual([]);
  });

  it('livret plein : le premier mois où son solde total touche le plafond', () => {
    const a = acc({ totalAmount: 22950, ceiling: 22950, movements: [mv('2026-10-28', 500), mv('2026-11-28', 450)] });
    expect(
      texts(
        curveMarks(
          [point('2026-09', 1000), point('2026-10', 1000), point('2026-11', 1000), point('2026-12', 1000)],
          data({ accounts: [a] }),
        ),
      ),
    ).toEqual([[1, '2026-11', 'Livret A plein (22 950 €).']]);
    // Sans plafond écrit dans le compte : celui de la loi.
    expect(
      texts(
        curveMarks(
          [point('2026-10', 1000), point('2026-11', 1000)],
          data({ accounts: [{ ...a, ceiling: undefined }] }),
        ),
      ),
    ).toEqual([[1, '2026-11', 'Livret A plein (22 950 €).']]);
    // Déjà plein au premier point : pas de repère.
    expect(curveMarks([point('2026-11', 1000), point('2026-12', 1000)], data({ accounts: [a] }))).toEqual([]);
    // Compte déjà plein ajouté avec une part des parents : aucun faux repère « plein » le mois d'ajout.
    const sharedFull = acc({
      ownedAmount: 15000,
      parentalCapital: 7950,
      totalAmount: 22950,
      ceiling: 22950,
      movements: [
        mv('2026-12-20', 15000, { tag: 'initial', label: 'Solde initial' }),
        mv('2026-12-20', 7950, { kind: 'parental', tag: 'initial', label: "Part des parents à l'ajout du compte" }),
      ],
    });
    expect(
      curveMarks(
        [point('2026-10', 1000), point('2026-11', 1000), point('2026-12', 16000, 23950)],
        data({ accounts: [sharedFull] }),
      )[0]?.texts.map(nb),
    ).toEqual(['10 000 € à vous, pour la première fois.']);
  });

  it('gros retrait, mais ni virement entre comptes, ni part des parents, ni petit retrait', () => {
    const out = (o: Partial<AccountMovement>) => mv('2026-11-10', 2000, { type: 'OUT', label: 'Voiture', ...o });
    const h = [point('2026-10', 5000), point('2026-11', 3000)];
    expect(texts(curveMarks(h, data({ accounts: [acc({ movements: [out({})] })] })))).toEqual([
      [1, '2026-11', 'Retrait de 2 000 € : Voiture (Livret A).'],
    ]);
    // Virement vers un autre compte d'épargne : rien ; vers le compte courant : l'argent sort de l'épargne.
    const to = (type: AccountType) =>
      curveMarks(
        h,
        data({
          accounts: [
            acc({ movements: [out({ linkId: 'v' })] }),
            acc({ id: 'b', name: 'Autre', type, movements: [mv('2026-11-10', 2000, { id: 'in', linkId: 'v' })] }),
          ],
        }),
      );
    expect(to(AccountType.LDDS)).toEqual([]);
    expect(texts(to(AccountType.COMPTE_COURANT))).toEqual([[1, '2026-11', 'Retrait de 2 000 € : Voiture (Livret A).']]);
    // Le compte courant qui baisse n'est jamais un retrait d'épargne (AUDIT-FIN-27).
    expect(
      curveMarks(h, data({ accounts: [acc({ type: AccountType.COMPTE_COURANT, movements: [out({})] })] })),
    ).toEqual([]);
    for (const o of [{ kind: 'parental' as const }, { amount: 900 }])
      expect(curveMarks(h, data({ accounts: [acc({ movements: [out(o)] })] }))).toEqual([]);
  });

  it('écritures de la clôture : ni gros retrait, ni fausse baisse des cours', () => {
    const h = [point('2026-12', 5000), point('2027-01', 5100)];
    const reading = mv('2027-01-05', 1200, { tag: 'reading', label: 'Actualisation (+)' });
    const quiet = [
      reading,
      mv('2027-01-05', 1200, { id: 'b', type: 'OUT', tag: 'reread', rereadOf: [reading.id] }),
      mv('2027-01-08', 1500, { type: 'OUT', tag: 'deposit-correction' }),
    ];
    expect(curveMarks(h, data({ accounts: [acc({ movements: quiet })] }))).toEqual([]);
    const value = mv('2027-01-15', 900, { kind: 'valuation', tag: 'reading' });
    const pea = acc({
      type: AccountType.PEA,
      name: 'PEA',
      movements: [
        value,
        mv('2027-01-15', 900, { id: 'b', kind: 'valuation', type: 'OUT', tag: 'reread', rereadOf: [value.id] }),
      ],
    });
    expect(curveMarks(h, data({ accounts: [pea] }))).toEqual([]);
  });

  it('palier, prime et cours ; plusieurs raisons le même mois tiennent sur un repère', () => {
    const cours = acc({
      type: AccountType.PEA,
      name: 'PEA',
      movements: [mv('2026-12-15', 900, { kind: 'valuation', type: 'OUT' })],
    });
    const marks = curveMarks(
      [point('2026-10', 9000), point('2026-11', 10500), point('2026-12', 9800)],
      data({
        accounts: [cours],
        pays: [
          { receivedOn: '2026-11-27', amount: 3000, bonus: 1200 },
          { receivedOn: '2026-11-28', amount: 100, kind: 'extra' },
        ] as unknown as GlobalAppData['pays'],
      }),
    );
    expect(texts(marks)).toEqual([
      [1, '2026-11', '10 000 € à vous, pour la première fois.', 'Prime de 1 200 €.'],
      [2, '2026-12', 'Cours de vos placements : −900 €.'],
    ]);
  });

  it('six repères au plus, les plus parlants, numérotés dans l’ordre des dates', () => {
    const months = Array.from({ length: 10 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
    const a = acc({ movements: months.map((m, i) => mv(`${m}-10`, 1000 + i, { type: 'OUT' })) });
    const marks = curveMarks(
      months.map(m => point(m, 5000)),
      data({ accounts: [a] }),
    );
    expect(marks.map(m => m.month)).toEqual(months.slice(-6));
    expect(marks.map(m => m.n)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('« il y a un an »', () => {
  const today = new Date(2027, 0, 4);
  it('compare votre part, jamais le capital des parents', () => {
    expect(yearAgo([point('2026-01', 8200, 17700), point('2027-01', 14600)], today)).toEqual({
      then: 8200,
      now: 14600,
    });
  });
  it('seulement si c’est encourageant et si le point existe', () => {
    expect(yearAgo([point('2026-01', 8200), point('2027-01', 7000)], today)).toBeNull();
    expect(yearAgo([point('2026-03', 8200), point('2027-01', 14600)], today)).toBeNull();
    expect(yearAgo([point('2026-01', 0), point('2027-01', 14600)], today)).toBeNull();
    expect(yearAgo([], today)).toBeNull();
  });
});
