// Clôture de l'année (lot 1.1) : ce que la feuille demande, refuse ou range avant d'enregistrer. Le
// même argent n'est jamais compté deux fois sans une question, un intérêt déjà noté n'est jamais
// retiré en silence, la part des parents n'est jamais entamée. Un test par défaut trouvé à la
// seconde contre-lecture du lot.
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AccountType, type SavingsAccount } from '../types';
import { interestEntry, likelyNoted } from './yearClosingSheet';
import { buildYearClosing, yearArchiveCsv } from './yearClosing';
import {
  deleteMovement,
  linkedTransfer,
  recordRestitution,
  renameMovement,
  saveAccount,
  toggleMovementAdjustment,
} from './commands';
import { applyPatch } from './commands/testHelpers';
import { balanceAt } from './finance';
import { formatISODay } from './dates';
import { accountPerformance } from './performance';
import { computeYearReview } from './agenda';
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

const JAN = new Date(2027, 0, 20, 12);
let now = JAN;
beforeEach(() => {
  now = JAN;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});
const { sheet, question, refusal, save } = closingAt(() => now);
const eur = (text: string) => new RegExp(text.replace(/ /g, '\\s'));

describe("le même argent n'est jamais compté deux fois sans une question", () => {
  // La banque a crédité 190 € (150 € calculés), notés « Virement banque » ; le solde a été relu ensuite.
  const confirmed = () => reread(deposit(livret(), 190, 'Virement banque', '2027-01-04'), 10190, '2027-01-10');

  it('intérêts notés sous un autre nom, puis solde confirmé en janvier : question, et « Ce sont ces intérêts » laisse 10 190 €', () => {
    const a = confirmed();
    const d = drafts({ values: { la: '10 190' } });
    expect(question(a, d)).toMatchObject({
      title: 'Déjà noté ?',
      message: expect.stringMatching(/« Virement banque », 190,00\s€.*« Ce sont ces intérêts »/),
    });
    const model = sheet(a);
    const claimed = likelyNoted(model, model.interest[0], d);
    expect(claimed?.label).toBe('Virement banque');
    const after = save(a, drafts({ values: { la: '10 190' }, claims: { la: claimed!.id } }));
    expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([10190, 190, 0]);
    balanced(after);
  });

  it('un versement de fin décembre noté le 2 janvier, quand le solde tapé comprend aussi les intérêts', () => {
    const a = deposit(livret(), 500, 'Virement mensuel', '2027-01-02');
    // 500 € de virement et 150 € d'intérêts ; la banque a pu en créditer 148,20 €.
    for (const text of ['10 650', '10 648,20']) {
      expect(question(a, drafts({ values: { la: text } }))?.message).toMatch(
        /« Virement mensuel » \(\+500,00\s€, le 2 janvier\) est déjà noté.*le même argent compte deux fois/,
      );
    }
    expect(question(a, drafts({ values: { la: '10 650' }, credited: { la: '150' } }))?.title).toMatch(
      eur("^11 150,00 € aujourd'hui \\?$"),
    );
    // Seuls les intérêts s'ajoutent : pas de question.
    expect(question(a, drafts({ values: { la: '10 150' } }))).toBeNull();
    // 200 € de plus, que rien n'explique : la feuille dit le solde d'aujourd'hui qui en résulte.
    expect(question(a, drafts({ values: { la: '10 350' } }))?.message).toMatch(
      eur('passera de 10 500,00 € à 10 850,00 €'),
    );
  });

  it('un retrait de fin décembre noté le 2 janvier', () => {
    const a = deposit(livret(), 500, 'Retrait', '2027-01-02', 'OUT');
    expect(question(a, drafts({ values: { la: '9 500' }, credited: { la: '0' } }))?.message).toMatch(
      /« Retrait » \(−500,00\s€, le 2 janvier\) est déjà noté.*passera de 9\s500,00\s€ à 9\s000,00\s€/,
    );
    expect(question(a, drafts({ values: { la: '9 650' }, credited: { la: '150' } }))?.message).toMatch(
      /« Retrait » \(−500,00\s€, le 2 janvier\) est déjà noté/,
    );
  });

  it('placement : le versement tapé avec la valeur, ou sur un compte déjà relu', () => {
    const a = deposit(av(10000), 300, 'Versement', '2027-01-03');
    expect(a.totalDeposits).toBe(10300);
    const d = drafts({ values: { av: '10 450' }, deposits: { av: '300' } });
    expect(question(a, d)?.message).toMatch(
      /« Versement » \(\+300,00\s€, le 3 janvier\) est déjà noté.*tapez la valeur d'avant ce mouvement.*retirez-le des versements saisis/,
    );
    const checked = reread(a, 10300, '2027-01-05');
    expect(question(checked, drafts({ deposits: { av: '300' } }))?.message).toMatch(
      /le 3 janvier\) est déjà noté.*retirez-le des versements saisis/,
    );
    // Valeur seule : elle a pu bouger de 150 € sans lui, ou de 450 € avec. À l'utilisateur de le dire.
    expect(question(a, drafts({ values: { av: '10 150' }, deposits: { av: '0' } }))?.message).toMatch(
      eur('passera de 10 300,00 € à 10 450,00 €. Est-ce à peu près'),
    );
    expect(question(a, drafts({ unchanged: ['av'] }))).toBeNull();
    const out = deposit(av(10000), 500, 'Retrait', '2027-01-02', 'OUT');
    expect(question(out, drafts({ values: { av: '9 500' } }))?.title).toMatch(eur("^9 000,00 € aujourd'hui \\?$"));
  });
});

describe("intérêts déjà notés, puis solde du relevé d'avant le crédit", () => {
  it.each<[string, () => SavingsAccount]>([
    ['notés avec « + »', () => deposit(livret(), 150, 'Intérêts 2026', '2027-01-02')],
    ['enregistrés par la clôture', () => save(livret(), drafts({ credited: { la: '150' } }))],
    ['« Ce sont ces intérêts »', () => deposit(livret(), 150, 'Virement banque', '2027-01-02')],
  ])('10 000 € tapés alors que 150 € sont %s : jamais retirés sans une question', (_name, make) => {
    const a = make();
    const claims: Record<string, string> = a.movements[1].label === 'Virement banque' ? { la: a.movements[1].id } : {};
    expect(question(a, drafts({ values: { la: '10 000' }, claims }))).toMatchObject({
      title: expect.stringMatching(eur('^Un retrait de 150,00 € \\?$')),
      message: expect.stringMatching(
        /avec 150,00\s€ d'intérêts, Pécule attendait 10\s150,00\s€ au 31 décembre.*ajoutez-les au solde saisi/,
      ),
    });
    // Deux euros de moins que le calcul : c'est la banque qui a raison, rien à demander.
    expect(question(a, drafts({ values: { la: '10 148' }, claims }))).toBeNull();
    expect(save(a, drafts({ values: { la: '10 148' }, claims })).totalAmount).toBe(10148);
  });

  it('assurance vie : une baisse de valeur, pas un retrait', () => {
    const a = deposit(av(5000), 120, 'Intérêts fonds euros', '2027-01-05');
    expect(question(a, drafts({ values: { av: '5 000' } }))?.title).toMatch(eur('^Une baisse de 120,00 € \\?$'));
  });
});

describe('« Déjà enregistrés », la coche générale', () => {
  it('le solde tapé désigne le mouvement au centime : il passe avant celui qui ressemble au calcul', () => {
    const a = deposit(deposit(livret(), 150, 'Virement mensuel', '2027-01-02'), 148.2, 'Virement banque', '2027-01-04');
    const after = save(a, drafts({ values: { la: '10 148,20' } }), NOTED);
    expect(after.totalAmount).toBe(10298.2);
    expect(after.movements.filter(m => m.tag === 'interest').map(m => m.label)).toEqual(['Virement banque']);
    expect(savedIn(after, '2026-12-01')).toBe(150);
  });

  it('une seconde clôture ne transforme pas en intérêts la ligne posée par la première', () => {
    const once = save(livret(), drafts({ values: { la: '10 150' } }), NOTED);
    expect(savedIn(once, '2026-12-01')).toBe(150);
    const same = save(once, drafts({ values: { la: '10 150' } }), NOTED);
    expect([interestIn(same), savedIn(same, '2026-12-01'), same.totalAmount]).toEqual([0, 150, 10150]);
    const again = save(once, drafts({ values: { la: '10 148,20' } }), NOTED);
    expect([interestIn(again), savedIn(again, '2026-12-01'), again.totalAmount]).toEqual([0, 148.2, 10148.2]);
  });

  it("aucun mouvement ne correspond à ces intérêts : question avant de compter la hausse comme de l'épargne", () => {
    expect(question(livret(), drafts({ values: { la: '10 150' } }), NOTED)?.message).toMatch(
      /« Déjà enregistrés » est coché, mais Pécule ne reconnaît ces intérêts dans aucun mouvement\. La hausse de 150,00\s€ sera comptée comme de l'argent mis de côté/,
    );
    // 90 € crédités, notés sous un autre nom, et 200 € de décembre oubliés.
    const far = deposit(livret(), 90, 'Virement banque', '2027-01-04');
    expect(question(far, drafts({ values: { la: '10 290' } }), NOTED)?.message).toMatch(
      /« Virement banque », 90,00\s€, noté le 4 janvier/,
    );
    // Le conseil donné marche : coche retirée, 90 € tapés, « Ce sont ces intérêts ».
    const model = sheet(far);
    expect(
      likelyNoted(model, model.interest[0], drafts({ credited: { la: '90' }, values: { la: '10 290' } }))?.label,
    ).toBe('Virement banque');
    const after = save(far, drafts({ values: { la: '10 290' }, claims: { la: far.movements[1].id } }));
    expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([10290, 90, 200]);
    expect(question(livret(), drafts({ values: { la: '10 020' } }), NOTED)).toBeNull();
  });

  it('un mouvement noté AVANT la relecture de janvier est bien ces intérêts : rien de plus en épargne', () => {
    const a = reread(deposit(livret(), 150, 'Virement banque', '2027-01-04'), 10250, '2027-01-18');
    const after = save(a, drafts({ values: { la: '10 150' } }), NOTED);
    expect([
      after.totalAmount,
      interestIn(after),
      savedIn(after, '2026-12-01', '2026-12-31'),
      savedIn(after, '2027-01-01'),
    ]).toEqual([10250, 150, 0, 100]);
    // Ligne par ligne aussi, la case est proposée ; l'écart de la relecture elle-même, jamais.
    const model = sheet(a);
    expect(likelyNoted(model, model.interest[0], drafts())?.label).toBe('Virement banque');
    const only = sheet(reread(livret(), 10150, '2027-01-18'));
    expect(likelyNoted(only, only.interest[0], drafts())).toBeNull();
  });
});

describe("la part des parents n'est jamais entamée", () => {
  const shared = () => livret({ ownedAmount: 5000, parentalCapital: 5000, movements: [initial(5000)] });
  const d = drafts({ values: { la: '4 000' }, credited: { la: '0' } });

  it.each<[string, () => SavingsAccount]>([
    ['sans relecture', shared],
    ['solde confirmé en janvier', () => reread(shared(), 10000, '2027-01-10')],
    ['solde relu avec un écart en janvier', () => reread(shared(), 10100, '2027-01-10')],
    ['versement noté en janvier', () => deposit(shared(), 3000, 'Virement', '2027-01-05')],
  ])('solde du 31 décembre inférieur à leur capital, %s : refus', (_name, make) => {
    expect(refusal(make(), d)).toMatch(
      /^Livret A : votre part ne peut pas être négative : au 31 décembre, 5\s000,00\s€ de ce compte sont à vos parents\.$/,
    );
  });

  it('leur capital seul : accepté ; versements corrigés au-delà de votre part : refusé', () => {
    expect(refusal(shared(), drafts({ values: { la: '5 000' }, credited: { la: '0' } }))).toBeNull();
    const small = reread(
      deposit(av(5000, [['2026-03-01', 6000]]), 10500, 'Retrait', '2026-06-01', 'OUT'),
      500,
      '2027-01-10',
    );
    expect(refusal(small, drafts({ deposits: { av: '0' } }))).toMatch(/votre part ne peut pas être négative\.$/);
  });
});

describe('intérêts renommés après coup', () => {
  const renamed = (date: string) => {
    const a = deposit(livret(), 150, 'Virement banque', date);
    return renameMovement([a], 'la', a.movements[1].id, 'Intérêts 2026')[0];
  };
  const detail = (a: SavingsAccount) =>
    buildYearClosing(data([a]), 2026, now).steps.find(s => s.id === 'interest')!.detail;

  it.each(['2027-01-04', '2026-12-31'])(
    "notés le %s comme un versement : ils sortent de l'épargne avec le solde, et la feuille ne le dit pas avant",
    date => {
      const a = renamed(date);
      expect(savedIn(a, '2026-12-01')).toBe(150);
      expect(detail(a)).toMatch(/^Intérêts enregistrés, mais encore comptés comme un versement/);
      const after = save(a, drafts({ unchanged: ['la'] }));
      expect([after.totalAmount, interestIn(after), savedIn(after, '2026-12-01')]).toEqual([10150, 150, 0]);
      expect(detail(after)).toBe('Intérêts enregistrés, hors épargne.');
      expect(yearArchiveCsv(data([after]), 2026).rows.flat()).toContain('Intérêts ou correction (hors épargne)');
    },
  );

  it("un virement entre deux comptes qui parle d'intérêts n'en est pas : ses deux lignes restent ensemble", () => {
    const accounts = [livret(), livret({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS })];
    const r = linkedTransfer({ accounts }, { sourceId: 'ldds', destId: 'la', amount: 150, date: '2027-01-04' });
    if (!r.ok) throw new Error(r.error);
    const la = renameMovement(applyPatch({ accounts }, r.next).accounts, 'la', r.movementIds[1], 'Intérêts du LDDS')[0];
    expect(sheet(la).interest[0]).toMatchObject({ done: false, recorded: 0 });
    expect(sheet(la).balances[0]).toMatchObject({ atYearEnd: 10000, lateInterest: [] });
  });

  it('assurance vie : un versement renommé reste un versement, ses versements cumulés le comprennent', () => {
    const a = deposit(av(5000), 120, 'Virement', '2027-01-05');
    expect(sheet(renameMovement([a], 'av', a.movements[1].id, 'Intérêts 2026')[0]).statements[0]).toMatchObject({
      atYearEnd: 5000,
      lateInterest: [],
    });
  });
});

describe('solde relu en janvier : la reprise a la nature de la relecture', () => {
  it('placement corrigé depuis sa fiche : aucune fausse baisse de cours en janvier', () => {
    const pea = av(5000, [], { type: AccountType.PEA });
    const noted = apply(
      pea,
      saveAccount(
        { accounts: [pea] },
        { account: { ...pea, ownedAmount: 5600, totalAmount: 5600 }, today: '2027-01-05' },
      ),
    );
    expect(noted.movements[1]).toMatchObject({ date: '2027-01-05', kind: 'adjustment', tag: 'reading' });
    const after = save(noted, drafts({ values: { av: '5 600' } }));
    expect(after.totalAmount).toBe(5600);
    expect(sum(after, m => m.kind === 'valuation' && m.date >= '2027-01-01')).toBe(0);
    expect(sum(after, m => m.kind === 'valuation' && m.date === '2026-12-31')).toBe(600);
    balanced(after);
  });
});

describe('versements corrigés à la baisse', () => {
  const opened = (over: Partial<SavingsAccount> = {}, type = AccountType.ASSURANCE_VIE) =>
    av(5000, [], { type, openingDate: '2026-03-01', movements: [initial(5000, '2026-03-01')], ...over });
  const d = drafts({ values: { av: '4 600' }, deposits: { av: '4 500' } });

  it.each([AccountType.ASSURANCE_VIE, AccountType.PER, AccountType.PEA])(
    "%s ouvert dans l'année : corriger le solde initial ne touche pas l'épargne",
    type => {
      for (const a of [opened({}, type), opened({ totalDeposits: undefined }, type)]) {
        const after = save(a, d);
        expect(after.totalAmount).toBe(4600);
        expect(savedIn(after, '2026-01-01')).toBe(0);
        expect(computeYearReview(data([after]), 2026, now).saved).toBe(0);
        expect(sum(after, m => m.kind === 'valuation')).toBe(100);
        // La mesure de performance part bien de 4 500 € versés.
        expect(accountPerformance(after, now)?.contributions).toBe(4500);
        balanced(after);
      }
      const after = save(opened({}, type), d);
      expect(after.totalDeposits).toBe(4500);
      expect(sheet(after).statements[0].depositsOfYear).toBe(4500);
      // Une seconde clôture est neutre ; supprimer la correction rend les versements d'avant.
      expect(save(after, d).movements).toEqual(after.movements);
      const line = after.movements.find(m => m.tag === 'initial' && m.type === 'OUT')!;
      expect(line).toMatchObject({ date: '2026-03-01', amount: 500 });
      expect(
        apply(after, deleteMovement({ accounts: [after] }, { accountId: 'av', movementId: line.id })),
      ).toMatchObject({ totalDeposits: 5000, totalAmount: 5100 });
    },
  );

  it("solde initial et versements : l'épargne ne baisse que des versements notés", () => {
    const a = deposit(opened(), 300, 'Versement', '2026-09-01');
    const after = save(a, drafts({ deposits: { av: '4 900' } }));
    expect([
      savedIn(after, '2026-01-01'),
      after.totalDeposits,
      after.totalAmount,
      sheet(after).statements[0].depositsOfYear,
    ]).toEqual([0, 4900, 4900, 4900]);
  });

  it("la correction compte dans le mois de paie du versement qu'elle corrige", () => {
    const pays = [
      { id: 'p1', receivedOn: '2026-11-27', savingsMonth: '2026-12', amount: 2000, lines: [], done: {} },
      { id: 'p2', receivedOn: '2026-12-24', savingsMonth: '2027-01', amount: 2000, lines: [], done: {} },
    ];
    const pea = av(5000, [], { type: AccountType.PEA });
    const a: SavingsAccount = {
      ...pea,
      totalAmount: 6000,
      ownedAmount: 6000,
      totalDeposits: 6000,
      movements: [
        ...pea.movements,
        { id: 'v', date: '2026-12-28', amount: 1000, label: 'Versement', type: 'IN', payId: 'p1' },
      ],
    };
    const after = save(a, drafts({ deposits: { av: '900' } }));
    expect(after.movements.at(-1)).toMatchObject({
      tag: 'deposit-correction',
      date: '2026-12-28',
      payId: 'p1',
      amount: 100,
    });
    expect(computeYearReview({ ...data([after]), pays }, 2026, now).saved).toBe(900);
  });
});

describe('comptes suivis au 31 décembre', () => {
  it('compte entièrement aux parents, rendu le 1er janvier : il reste dans la clôture, avec ses intérêts', () => {
    const a = livret({
      name: 'Livret parents',
      ownedAmount: 0,
      parentalCapital: 5000,
      totalAmount: 5000,
      movements: [],
    });
    const r = recordRestitution(
      { accounts: [a] },
      { date: '2027-01-01', today: '2027-01-31', fiscal: DEFAULT_FISCAL_CONFIG },
    );
    if (!r.ok) throw new Error(r.error);
    const after = applyPatch({ accounts: [a] }, r.next).accounts[0];
    expect(after.parentalCapital).toBe(0);
    expect(sheet(after).balances[0]).toMatchObject({ atYearEnd: 5000 });
    expect(sheet(after).interest[0]).toMatchObject({ computed: 75, done: false });
  });

  it("ancien compte sans mouvement : un premier « + » en janvier ne l'en sort pas ; un compte ajouté en janvier n'y est pas", () => {
    expect(sheet(deposit(livret({ movements: [] }), 200, 'Virement', '2027-01-05')).balances[0]).toMatchObject({
      atYearEnd: 10000,
    });
    expect(sheet(livret({ movements: [initial(10000, '2027-01-08')] })).balances).toEqual([]);
  });
});

describe("solde déjà vérifié, retapé à l'identique", () => {
  it('accepté, sans rien changer : la feuille peut vider sa saisie', () => {
    const a = reread(livret(), 10000, '2027-01-05');
    expect(save(a, drafts({ values: { la: '10 000' }, credited: { la: '0' } }))).toEqual(a);
  });
});

describe('dates limites', () => {
  it.each([
    [2027, 0, 1],
    [2027, 1, 28],
    [2027, 2, 31],
  ])('le %i-%i-%i : même question, même solde', (y, m, day) => {
    now = new Date(y, m, day, 12);
    vi.setSystemTime(now);
    const a = deposit(livret(), 190, 'Virement banque', '2027-01-01');
    expect(formatISODay(now) >= '2027-01-01').toBe(true);
    expect(question(a, drafts({ values: { la: '10 190' } }))?.title).toBe('Déjà noté ?');
    const model = sheet(a);
    expect(interestEntry(model, model.interest[0], drafts({ claims: { la: a.movements[1].id } })).noted?.amount).toBe(
      190,
    );
  });
  it("« Pas de l'épargne » et correction de fiche restent des lectures à part", () => {
    const gift = deposit(livret(), 200, 'Cadeau', '2027-01-08');
    expect(sheet(toggleMovementAdjustment([gift], 'la', gift.movements[1].id)[0]).balances[0].reread).toBeNull();
    expect(sheet(corrected(livret(), 200, '2027-01-08')).balances[0].reread).toMatchObject({
      withInterest: true,
      kind: 'adjustment',
    });
    expect(balanceAt(corrected(livret(), 200, '2027-01-08'), '2026-12-31')).toBe(10000);
  });
});
