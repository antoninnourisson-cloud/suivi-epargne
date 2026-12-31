// Clôture de l'année (lot 1.1) : un montant déduit du solde tapé peut être de l'argent déjà noté depuis
// le 31 décembre. Pécule ne devine pas quel mouvement c'est : il annonce le solde d'aujourd'hui qui en
// résulte et demande si c'est celui de la banque. Un test par défaut de la troisième contre-lecture du
// lot, puis la règle elle-même, sur des saisies tirées au hasard.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { AccountType, type AccountMovement, type SavingsAccount } from '../types';
import { likelyNoted } from './yearClosingSheet';
import { deleteMovement, linkedTransfer, recordRestitution, toggleMovementAdjustment } from './commands';
import { applyPatch } from './commands/testHelpers';
import { computePeeAvailability } from './finance';
import { computeYearReview } from './agenda';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { noInterestCheck, setClosingCheck } from './yearClosing';
import {
  apply,
  av,
  balanced,
  closingAt,
  corrected,
  data,
  deposit,
  drafts,
  initial,
  interestIn,
  livret,
  NOTED,
  reread,
  savedIn,
  sum,
} from './closingTestHelpers';

const NOW = new Date(2027, 0, 20, 12);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});
const { sheet, question, refusal, save } = closingAt(() => NOW);
/** Texte cherché dans une question, espaces insécables compris. */
const says = (text: string) =>
  expect.stringContaining(text.replace(/ €/g, '\u00a0€').replace(/(\d) (\d{3})/g, '$1\u202f$2'));
const asks = (a: SavingsAccount, d: Parameters<typeof question>[1], text: string, config = {}) =>
  expect(question(a, d, config)?.message ?? '(aucune question)').toEqual(says(text));

const pea = (start: number, moves: [string, number][] = [], over: Partial<SavingsAccount> = {}) =>
  av(start, moves, { type: AccountType.PEA, name: 'PEA', ...over });
const transfer = (a: SavingsAccount, amount: number, date: string): SavingsAccount => {
  const ldds = livret({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS });
  const r = linkedTransfer({ accounts: [a, ldds] }, { sourceId: 'ldds', destId: a.id, amount, date });
  if (!r.ok) throw new Error(r.error);
  return applyPatch({ accounts: [a, ldds] }, r.next).accounts[0];
};
const restituted = (a: SavingsAccount): SavingsAccount => {
  const r = recordRestitution(
    { accounts: [a] },
    { date: '2027-01-01', today: '2027-01-31', fiscal: DEFAULT_FISCAL_CONFIG },
  );
  if (!r.ok) throw new Error(r.error);
  return applyPatch({ accounts: [a] }, r.next).accounts[0];
};

describe("mouvements notés depuis le 31 décembre : la feuille annonce le solde d'aujourd'hui", () => {
  it('deux virements de décembre notés en janvier (livret, compte courant, PEA)', () => {
    const a = deposit(deposit(livret(), 300, 'Virement', '2027-01-02'), 200, 'Prime', '2027-01-02');
    expect(question(a, drafts({ values: { la: '10 650' } }))?.title).toEqual(says("11 150,00 € aujourd'hui ?"));
    asks(
      a,
      drafts({ values: { la: '10 650' } }),
      '« Virement » (+300,00 €, le 2 janvier) et « Prime » (+200,00 €, le 2 janvier) sont déjà notés',
    );
    asks(a, drafts({ values: { la: '10 650' } }), 'passera de 10 500,00 € à 11 150,00 €');
    // Le bon solde du 31 décembre : rien à demander.
    expect(question(a, drafts({ values: { la: '10 150' } }))).toBeNull();

    const cc = livret({ id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT, interestRate: 0 });
    const out = deposit(deposit(cc, 80, 'Courses', '2027-01-02', 'OUT'), 120, 'Loyer', '2027-01-02', 'OUT');
    asks(out, drafts({ values: { cc: '9 800' } }), 'passera de 9 800,00 € à 9 600,00 €');

    const p = deposit(deposit(pea(5000), 300, 'Versement', '2027-01-02'), 200, 'Versement', '2027-01-03');
    const d = drafts({ values: { av: '5 500' }, deposits: { av: '500' } });
    asks(p, d, 'passera de 5 500,00 € à 6 000,00 €');
    asks(p, d, 'ajoute encore 500,00 € à vos versements');
  });

  it('trois mouvements cités au plus, puis le nombre des autres', () => {
    const a = [1, 2, 3, 4, 5].reduce((acc, n) => deposit(acc, 100, `Virement ${n}`, `2027-01-0${n}`), livret());
    asks(
      a,
      drafts({ values: { la: '10 650' } }),
      '« Virement 3 » (+100,00 €, le 3 janvier) et 2 autres mouvements sont déjà notés',
    );
  });

  it("coche générale : un virement entre vos comptes, ou un versement de paie, n'est plus compté deux fois en silence", () => {
    asks(
      transfer(livret(), 100, '2027-01-02'),
      drafts({ values: { la: '10 100' } }),
      'passera de 10 100,00 € à 10 200,00 €',
      NOTED,
    );
    asks(
      transfer(livret(), 500, '2027-01-02'),
      drafts({ values: { la: '10 500' } }),
      'passera de 10 500,00 € à 11 000,00 €',
      NOTED,
    );
    const both = deposit(deposit(livret(), 500, 'Virement mensuel', '2027-01-02'), 90, 'Virement banque', '2027-01-04');
    const d = drafts({ values: { la: '10 590' } });
    asks(both, d, 'Si « Virement banque », 90,00 €, noté le 4 janvier, est ces intérêts', NOTED);
    asks(both, d, 'passera de 10 590,00 € à 11 180,00 €', NOTED);
    expect(question(both, d, NOTED)?.message).not.toMatch(/Si « Virement mensuel »/);
  });

  it('placement : le versement compris dans la valeur du relevé, même quand le cours a bougé', () => {
    for (const [text, after] of [
      ['6 330', '7 530,00 €'],
      ['6 201', '7 401,00 €'],
      ['5 900', '7 100,00 €'],
    ]) {
      const a = deposit(pea(5000), 1200, 'Versement', '2027-01-02');
      asks(
        a,
        drafts({ values: { av: text } }),
        `passera de 6 200,00 € à ${after}. Est-ce à peu près sa valeur d'aujourd'hui ?`,
      );
    }
  });

  it("restitution notée le 1er janvier, puis solde du jour tapé : votre part n'est pas prise en silence", () => {
    const shared = restituted(
      livret({
        ownedAmount: 5000,
        parentalCapital: 5000,
        movements: [
          initial(5000),
          { id: 'p', date: '2020-01-01', amount: 5000, label: 'Part des parents', type: 'IN', kind: 'parental' },
        ],
      }),
    );
    expect(shared.totalAmount).toBe(5000);
    for (const d of [
      drafts({ values: { la: '5 000' }, credited: { la: '0' } }),
      drafts({ values: { la: '5 150' }, credited: { la: '150' } }),
    ]) {
      asks(shared, d, '« Restitution aux parents » (−5 000,00 €, le 1er janvier) est déjà noté');
      expect(question(shared, d)?.title).toMatch(/aujourd'hui \?$/);
    }
    asks(shared, drafts({ values: { la: '5 150' }, credited: { la: '150' } }), 'passera de 5 000,00 € à 150,00 €');
    // Le solde du 31 décembre, part des parents comprise : rien à demander.
    expect(question(shared, drafts({ values: { la: '10 150' } }))).toBeNull();
    expect(save(shared, drafts({ values: { la: '10 150' } })).totalAmount).toBe(5150);
    const insurance = restituted(av(5000, [], { totalAmount: 10000, parentalCapital: 5000 }));
    asks(insurance, drafts({ values: { av: '5 000' } }), 'passera de 5 000,00 € à 0,00 €');
  });

  it('petit versement de janvier, dans la marge du calcul des intérêts', () => {
    const a = deposit(livret(), 10, 'Arrondis', '2027-01-03');
    asks(a, drafts({ values: { la: '10 160' } }), 'passera de 10 010,00 € à 10 170,00 €');
    // 152 € crédités pour 150 € calculés, et un vrai virement de janvier : rien à demander.
    expect(question(deposit(livret(), 500, 'Virement', '2027-01-03'), drafts({ values: { la: '10 152' } }))).toBeNull();
  });

  it("solde confirmé en janvier : aujourd'hui ne bouge pas, mais le solde tapé doit être celui du 31 décembre", () => {
    const a = reread(deposit(livret(), 500, 'Virement', '2027-01-02'), 10500, '2027-01-10');
    const d = drafts({ values: { la: '10 650' } });
    expect(question(a, d)?.title).toBe('Solde du 31 décembre ?');
    asks(a, d, 'Sinon, 500,00 € seront comptés à tort en 2026');
    expect(question(a, drafts({ values: { la: '10 150' } }))).toBeNull();
  });
});

describe('« Déjà enregistrés » : seul un montant plausible devient des intérêts, et la feuille le dit', () => {
  const carried = () => {
    const a = livret();
    return {
      ...a,
      totalAmount: 10150,
      ownedAmount: 10150,
      movements: [
        ...a.movements,
        {
          id: 'r',
          date: '2026-12-31',
          amount: 150,
          label: 'Actualisation (+)',
          type: 'IN',
          tag: 'reading',
        } satisfies AccountMovement,
      ],
    };
  };

  it('un vrai versement de 500 € reste un versement', () => {
    const a = deposit(carried(), 500, 'Virement mensuel', '2027-01-02');
    asks(a, drafts({ values: { la: '10 650' } }), 'passera de 10 650,00 € à 11 150,00 €', NOTED);
    expect(interestIn(save(a, drafts({ values: { la: '10 650' } }), NOTED))).toBe(0);
    const small = deposit(
      livret({ totalAmount: 130, ownedAmount: 130, movements: [initial(130)] }),
      500,
      'Virement',
      '2027-01-02',
    );
    expect(interestIn(save(small, drafts({ values: { la: '630' } }), NOTED))).toBe(0);
    asks(small, drafts({ values: { la: '630' } }), 'passera de 630,00 € à 1 130,00 €', NOTED);
  });

  it("l'« Actualisation » du 31 décembre porte déjà les intérêts : un virement de janvier n'est pas cherché", () => {
    const a = deposit(carried(), 160, 'Virement mensuel', '2027-01-05');
    const d = drafts({ values: { la: '10 150' } });
    expect(question(a, d, NOTED)).toBeNull();
    const after = save(a, d, NOTED);
    expect([after.totalAmount, interestIn(after), savedIn(after, '2027-01-01')]).toEqual([10310, 0, 160]);
  });

  it("un mouvement qui ressemble aux intérêts n'en devient pas sans que la feuille le dise", () => {
    const a = deposit(livret(), 160, 'Virement mensuel', '2027-01-05');
    asks(
      a,
      drafts({ unchanged: ['la'] }),
      '« Virement mensuel », 160,00 €, noté le 5 janvier, sera rangé dans les intérêts 2026',
      NOTED,
    );
    // Désigné à la main : l'utilisateur vient de le dire, rien à demander.
    expect(question(a, drafts({ unchanged: ['la'], claims: { la: a.movements[1].id } }), NOTED)).toBeNull();
  });
});

describe('« 0 € crédité » déjà répondu', () => {
  it("la hausse tapée ensuite n'est pas comptée en épargne sans question", () => {
    const none = { yearClosings: setClosingCheck({}, 2026, noInterestCheck('la')) };
    asks(
      livret(),
      drafts({ values: { la: '10 150' } }),
      "La hausse de 150,00 € sera comptée comme de l'argent mis de côté. Si elle comprend des intérêts, touchez « Corriger » à l'étape des intérêts",
      none,
    );
    expect(question(livret(), drafts({ values: { la: '10 020' } }), none)).toBeNull();
  });
});

describe('intérêts notés sous un autre nom', () => {
  const noted = (date = '2027-01-04') => deposit(livret(), 150, 'Virement banque', date);

  it('avec un retrait oublié : les deux questions sont posées', () => {
    const d = drafts({ values: { la: '9 650' }, credited: { la: '150' } });
    asks(noted(), d, '« Virement banque », 150,00 €, est déjà noté le 4 janvier');
    asks(noted(), d, "L'écart de 500,00 € sera noté comme un retrait");
    const a = noted();
    const after = save(a, drafts({ values: { la: '9 650' }, claims: { la: a.movements[1].id } }));
    expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([9650, 150, -500]);
  });

  it('déjà dans le solde du 31 décembre : le refus et la question le citent, sans faux retrait', () => {
    const inBalance = noted('2026-12-31');
    expect(refusal(inBalance, drafts({ values: { la: '10 150' } }))).toEqual(
      says('Si « Virement banque », 150,00 €, noté le 31 décembre, est ces intérêts, cochez « Ce sont ces intérêts »'),
    );
    const d = drafts({ values: { la: '10 150' }, credited: { la: '150' } });
    asks(inBalance, d, '« Virement banque », 150,00 €, est déjà noté le 31 décembre');
    expect(question(inBalance, d)?.message).not.toMatch(/retrait/);
    // Avec un retrait de 500 € de décembre noté le 2 janvier : c'est lui, pas 650 €.
    const out = deposit(inBalance, 500, 'Retrait', '2027-01-02', 'OUT');
    const both = drafts({ values: { la: '9 650' }, credited: { la: '150' } });
    asks(out, both, '« Retrait » (−500,00 €, le 2 janvier) est déjà noté');
    expect(question(out, both)?.message).not.toMatch(/650,00\s€ sera noté/);
  });

  it('fiche corrigée de 20 € avant le crédit : les intérêts notés ensuite sont reconnus', () => {
    const a = deposit(corrected(livret(), 20, '2027-01-02'), 150, 'Virement banque', '2027-01-05');
    const model = sheet(a);
    expect(likelyNoted(model, model.interest[0], drafts())?.label).toBe('Virement banque');
    asks(a, drafts({ credited: { la: '150' } }), '« Virement banque », 150,00 €, est déjà noté le 5 janvier');
    const after = save(a, drafts({ claims: { la: a.movements[2].id }, unchanged: ['la'] }));
    expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([10170, 150, 0]);
    balanced(after);
  });

  it("un montant sans rapport avec le calcul n'est jamais proposé comme intérêts", () => {
    const a = deposit(livret(), 500, 'Virement mensuel', '2027-01-02');
    const model = sheet(a);
    expect(likelyNoted(model, model.interest[0], drafts({ values: { la: '10 500' } }))).toBeNull();
  });
});

describe("« Un retrait ? » : l'autre explication est donnée", () => {
  it("le solde a monté de moins que les intérêts tapés : c'est peut-être eux qu'il faut corriger", () => {
    asks(
      livret(),
      drafts({ values: { la: '10 137,20' }, credited: { la: '150' } }),
      'Si la banque a crédité 137,20 €, corrigez plutôt le montant des intérêts',
    );
    asks(
      livret(),
      drafts({ values: { la: '10 000' }, credited: { la: '150' } }),
      'Si votre relevé ne comprend pas encore les intérêts, ajoutez-les au solde saisi',
    );
  });
});

describe('intérêts notés un peu avant le 31 décembre', () => {
  it("« Intérêts 2026 » le 30 décembre règle un Livret A ; ceux d'octobre ou de novembre, non", () => {
    const a = deposit(livret(), 150, 'Intérêts 2026', '2026-12-30');
    expect(sheet(a).interest[0]).toMatchObject({ done: true, recorded: 150 });
    expect(sheet(a).balances[0].atYearEnd).toBe(10150);
    expect(sheet(deposit(livret(), 150, 'Intérêts', '2026-11-30')).interest[0]).toMatchObject({
      done: false,
      recorded: 0,
    });
  });

  it('livret bancaire ouvert en novembre, payé chaque mois : les intérêts de janvier restent en janvier', () => {
    const opened = livret({
      type: AccountType.LIVRET_BANCAIRE,
      openingDate: '2026-11-15',
      movements: [initial(10000, '2026-11-15')],
    });
    const paid = [
      ['2026-11-30', 10],
      ['2026-12-31', 20],
      ['2027-01-31', 21],
    ] as const;
    const a = paid.reduce((acc, [date, n]) => deposit(acc, n, 'Intérêts', date), opened);
    const { sheet: inFebruary } = closingAt(() => new Date(2027, 1, 2, 12));
    expect(inFebruary(a).balances[0]).toMatchObject({ atYearEnd: 10030, lateInterest: [] });
    // Ouvert en décembre : rien n'est encore payé avant le 31.
    const december = paid.slice(1).reduce(
      (acc, [date, n]) => deposit(acc, n, 'Intérêts', date),
      livret({
        type: AccountType.LIVRET_BANCAIRE,
        openingDate: '2026-12-01',
        movements: [initial(10000, '2026-12-01')],
      }),
    );
    expect(inFebruary(december).balances[0]).toMatchObject({ atYearEnd: 10020, lateInterest: [] });
  });
});

describe('solde relu deux fois en janvier', () => {
  it('la reprise va sur la relecture qui contient les intérêts', () => {
    const a = reread(corrected(livret(), 20, '2027-01-03'), 10170, '2027-01-15');
    expect(sheet(a).balances[0].reread).toMatchObject({ date: '2027-01-15', withInterest: true });
    const after = save(a, drafts({ credited: { la: '150' } }));
    expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([10170, 150, 0]);
    balanced(after);
  });

  it('une seconde relecture fausse, le même jour, se supprime et change de nature seule', () => {
    const closed = save(reread(livret(), 10350, '2027-01-20'), drafts({ credited: { la: '150' } }));
    expect([closed.totalAmount, savedIn(closed, '2027-01-01')]).toEqual([10350, 200]);
    const wrong = reread(closed, 10850, '2027-01-20');
    const typo = wrong.movements.at(-1)!;
    expect(typo.amount).toBe(500);
    const fixed = apply(wrong, deleteMovement({ accounts: [wrong] }, { accountId: 'la', movementId: typo.id }));
    expect([fixed.totalAmount, savedIn(fixed, '2027-01-01')]).toEqual([10350, 200]);
    expect(savedIn(toggleMovementAdjustment([wrong], 'la', typo.id)[0], '2027-01-01')).toBe(200);
  });

  it("« Pas de l'épargne » puis « Compter comme épargne » rend l'état exact, malgré une autre correction ce jour-là", () => {
    const closed = save(
      corrected(reread(livret(), 10350, '2027-01-05'), 20, '2027-01-05'),
      drafts({ credited: { la: '150' } }),
    );
    expect(savedIn(closed, '2027-01-01')).toBe(200);
    const reading = closed.movements.find(m => m.label.startsWith('Actualisation') && m.date === '2027-01-05')!;
    const aside = toggleMovementAdjustment([closed], 'la', reading.id)[0];
    expect(savedIn(aside, '2027-01-01')).toBe(0);
    expect(toggleMovementAdjustment([aside], 'la', reading.id)[0]).toEqual(closed);
  });

  it('PEE corrigé en janvier : la clôture ne change pas la part disponible', () => {
    const pee = av(3000, [['2025-03-01', 3000]], {
      type: AccountType.PEE,
      movements: [
        initial(3000, '2020-03-01'),
        { id: 'v0', date: '2025-03-01', amount: 3000, label: 'Versement', type: 'IN' },
      ],
      openingDate: '2020-03-01',
    });
    const a = corrected(pee, 600, '2027-01-10');
    const free = (x: SavingsAccount) =>
      Math.round(computePeeAvailability(x, DEFAULT_FISCAL_CONFIG, NOW).available * 100) / 100;
    expect(free(a)).toBe(3000);
    const after = save(a, drafts({ values: { av: '6 500' } }));
    expect(after.totalAmount).toBe(6600);
    // 500 € des 600 € sont une hausse de valeur : la moitié débloquée du plan en a sa part, rien n'est retiré.
    expect(free(after)).toBe(3245.9);
  });
});

describe("versements de l'année", () => {
  it('corrigés trop bas, puis retapés justes : aucune épargne inventée', () => {
    const a = av(5000, [], { openingDate: '2026-03-01', movements: [initial(5000, '2026-03-01')] });
    const low = save(a, drafts({ values: { av: '5 000' }, deposits: { av: '4 500' } }));
    expect(low.totalDeposits).toBe(4500);
    const back = save(low, drafts({ deposits: { av: '5 000' } }));
    expect([
      back.totalAmount,
      back.totalDeposits,
      savedIn(back, '2026-01-01'),
      computeYearReview(data([back]), 2026, NOW).saved,
    ]).toEqual([5000, 5000, 0, 0]);
    expect(sheet(back).statements[0].depositsOfYear).toBe(5000);
    balanced(back);
    // Au-delà du montant de départ, le reste est un vrai versement.
    expect(savedIn(save(low, drafts({ deposits: { av: '5 300' } })), '2026-01-01')).toBe(300);
    // La ligne de retour se supprime comme les autres.
    const line =
      back.movements.at(-2)!.tag === 'initial'
        ? back.movements.at(-2)!
        : back.movements.find(m => m.label === 'Solde initial corrigé (+)')!;
    expect(
      apply(back, deleteMovement({ accounts: [back] }, { accountId: 'av', movementId: line.id })).totalDeposits,
    ).toBe(4500);
  });

  it('versement noté corrigé puis remonté : il revient dans le mois de sa paie', () => {
    const base = pea(5000);
    const a: SavingsAccount = {
      ...base,
      totalAmount: 6000,
      ownedAmount: 6000,
      totalDeposits: 6000,
      movements: [
        ...base.movements,
        { id: 'v', date: '2026-12-28', amount: 1000, label: 'Versement', type: 'IN', payId: 'p1' },
      ],
    };
    const low = save(a, drafts({ deposits: { av: '900' } }));
    const back = save(low, drafts({ deposits: { av: '1 000' } }));
    expect(sum(back, m => m.payId === 'p1')).toBe(1000);
    expect([back.totalAmount, back.totalDeposits, savedIn(back, '2026-01-01')]).toEqual([6000, 6000, 1000]);
  });

  it("compte ajouté à Pécule en cours d'année : le total du relevé peut compter des versements d'avant", () => {
    const start = pea(5200, [], {
      openingDate: '2022-02-01',
      totalDeposits: 5000,
      movements: [initial(5200, '2026-06-12')],
    });
    const a = deposit(start, 600, 'Versement', '2026-10-05');
    expect(sheet(a).statements[0]).toMatchObject({ depositsOfYear: 600, depositsSince: '2026-06-12' });
    const d = drafts({ values: { av: '5 900' }, deposits: { av: '1 200' } });
    asks(a, d, "Pécule ne connaît que les versements notés depuis l'ajout du compte, le 12 juin");
    asks(a, d, "S'ils étaient déjà dans le solde de départ, laissez 600,00 €");
    expect(question(a, drafts({ values: { av: '5 900' }, deposits: { av: '600' } }))).toBeNull();
    expect(sheet(pea(5000)).statements[0].depositsSince).toBeUndefined();
  });
});

describe('la règle, sur des saisies au hasard', () => {
  const cents = (max: number) => fc.integer({ min: 1, max: max * 100 }).map(n => n / 100);
  const move = fc.record({
    day: fc.integer({ min: 1, max: 19 }),
    amount: cents(900),
    type: fc.constantFrom<'IN' | 'OUT'>('IN', 'IN', 'OUT'),
  });
  const text = (n: number) => n.toFixed(2).replace('.', ',');
  const round = (n: number) => Math.round(n * 100) / 100;
  const noted = (a: SavingsAccount, moves: { day: number; amount: number; type: 'IN' | 'OUT' }[]) =>
    moves.reduce(
      (acc, m, i) => deposit(acc, m.amount, `Mouvement ${i}`, `2027-01-${String(m.day).padStart(2, '0')}`, m.type),
      a,
    );
  /** Saisie jamais enregistrée en silence : refusée, ou une question. */
  const spoken = (a: SavingsAccount, d: Parameters<typeof question>[1]) =>
    refusal(a, d) !== null || question(a, d) !== null;

  it("solde d'aujourd'hui tapé à la place de celui du 31 décembre : jamais enregistré en silence", () => {
    fc.assert(
      fc.property(
        fc.array(move, { minLength: 1, maxLength: 5 }),
        cents(15),
        fc.boolean(),
        fc.boolean(),
        (moves, off, less, typed) => {
          const a = noted(livret(), moves);
          const net = round(a.totalAmount - 10000);
          // Ce que la banque a vraiment crédité : 150 € calculés, à quelques euros près.
          const credited = round(typed ? 150 + (less ? -off : off) : 150);
          const d = drafts({
            values: { la: text(10000 + credited + net) },
            ...(typed ? { credited: { la: text(credited) } } : {}),
          });
          expect(Math.abs(net) < 0.005 || spoken(a, d)).toBe(true);
        },
      ),
      { numRuns: 400 },
    );
  });

  it('mouvements de décembre notés en janvier, puis solde de la banque au 31 décembre : jamais comptés deux fois en silence', () => {
    fc.assert(
      fc.property(
        fc.array(move, { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom('la', 'cc', 'av'),
        (moves, taken, kind) => {
          const sorted = [...moves].sort((x, y) => x.day - y.day);
          const base =
            kind === 'av'
              ? av(10000)
              : kind === 'cc'
                ? livret({ id: 'cc', type: AccountType.COMPTE_COURANT, interestRate: 0 })
                : livret();
          const a = noted(base, sorted);
          const december = round(
            sorted.slice(0, taken).reduce((s, m) => s + (m.type === 'IN' ? m.amount : -m.amount), 0),
          );
          const d = drafts({
            values: { [a.id]: text(10000 + (kind === 'la' ? 150 : 0) + december) },
            ...(kind === 'la' ? { credited: { la: '150' } } : {}),
          });
          expect(Math.abs(december) < 0.005 || spoken(a, d)).toBe(true);
        },
      ),
      { numRuns: 400 },
    );
  });

  it("le bon solde du 31 décembre ne demande rien, et celui d'aujourd'hui ne reçoit que les intérêts", () => {
    fc.assert(
      fc.property(fc.array(move, { minLength: 1, maxLength: 5 }), moves => {
        // Aucun mouvement assez proche de 150 € pour être ces intérêts.
        const a = noted(
          livret(),
          moves.map(m => ({ ...m, amount: m.amount + 300 })),
        );
        const d = drafts({ values: { la: '10 150' } });
        expect(question(a, d)).toBeNull();
        expect(round(save(a, d).totalAmount - a.totalAmount)).toBe(150);
      }),
      { numRuns: 100 },
    );
  });
});
