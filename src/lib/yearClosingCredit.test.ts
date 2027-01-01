// Clôture de l'année (lot 1.1), dernière contre-lecture : intérêts d'un autre compte ou d'un autre
// mois, versements corrigés plusieurs fois, solde confirmé avant le crédit de la banque, montants
// masqués. Un test par défaut trouvé.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { AccountType, type AccountMovement, type SavingsAccount } from '../types';
import { deleteMovement, planMovementDeletion, toggleMovementAdjustment, updateBalances } from './commands';
import { computePeeAvailability, isSavingsFlow, suggestCreditedInterest } from './finance';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { setDiscreetAmounts } from './format';
import {
  apply,
  av,
  balanced,
  closingAt,
  corrected,
  deposit,
  drafts,
  initial,
  interestIn,
  livret,
  reread,
  savedIn,
  sum,
} from './closingTestHelpers';

const now = new Date(2027, 0, 28, 12);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
});
afterEach(() => {
  setDiscreetAmounts(false);
  vi.useRealTimers();
});
const { sheet, question, refusal, save } = closingAt(() => now);
const asked = (a: SavingsAccount, d = drafts()) => question(a, d)?.message ?? '';

describe('intérêts notés en janvier : ceux du 31 décembre, et seulement eux', () => {
  const credited = () => deposit(livret(), 150, 'INTERETS ACQUIS', '2027-01-01');

  it('« VIR INTERETS PEL » reçu en plus : il reste en janvier, le solde du jour aussi', () => {
    const a = deposit(credited(), 68, 'VIR INTERETS PEL', '2027-01-05');
    expect(sheet(a).balances[0]).toMatchObject({ atYearEnd: 10150, today: 10218 });
    expect(save(a, drafts({ values: { la: '10 150' } })).totalAmount).toBe(10218);
  });

  it('« Intérêts PEL » seul : la ligne reste à faire, et « Ce sont ces intérêts » reste possible', () => {
    const a = deposit(livret(), 68, 'Intérêts PEL', '2027-01-05');
    expect(sheet(a).interest[0]).toMatchObject({
      done: false,
      recorded: 0,
      candidates: [expect.objectContaining({ amount: 68 })],
    });
    const after = save(a, drafts({ values: { la: '10 150' } }));
    expect(after.totalAmount).toBe(10218);
    expect(savedIn(after, '2026-12-31', '2026-12-31')).toBe(0);
    expect(suggestCreditedInterest(a, '2027-01-28', DEFAULT_FISCAL_CONFIG)).toMatchObject({ amount: 150 });
  });

  it('livret payé chaque mois : les intérêts de janvier restent en janvier', () => {
    const a = deposit(livret({ type: AccountType.LIVRET_BANCAIRE }), 21, 'INTERETS 31/01/2027', '2027-01-27');
    expect(save(a, drafts({ values: { la: '10 020' }, credited: { la: '20' } }))).toMatchObject({ totalAmount: 10041 });
  });

  it('libellé qui cite 2026, complément, petit écart au calcul : comptés comme avant', () => {
    expect(sheet(deposit(livret(), 40, 'Intérêts 2026', '2027-01-04')).balances[0].atYearEnd).toBe(10040);
    expect(sheet(deposit(credited(), 2.4, 'REGULARISATION INTERETS', '2027-01-06')).balances[0].atYearEnd).toBe(
      10152.4,
    );
    expect(sheet(deposit(livret(), 190, 'Intérêts', '2027-01-04')).balances[0].atYearEnd).toBe(10190);
  });
});

describe('versements corrigés plusieurs fois', () => {
  const opened = () => av(5000, [], { movements: [initial(5000, '2026-03-01')], openingDate: '2026-03-01' });
  const tap = (a: SavingsAccount, ...deposits: number[]) =>
    deposits.reduce((x, n) => {
      const y = save(x, drafts({ deposits: { av: String(n) } }));
      balanced(y);
      return y;
    }, a);
  /** Versements de 1 000 € en mars et de 200 € le 28 décembre, ce dernier au titre d'une paie. */
  const paid = () => {
    const a = av(5000, [
      ['2026-03-01', 1000],
      ['2026-12-28', 200],
    ]);
    return { ...a, movements: a.movements.map(m => (m.date === '2026-12-28' ? { ...m, payId: 'p' } : m)) };
  };
  const ofPay = (a: SavingsAccount) => sum(a, m => isSavingsFlow(m) && m.payId === 'p');

  it("allers-retours sur un compte ouvert dans l'année : aucune épargne inventée", () => {
    for (const steps of [
      [4500, 5000, 4500, 5000],
      [4500, 4200, 4700, 5000],
    ]) {
      const a = tap(opened(), ...steps);
      expect(a).toMatchObject({ totalAmount: 5000, totalDeposits: 5000 });
      expect(savedIn(a, '2026-01-01')).toBe(0);
    }
  });

  it('un versement corrigé ne descend jamais sous 0 € ; remonté, il revient dans le mois de sa paie', () => {
    const down = tap(paid(), 1000, 800);
    expect(ofPay(down)).toBe(0);
    expect(savedIn(down, '2026-01-01')).toBe(800);
    const up = tap(down, 1200);
    expect(ofPay(up)).toBe(200);
    expect(savedIn(up, '2026-01-01')).toBe(1200);
  });

  it('la dernière correction est reprise la première', () => {
    const a = deposit(tap(opened(), 4600), 500, 'Versement', '2026-09-10');
    expect(savedIn(tap(a, 4800, 5100), '2026-01-01')).toBe(500);
  });

  it('corrections au hasard, puis retour au chiffre de départ : épargne, solde et paie retrouvés, jamais un versement sous 0 €', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1200 }), { minLength: 1, maxLength: 5 }), steps => {
        const start = paid();
        let a = start;
        for (const n of steps) {
          a = tap(a, n);
          expect(a.totalDeposits).toBe(5000 + n);
          expect(savedIn(a, '2026-01-01')).toBe(n);
          expect(ofPay(a)).toBeGreaterThanOrEqual(0);
        }
        const back = tap(a, 1200);
        expect(back).toMatchObject({ totalAmount: 6200, totalDeposits: 6200 });
        expect(savedIn(back, '2026-01-01')).toBe(1200);
      }),
      { numRuns: 150 },
    );
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 5 }), steps => {
        expect(savedIn(tap(opened(), ...steps, 5000), '2026-01-01')).toBe(0);
      }),
      { numRuns: 150 },
    );
  });

  it("versement supprimé, ou marqué « Pas de l'épargne » : sa correction le suit, dans les deux sens", () => {
    for (const values of [{}, { av: '5 700' }] as Record<string, string>[]) {
      const a = save(av(4500, [['2026-03-01', 1200]]), drafts({ deposits: { av: '1 000' }, values }));
      const value = a.totalAmount - 5500;
      expect(planMovementDeletion([a], 'av', 'v0')).toMatchObject({
        ok: true,
        isCorrected: true,
        balance: { amount: 4500 },
      });
      const gone = apply(a, deleteMovement({ accounts: [a] }, { accountId: 'av', movementId: 'v0' }));
      expect(gone).toMatchObject({ totalAmount: 4500, totalDeposits: 4500 });
      expect(value).toBe(values.av ? 200 : 0);
      expect(savedIn(gone, '2026-01-01')).toBe(0);
      const correction = a.movements.find(m => m.tag === 'deposit-correction')?.id ?? '';
      for (const id of ['v0', correction]) {
        const [marked] = toggleMovementAdjustment([a], 'av', id);
        expect(savedIn(marked, '2026-01-01')).toBe(0);
        expect(toggleMovementAdjustment([marked], 'av', id)[0].movements).toEqual(a.movements);
      }
      // Supprimer la correction seule rend le versement entier.
      expect(
        apply(a, deleteMovement({ accounts: [a] }, { accountId: 'av', movementId: correction })).totalDeposits,
      ).toBe(5700);
    }
  });

  it("versement ou retrait marqué « Pas de l'épargne » : une question avant de le compter une seconde fois", () => {
    const aside = (a: SavingsAccount, id: string) => toggleMovementAdjustment([a], 'av', id)[0];
    const gift = aside(av(5000, [['2026-03-01', 300]]), 'v0');
    expect(asked(gift, drafts({ deposits: { av: '300' }, values: { av: '5 300' } }))).toMatch(
      /« Versement » \(\+300,00\s€, le 1er mars\) est déjà noté, hors épargne\. Cet enregistrement ajoute encore 300,00\s€ à vos versements : si c'est le même argent, laissez 0,00\s€/,
    );
    // La réponse « c'est de l'argent que j'ai versé » (AUDIT-FIN-40) n'y change rien.
    const said = {
      ...gift,
      movements: gift.movements.map(m => (m.id === 'v0' ? { ...m, tag: 'deposit' as const } : m)),
    };
    expect(asked(said, drafts({ deposits: { av: '300' }, values: { av: '5 300' } }))).toMatch(
      /est déjà noté, hors épargne/,
    );
    const out = aside(
      av(5000, [['2026-09-12', -500]], {
        movements: [
          initial(5000, '2026-03-01'),
          { id: 'v0', date: '2026-09-12', amount: 500, label: 'Retrait', type: 'OUT' },
        ],
        openingDate: '2026-03-01',
      }),
      'v0',
    );
    expect(asked(out, drafts({ deposits: { av: '5 000' } }))).toMatch(
      /« Retrait » \(−500,00\s€, le 12 septembre\) est déjà noté, hors épargne.*laissez 4\s500,00\s€/,
    );
  });
});

describe('solde relu ou confirmé en janvier', () => {
  it("solde d'aujourd'hui tapé, avec un versement noté après la relecture : question", () => {
    const actualised = apply(
      livret(),
      updateBalances(
        { accounts: [livret()] },
        {
          updates: [
            {
              accountId: 'la',
              date: '2027-01-04',
              owned: 10150,
              parental: 0,
              confirm: true,
              interest: 150,
              interestLabel: 'Intérêts 2026',
              interestDate: '2026-12-31',
            },
          ],
        },
      ),
    );
    const cases: [SavingsAccount, string][] = [
      [deposit(actualised, 500, 'Virement', '2027-01-27'), '10 650'],
      [
        deposit(
          deposit(reread(livret(), 10000, '2027-01-02'), 190, 'Virement banque', '2027-01-08'),
          500,
          'Virement',
          '2027-01-27',
        ),
        '10 690',
      ],
      [
        deposit(reread(av(5000, [], { type: AccountType.PEA }), 5100, '2027-01-04'), 300, 'Versement', '2027-01-27'),
        '5 400',
      ],
    ];
    for (const [a, typed] of cases)
      expect(asked(a, drafts({ values: { [a.id]: typed } }))).toMatch(/est déjà noté|sont déjà notés/);
    // Le vrai solde du 31 décembre ne demande rien.
    expect(question(cases[0][0], drafts({ values: { la: '10 150' } }))).toBeNull();
  });

  it("solde confirmé le 2 janvier, avant le crédit : ce que la banque a versé s'ajoute en entier", () => {
    const early = reread(livret(), 10000, '2027-01-02');
    for (const [typed, total] of [
      ['10 190', 10190],
      ['10 152', 10152],
      ['10 148,20', 10148.2],
    ] as const)
      expect(save(early, drafts({ values: { la: typed } })).totalAmount).toBe(total);
    const noted = save(deposit(early, 150, 'Intérêts 2026', '2027-01-05'), drafts({ values: { la: '10 148,20' } }));
    expect(noted.totalAmount).toBe(10148.2);
    expect(interestIn(noted)).toBe(150);
  });

  it("PEE corrigé depuis sa fiche : une valeur plus haute au 31 décembre n'est pas un retrait de la part disponible", () => {
    const paid = (id: string, date: string): AccountMovement => ({
      id,
      date,
      amount: 3000,
      label: 'Versement',
      type: 'IN',
    });
    const pee = av(6000, [], {
      type: AccountType.PEE,
      openingDate: '2020-01-10',
      movements: [paid('a', '2020-01-10'), paid('b', '2025-06-10')],
    });
    const a = corrected(pee, 100, '2027-01-10');
    const after = save(a, drafts({ values: { av: '6 600' } }));
    expect(after.totalAmount).toBe(6100);
    expect(computePeeAvailability(after, DEFAULT_FISCAL_CONFIG, now).available).toBeGreaterThanOrEqual(
      computePeeAvailability(a, DEFAULT_FISCAL_CONFIG, now).available,
    );
  });
});

describe('montants masqués', () => {
  it('une question à trancher et un refus montrent leurs montants ; le masquage revient ensuite', () => {
    setDiscreetAmounts(true);
    const a = deposit(livret(), 500, 'Virement', '2027-01-04');
    const q = question(a, drafts({ values: { la: '10 800' }, credited: { la: '150' } }));
    expect(`${q?.title} ${q?.message}`).not.toContain('•');
    expect(q?.message).toMatch(/passera de 10\s500,00\s€ à 11\s300,00\s€/);
    expect(question(a, drafts({ values: { la: '100 000' }, credited: { la: '150' } }))?.message).not.toContain('•');
    expect(refusal(livret(), drafts({ values: { la: '10 000' } }))).toMatch(/10\s000,00\s€.*150,00\s€/);
    expect(sheet(a).interest[0].status).toContain('•');
  });
});
