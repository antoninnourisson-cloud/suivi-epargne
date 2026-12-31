// Clôture de l'année et mouvements notés APRÈS le 31 décembre (lot 1.1) : un solde relu à la
// banque en janvier ne bouge plus, un intérêt n'est jamais compté deux fois, une correction de
// versement n'est pas un retrait. Un test par défaut trouvé à la contre-lecture du lot.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AccountType, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import {
  buildClosingSheet,
  closingOddAmounts,
  closingQuestion,
  closingSheetInput,
  confirmedAmounts,
  interestEntry,
  likelyNoted,
  proposedValue,
  restoreDrafts,
  setAsideCredited,
  stepFilledOnScreen,
  stepHasDraft,
} from './yearClosingSheet';
import { buildYearClosing, setClosingCheck, yearArchiveCsv } from './yearClosing';
import { deleteMovement, importStatement, recordYearClosing, toggleMovementAdjustment } from './commands';
import { applyPatch } from './commands/testHelpers';
import { balanceAt, suggestCreditedInterest } from './finance';
import { lastBalanceCheck } from './freshness';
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
} from './closingTestHelpers';

let now = new Date(2027, 0, 20, 12);
const { today: TODAY, sheet, save } = closingAt(() => now);
beforeEach(() => {
  now = new Date(2027, 0, 20, 12);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("un dépôt marqué « Pas de l'épargne » n'est pas une correction de solde", () => {
  const gift = () => {
    const noted = deposit(livret(), 200, 'Cadeau', '2027-01-08');
    return toggleMovementAdjustment([noted], 'la', noted.movements[1].id)[0];
  };

  it('les intérêts restent à enregistrer, et le solde de la banque donne 10 350 €', () => {
    const a = gift();
    expect(sheet(a).interest[0]).toMatchObject({ done: false, computed: 150 });
    expect(sheet(a).balances[0]).toMatchObject({ atYearEnd: 10000, done: false });
    const after = save(a, drafts({ values: { la: '10 150' } }));
    expect(after.totalAmount).toBe(10350);
    expect(interestIn(after)).toBe(150);
  });

  it('le dépôt ne vaut pas « solde vérifié » ; « Actualiser » propose encore les 150 €', () => {
    expect(lastBalanceCheck(gift(), TODAY())).toBe('2026-12-10');
    expect(suggestCreditedInterest(gift(), TODAY(), DEFAULT_FISCAL_CONFIG)?.amount).toBe(150);
  });
});

describe('correction de janvier un peu inférieure au calcul', () => {
  it('148,20 € au lieu de 150 € : les intérêts restent à noter, le solde relu ne bouge pas', () => {
    const a = corrected(livret(), 148.2, '2027-01-05');
    const model = sheet(a);
    expect(model.interest[0]).toMatchObject({ done: false, computed: 150 });
    expect(proposedValue(model, model.balances[0], drafts())).toBe(10150);
    // La correction a été lue à la banque : ce n'est pas un dépôt à montrer du doigt.
    expect(likelyNoted(model, model.interest[0], drafts())).toBeNull();
    const after = save(a, drafts({ values: { la: '10 148,20' } }));
    expect(after.totalAmount).toBe(10148.2);
    expect(interestIn(after)).toBe(148.2);
    expect(balanceAt(after, '2026-12-31')).toBe(10148.2);
    balanced(after);
    // « Actualiser » non plus n'invente pas les 1,80 € d'écart.
    expect(suggestCreditedInterest(a, TODAY(), DEFAULT_FISCAL_CONFIG)).toBeNull();
  });

  it('correction de 100 € : 150 € saisis sont des intérêts, le solde relu ne bouge pas', () => {
    const after = save(corrected(livret(), 100, '2027-01-05'), drafts({ credited: { la: '150' } }));
    expect(after.totalAmount).toBe(10100);
    expect(interestIn(after)).toBe(150);
    expect(balanceAt(after, '2026-12-31')).toBe(10150);
    balanced(after);
  });
});

describe('solde déjà relu en janvier : il ne bouge plus', () => {
  it.each([
    ['intérêts saisis', drafts({ credited: { la: '150' } })],
    ['solde du 31 décembre tapé', drafts({ values: { la: '10 150' } })],
  ])('retrait de 500 € non noté, 9 650 € relus le 5 janvier : %s', (_name, d) => {
    const a = reread(livret(), 9650, '2027-01-05');
    const after = save(a, d);
    expect(after.totalAmount).toBe(9650);
    expect(balanceAt(after, '2026-12-31')).toBe(10150);
    expect(interestIn(after)).toBe(150);
    // Le retrait retrouve son vrai montant : 500 €.
    expect(savedIn(after, '2027-01-01')).toBe(-500);
    expect(after.balanceCheckedAt).toBe('2027-01-05');
    balanced(after);
  });

  it("relevé importé à 10 150 € sans ligne d'intérêts, puis 150 € crédités", () => {
    const start = livret();
    const a = apply(
      start,
      importStatement(
        { accounts: [start] },
        { items: [{ accountId: 'la', date: '2027-01-10', closingBalance: 10150, movements: [] }] },
      ),
    );
    const after = save(a, drafts({ credited: { la: '150' } }));
    expect(after.totalAmount).toBe(10150);
    expect(savedIn(after, '2026-12-01')).toBe(0);
    balanced(after);
  });

  it('PEA relu à 6 700 € le 15 janvier, 6 600 € au 31 décembre : toujours 6 700 €', () => {
    const pea = (): SavingsAccount => av(6500, [], { id: 'pea', name: 'PEA', type: AccountType.PEA });
    const once = save(reread(pea(), 6700, '2027-01-15'), drafts({ values: { pea: '6 600' } }));
    expect(once.totalAmount).toBe(6700);
    expect(balanceAt(once, '2026-12-31')).toBe(6600);
    const twice = save(
      reread(reread(pea(), 6600, '2027-01-02'), 6700, '2027-01-15'),
      drafts({ values: { pea: '6 600' } }),
    );
    expect(twice.totalAmount).toBe(6700);
    expect(twice.totalDeposits).toBe(6500);
    balanced(twice);
  });

  it('PEA confirmé tel quel le 15 janvier : la valeur du 31 décembre ne change pas celle du jour', () => {
    const after = save(
      av(6500, [], { id: 'pea', type: AccountType.PEA, balanceCheckedAt: '2027-01-15' }),
      drafts({ values: { pea: '6 400' } }),
    );
    expect(after.totalAmount).toBe(6500);
    expect(balanceAt(after, '2026-12-31')).toBe(6400);
  });

  it("livret confirmé le 2 janvier, avant le crédit de la banque : les intérêts s'ajoutent", () => {
    expect(save(livret({ balanceCheckedAt: '2027-01-02' }), drafts({ credited: { la: '150' } })).totalAmount).toBe(
      10150,
    );
  });
});

describe('intérêts notés en janvier, sous tous leurs noms', () => {
  it.each(['Intérêts 2027', 'Intérêts janvier 2027', 'INTERETS AU 01/01/2027', 'Intérêts 2026', 'Intérêts'])(
    '« %s » : reconnus, jamais comptés deux fois',
    label => {
      const a = deposit(livret(), 150, label, '2027-01-05');
      expect(sheet(a).interest[0]).toMatchObject({ done: true, recorded: 150 });
      expect(sheet(a).balances[0].atYearEnd).toBe(10150);
      expect(save(a, drafts({ values: { la: '10 150' } })).totalAmount).toBe(10150);
      expect(save(a, drafts({ unchanged: ['la'] })).totalAmount).toBe(10150);
      expect(suggestCreditedInterest(a, TODAY(), DEFAULT_FISCAL_CONFIG)).toBeNull();
    },
  );

  it('« Intérêts 2025 » : une autre année, la ligne reste à faire', () => {
    expect(sheet(deposit(livret(), 90, 'Intérêts 2025', '2027-01-05')).interest[0]).toMatchObject({
      done: false,
      computed: 150,
    });
  });

  it('notés le 5 avril : la clôture ouverte ensuite les voit', () => {
    now = new Date(2027, 3, 10, 12);
    vi.setSystemTime(now);
    const a = deposit(livret(), 150, 'Intérêts 2026', '2027-04-05');
    expect(sheet(a).interest[0]).toMatchObject({ done: true, recorded: 150 });
    expect(save(a, drafts({ values: { la: '10 150' } })).totalAmount).toBe(10150);
    // Relu le 1er avril, puis intérêts saisis : le solde relu ne bouge pas.
    expect(save(reread(livret(), 10150, '2027-04-01'), drafts({ credited: { la: '150' } })).totalAmount).toBe(10150);
  });

  it("un retrait qui parle d'intérêts n'efface pas ceux qui sont notés", () => {
    const a = deposit(
      deposit(livret(), 150, 'Intérêts 2026', '2027-01-05'),
      150,
      'Retrait des intérêts',
      '2027-01-08',
      'OUT',
    );
    expect(sheet(a).interest[0]).toMatchObject({ done: true, recorded: 150 });
    expect(sheet(a).balances[0].atYearEnd).toBe(10150);
    expect(save(a, drafts({ values: { la: '10 150' } })).totalAmount).toBe(10000);
    expect(suggestCreditedInterest(a, TODAY(), DEFAULT_FISCAL_CONFIG)).toBeNull();
  });

  it("la banque a crédité 100 € au lieu de 150 € : « Actualiser » ne repropose pas l'écart", () => {
    expect(
      suggestCreditedInterest(
        deposit(livret(), 100, 'Intérêts 2026', '2027-01-05'),
        '2027-01-27',
        DEFAULT_FISCAL_CONFIG,
      ),
    ).toBeNull();
  });
});

describe('« Déjà enregistrés » coché, intérêts notés sous un autre nom', () => {
  it('au centime près : 150 € notés, 10 148,20 € au relevé', () => {
    const after = save(
      deposit(livret(), 150, 'Virement banque', '2027-01-04'),
      drafts({ values: { la: '10 148,20' } }),
      NOTED,
    );
    expect(after.totalAmount).toBe(10148.2);
    // Le virement est rangé dans les intérêts, au 31 décembre : il ne compte plus comme épargne.
    expect(interestIn(after)).toBe(150);
    expect(savedIn(after, '2026-12-01')).toBe(-1.8);
  });

  it('un dépôt de décembre oublié, en plus : lui seul est ajouté', () => {
    const a = deposit(deposit(livret(), 148.2, 'Virement banque', '2027-01-04'), 200, 'Virement mensuel', '2027-01-02');
    expect(save(a, drafts({ values: { la: '10 348,20' } }), NOTED).totalAmount).toBe(10548.2);
  });

  it("intérêts déjà notés au 31 décembre : le virement de janvier du même montant que l'écart ne cache pas le dépôt oublié", () => {
    const other = deposit(
      deposit(livret(), 148.2, 'Virement banque', '2026-12-31'),
      200,
      'Virement mensuel',
      '2027-01-02',
    );
    expect(save(other, drafts({ values: { la: '10 348,20' } }), NOTED).totalAmount).toBe(10548.2);
    const named = deposit(deposit(livret(), 150, 'Intérêts 2026', '2026-12-31'), 200, 'Virement mensuel', '2027-01-02');
    expect(save(named, drafts({ values: { la: '10 350' } }), NOTED).totalAmount).toBe(10550);
  });

  it('sans la coche, un dépôt proche des intérêts attendus est signalé', () => {
    const likely = (a: SavingsAccount, d = drafts()) => {
      const m = sheet(a);
      return likelyNoted(m, m.interest[0], d)?.label ?? null;
    };
    expect(likely(deposit(livret(), 150, 'Virement banque', '2027-01-04'))).toBe('Virement banque');
    expect(likely(deposit(livret(), 500, 'Virement de paie', '2027-01-04'))).toBeNull();
    // La banque a crédité bien plus que prévu : c'est le montant tapé qui sert de repère.
    expect(likely(deposit(livret(), 190, 'Virement banque', '2027-01-04'))).toBeNull();
    expect(likely(deposit(livret(), 190, 'Virement banque', '2027-01-04'), drafts({ credited: { la: '190' } }))).toBe(
      'Virement banque',
    );
    // Solde actualisé le 31 décembre au soir, intérêts compris.
    expect(likely(reread(livret(), 10150, '2026-12-31'))).toBe('Actualisation (+)');
  });
});

describe('« Actualiser » avec la date du relevé, le 31 décembre', () => {
  it('saisi en janvier : les intérêts sont proposés ; le 31 décembre même, non', () => {
    expect(
      suggestCreditedInterest(livret(), '2026-12-31', DEFAULT_FISCAL_CONFIG, { today: '2027-01-05' }),
    ).toMatchObject({ year: 2026, amount: 150 });
    expect(suggestCreditedInterest(livret(), '2026-12-31', DEFAULT_FISCAL_CONFIG, { today: '2026-12-31' })).toBeNull();
    expect(suggestCreditedInterest(livret(), '2026-12-30', DEFAULT_FISCAL_CONFIG, { today: '2027-01-05' })).toBeNull();
  });
});

describe('versements des placements', () => {
  it('versement noté en trop : le champ prend la correction, une seconde saisie ne fait rien', () => {
    const start = av(4500, [['2026-03-01', 1200]]);
    const once = save(start, drafts({ deposits: { av: '1 000' } }));
    expect(once).toMatchObject({ totalAmount: 5500, totalDeposits: 5500 });
    expect(sheet(once).statements[0]).toMatchObject({ depositsOfYear: 1000, withdrawalsOfYear: 0 });
    expect(savedIn(once, '2026-01-01')).toBe(1000);
    expect(save(once, drafts({ deposits: { av: '1 000' } }))).toMatchObject({ totalAmount: 5500, totalDeposits: 5500 });
    // Avec la valeur du relevé : la valeur est celle tapée, l'écart devient une valorisation.
    const valued = save(start, drafts({ values: { av: '5 700' }, deposits: { av: '1 000' } }));
    expect(valued).toMatchObject({ totalAmount: 5700, totalDeposits: 5500 });
    expect(sheet(valued).statements[0]).toMatchObject({ depositsOfYear: 1000, withdrawalsOfYear: 0 });
    balanced(valued);
  });

  it("un vrai retrait de l'année reste un retrait, à part", () => {
    const after = save(
      av(4500, [
        ['2026-03-01', 1200],
        ['2026-08-01', -500],
      ]),
      drafts({ deposits: { av: '1 000' } }),
    );
    expect(sheet(after).statements[0]).toMatchObject({ depositsOfYear: 1000, withdrawalsOfYear: 500 });
  });

  it("ouvert dans l'année : le versement d'ouverture compte, le relevé ne double rien", () => {
    const a = av(5000, [], { openingDate: '2026-03-01', movements: [initial(5000, '2026-03-01')] });
    expect(sheet(a).statements[0].depositsOfYear).toBe(5000);
    const after = save(a, drafts({ values: { av: '5 050' }, deposits: { av: '5 000' } }));
    expect(after).toMatchObject({ totalAmount: 5050, totalDeposits: 5000 });
    expect(savedIn(after, '2026-01-01')).toBe(0);
    // Ajouté à l'app dans l'année, mais ouvert avant : seuls les versements notés comptent.
    expect(
      sheet(
        av(5000, [['2026-09-01', 300]], {
          movements: [
            initial(5000, '2026-05-01'),
            { id: 'v', date: '2026-09-01', amount: 300, label: 'Versement', type: 'IN' },
          ],
        }),
      ).statements[0].depositsOfYear,
    ).toBe(300);
    // Ouvert et complété dans l'année.
    expect(
      sheet(
        av(5000, [['2026-09-01', 300]], {
          openingDate: '2026-03-01',
          movements: [
            initial(5000, '2026-03-01'),
            { id: 'v', date: '2026-09-01', amount: 300, label: 'Versement', type: 'IN' },
          ],
        }),
      ).statements[0].depositsOfYear,
    ).toBe(5300);
  });

  it.each([
    ['1 200', 1200],
    ['0', 0],
  ])('« Inchangé » coché : la valeur confirmée est gardée, versements %s €', (text, flow) => {
    const start = av(5000, flow === 0 ? [['2026-03-01', 1200]] : []);
    const after = save(start, drafts({ unchanged: ['av'], deposits: { av: text } }));
    expect(after.totalAmount).toBe(start.totalAmount);
    expect(after.balanceCheckedAt).toBe('2026-12-31');
    expect(sheet(after).statements[0].depositsOfYear).toBe(flow);
    balanced(after);
  });

  it("versement cent fois trop grand alors que Pécule n'en compte aucun : question", () => {
    const odd = (text: string) =>
      closingOddAmounts(sheet(av(5000)), [av(5000)], drafts({ deposits: { av: text } })).map(o => [o.name, o.amount]);
    expect(odd('120 000')).toEqual([['Assurance vie, versements 2026', 120000]]);
    expect(odd('1 200')).toEqual([]);
  });
});

describe('réponses gardées, champs cachés', () => {
  it('0 € crédité : la réponse est enregistrée, la ligne ne revient pas', () => {
    const d = drafts({ credited: { la: '0' } });
    const model = sheet(livret());
    expect(stepFilledOnScreen(model, 'interest', d)).toBe(true);
    const r = closingSheetInput(model, [livret()], d, TODAY());
    expect(r).toMatchObject({ input: { updates: [], noInterest: { year: 2026, accountIds: ['la'] } } });
    const answered = { yearClosings: setClosingCheck({}, 2026, 'no-interest:la') };
    expect(sheet(livret(), answered).interest[0]).toMatchObject({
      done: true,
      none: true,
      status: "aucun intérêt crédité, d'après votre saisie",
    });
    expect(buildYearClosing(data([livret()], answered), 2026, now).steps.find(s => s.id === 'interest')!.done).toBe(
      true,
    );
    // Un autre compte n'est pas concerné.
    expect(sheet(livret({ id: 'autre' }), answered).interest[0].done).toBe(false);
  });

  it('« Inchangé » gardé alors que le solde a été vérifié entre-temps : la coche cachée ne vaut plus rien', () => {
    const checked = livret({ balanceCheckedAt: '2027-01-10' });
    const d = drafts({ unchanged: ['la'] });
    expect(closingSheetInput(sheet(checked), [checked], d, TODAY())).toMatchObject({ input: { updates: [] } });
    expect(stepFilledOnScreen(sheet(checked), 'interest', d)).toBe(false);
  });

  it("taux servi gardé alors qu'il a été vérifié entre-temps : le taux corrigé reste", () => {
    const a = av(5000, [], { interestRate: 2.8, rateReviewedAt: '2027-01-09' });
    expect(closingSheetInput(sheet(a), [a], drafts({ rates: { av: '2,6' } }), TODAY())).toMatchObject({
      input: { rates: [] },
    });
  });
});

describe("ce que dit l'étape des intérêts", () => {
  const detail = (a: SavingsAccount, config = {}) =>
    buildYearClosing(data([a], config), 2026, now).steps.find(s => s.id === 'interest')!.detail;

  it("jamais « Intérêts enregistrés » quand aucun ne l'est", () => {
    expect(detail(corrected(livret(), 1000, '2027-01-04'))).not.toMatch(/enregistrés/);
    expect(detail(livret(), NOTED)).toBe("Déjà enregistrés, d'après votre coche.");
    expect(detail(deposit(livret(), 150, 'Intérêts 2026', '2027-01-05'))).toBe('Intérêts enregistrés, hors épargne.');
  });

  it("CEL d'avant 2018 : aucun impôt retenu, l'écart n'en parle pas", () => {
    const cel = (openingDate: string) =>
      sheet(livret({ type: AccountType.CEL, openingDate, movements: [initial(10000, openingDate)] })).interest[0];
    expect(cel('2015-01-01')).toMatchObject({ taxNote: 'après prélèvements sociaux', taxed: false });
    expect(cel('2019-01-01')).toMatchObject({ taxNote: 'après impôt et prélèvements sociaux', taxed: true });
  });
});

describe('mouvement déjà noté sous un autre nom : « Ce sont ces intérêts », ligne par ligne', () => {
  const noted = () => deposit(livret(), 150, 'Virement banque', '2027-01-04');
  const ldds = () => livret({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS });

  it("le virement devient les intérêts de l'année : hors épargne, daté du 31 décembre, rien ne s'ajoute", () => {
    const a = noted();
    const d = drafts({ claims: { la: a.movements[1].id } });
    expect(stepFilledOnScreen(sheet(a), 'interest', d)).toBe(true);
    const after = save(a, d);
    expect(after.totalAmount).toBe(10150);
    expect(after.movements[1]).toMatchObject({
      id: a.movements[1].id,
      date: '2026-12-31',
      kind: 'adjustment',
      tag: 'interest',
      label: 'Virement banque',
    });
    expect(savedIn(after, '2026-12-01')).toBe(0);
    // Aucun solde n'a été lu : la date du dernier constat ne bouge pas.
    expect(after.balanceCheckedAt).toBe('2026-12-10');
    expect(sheet(after).interest[0]).toMatchObject({ done: true, recorded: 150 });
    expect(sheet(after).balances[0].atYearEnd).toBe(10150);
  });

  it('les autres lignes gardent leur montant tapé', () => {
    const accounts = [noted(), ldds()];
    const r = closingSheetInput(
      buildClosingSheet(data(accounts), 2026, now),
      accounts,
      drafts({ claims: { la: accounts[0].movements[1].id }, credited: { ldds: '148,20' } }),
      TODAY(),
    );
    if ('error' in r) throw new Error(r.error);
    expect(r.input.updates).toMatchObject([
      { accountId: 'la', redate: [{ asInterest: true }] },
      { accountId: 'ldds', interest: 148.2 },
    ]);
  });

  it("mouvement supprimé entre-temps : refus, rien n'est enregistré à moitié", () => {
    const a = noted();
    const r = closingSheetInput(sheet(a), [a], drafts({ claims: { la: a.movements[1].id } }), TODAY());
    if ('error' in r) throw new Error(r.error);
    expect(recordYearClosing({ accounts: [livret()] }, r.input)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/un mouvement a changé entre-temps/),
    });
  });

  it.each([
    ['« Inchangé » coché', drafts({ unchanged: ['la'] })],
    ['intérêts confirmés seuls', drafts({ credited: { la: '150' } })],
    ['solde tapé', drafts({ values: { la: '10 150' } })],
  ])('sans la case, une question avant de les compter deux fois : %s', (_name, d) => {
    const a = noted();
    expect(closingQuestion(sheet(a), [a], d)).toMatchObject({
      title: 'Déjà noté ?',
      message: expect.stringMatching(
        /« Virement banque », 150,00\s€, est déjà noté le 4 janvier.*« Ce sont ces intérêts »/,
      ),
    });
    expect(
      closingQuestion(sheet(a), [a], drafts({ ...d, claims: { la: a.movements[1].id }, credited: {} })),
    ).toBeNull();
  });

  it("un dépôt oublié, tapé avec le solde alors qu'il est noté le 2 janvier : question ; rien ne s'ajoute, pas de question", () => {
    const a = deposit(livret(), 500, 'Virement mensuel', '2027-01-02');
    expect(
      closingQuestion(sheet(a), [a], drafts({ values: { la: '10 500' }, credited: { la: '0' } }))?.message,
    ).toMatch(/« Virement mensuel » \(\+500,00\s€, le 2 janvier\) est déjà noté/);
    expect(closingQuestion(sheet(a), [a], drafts({ values: { la: '10 150' } }))).toBeNull();
    const already = reread(livret(), 10150, '2027-01-05');
    expect(closingQuestion(sheet(already), [already], drafts({ credited: { la: '150' } }))).toBeNull();
  });
});

describe('« Déjà enregistrés », la coche générale', () => {
  it("un montant tapé sur une ligne n'est pas enregistré, et la feuille le dit au lieu de le cacher", () => {
    const d = drafts({ credited: { la: '148,20' } });
    const model = sheet(livret(), NOTED);
    expect(closingSheetInput(model, [livret()], d, TODAY())).toMatchObject({ input: { updates: [] } });
    expect(setAsideCredited(model.interest[0], d)).toBe('148,20');
    expect(stepHasDraft(model, 'interest', d)).toBe(true);
    expect(setAsideCredited(sheet(livret()).interest[0], d)).toBeUndefined();
  });

  it('intérêts bien plus élevés que le calcul, notés en janvier : le solde tapé les désigne, au centime', () => {
    const a = deposit(livret(), 190, 'Virement banque', '2027-01-04');
    const model = sheet(a, NOTED);
    expect(interestEntry(model, model.interest[0], drafts()).noted).toBeNull();
    const after = save(a, drafts({ values: { la: '10 190' } }), NOTED);
    expect(after.totalAmount).toBe(10190);
    expect(interestIn(after)).toBe(190);
  });

  it('plusieurs comptes : le libellé dit que la coche vaut pour tous', () => {
    const label = (accounts: SavingsAccount[]) =>
      buildYearClosing(data(accounts), 2026, now).steps.find(s => s.id === 'interest')!.check?.label;
    expect(label([livret()])).toBe('Déjà enregistrés');
    expect(label([livret(), livret({ id: 'ldds', type: AccountType.LDDS })])).toBe('Tous déjà enregistrés');
  });
});

describe("intérêts et solde du 31 décembre qui ne s'accordent pas", () => {
  it('9 650 € relus, 500 € retirés avant le 31 décembre : une question, puis un retrait de 500 €', () => {
    const a = reread(livret(), 9650, '2027-01-05');
    const alone = closingSheetInput(sheet(a), [a], drafts({ values: { la: '9 650' } }), TODAY());
    expect(alone).toEqual({
      error: expect.stringMatching(
        /À l'étape des intérêts, tapez ce que la banque a crédité \(0 si elle n'a rien versé\), ou corrigez ce solde\.$/,
      ),
    });
    const d = drafts({ values: { la: '9 650' }, credited: { la: '150' } });
    expect(closingQuestion(sheet(a), [a], d)).toMatchObject({
      title: expect.stringMatching(/^Un retrait de 500,00\s€ \?$/),
      message: expect.stringMatching(/Pécule attendait 10\s150,00\s€ au 31 décembre/),
    });
    const after = save(a, d);
    expect(after.totalAmount).toBe(9650);
    expect(balanceAt(after, '2026-12-31')).toBe(9650);
    expect(interestIn(after)).toBe(150);
    // Le retrait est en décembre ; en janvier, il ne s'est rien passé.
    expect(savedIn(after, '2026-12-01')).toBe(-500);
    expect(savedIn(after, '2027-01-01')).toBe(0);
    balanced(after);
  });

  it("petite hausse : jamais prise pour les intérêts, l'étape n'est pas « faite »", () => {
    const model = sheet(livret());
    const d = drafts({ values: { la: '10 020' } });
    expect(closingSheetInput(model, [livret()], d, TODAY())).toEqual({
      error: expect.stringMatching(/ne comprend pas les 150,00\s€/),
    });
    expect([stepFilledOnScreen(model, 'balances', d), stepFilledOnScreen(model, 'interest', d)]).toEqual([
      false,
      false,
    ]);
    const answered = save(livret(), drafts({ values: { la: '10 020' }, credited: { la: '0' } }));
    expect([interestIn(answered), savedIn(answered, '2026-12-01')]).toEqual([0, 20]);
  });
});

describe('une seule réponse : feuille, archive CSV et « Votre année »', () => {
  const yearEndInCsv = (a: SavingsAccount) =>
    yearArchiveCsv(data([a]), 2026).rows.find(r => r[0] === a.name && r[1] === a.type)?.[3];

  it.each([
    ['confirmé', drafts({ unchanged: ['la'] })],
    ['tapé', drafts({ values: { la: '10 150' } })],
  ])('intérêts notés le 5 janvier, solde %s : ils reprennent la date du 31 décembre', (_name, d) => {
    const a = deposit(livret(), 150, 'Intérêts 2026', '2027-01-05');
    const after = save(a, d);
    expect(after.movements.map(m => m.date)).toEqual(['2020-01-01', '2026-12-31']);
    expect(yearEndInCsv(after)).toBe('10150,00');
    expect(balanceAt(after, '2026-12-31')).toBe(sheet(after).balances[0].atYearEnd);
    expect(after.totalAmount).toBe(10150);
  });

  it('une seconde clôture ne change plus rien', () => {
    const once = save(corrected(livret(), 148.2, '2027-01-05'), drafts({ values: { la: '10 148,20' } }));
    expect(sheet(once).balances[0]).toMatchObject({ atYearEnd: 10148.2, done: true });
    expect(sheet(once).interest[0]).toMatchObject({ done: true, recorded: 148.2 });
    const twice = save(once, drafts({ values: { la: '10 148,20' } }));
    expect(twice.movements).toEqual(once.movements);
  });
});

describe("intérêts versés en cours d'année : ils n'appartiennent pas au 31 décembre", () => {
  it('compte à terme payé le 15 janvier : la valeur du 31 décembre ne les comprend pas', () => {
    const cat = livret({ id: 'cat', name: 'Compte à terme', type: AccountType.COMPTE_A_TERME });
    expect(sheet(deposit(cat, 80, 'Intérêts', '2027-01-15')).balances[0]).toMatchObject({
      atYearEnd: 10000,
      lateInterest: [],
    });
  });

  it('livret bancaire payé chaque mois : aucun crédit unique attendu, ni dans la feuille, ni dans « Actualiser »', () => {
    const monthly = ['2026-10-31', '2026-11-30'].reduce(
      (a, day) => deposit(a, 12, 'Intérêts', day),
      livret({ type: AccountType.LIVRET_BANCAIRE }),
    );
    expect(sheet(monthly).interest).toEqual([]);
    expect(sheet(deposit(monthly, 12, 'Intérêts', '2027-01-15')).balances[0].atYearEnd).toBe(10024);
    expect(suggestCreditedInterest(monthly, TODAY(), DEFAULT_FISCAL_CONFIG)).toBeNull();
    // Un Livret A, lui, reçoit toujours ses intérêts le 31 décembre.
    const regulated = ['2026-10-31', '2026-11-30'].reduce((a, day) => deposit(a, 12, 'Intérêts', day), livret());
    expect(sheet(regulated).interest).toHaveLength(1);
  });

  it("assurance vie : les intérêts du fonds euros, notés en janvier, sont ceux de l'année", () => {
    const a = deposit(av(5000), 125, 'Intérêts 2026', '2027-01-20');
    expect(sheet(a).statements[0].atYearEnd).toBe(5125);
  });
});

describe("« Actualiser » : intérêts déjà notés, marqués « Pas de l'épargne »", () => {
  it('ils ne sont pas proposés une seconde fois', () => {
    const noted = deposit(livret(), 150, 'Virement banque', '2027-01-04');
    expect(suggestCreditedInterest(noted, TODAY(), DEFAULT_FISCAL_CONFIG)?.amount).toBe(150);
    expect(
      suggestCreditedInterest(
        toggleMovementAdjustment([noted], 'la', noted.movements[1].id)[0],
        TODAY(),
        DEFAULT_FISCAL_CONFIG,
      ),
    ).toBeNull();
  });
});

describe('versements corrigés : la valeur affichée est celle qui sera enregistrée', () => {
  it('versement oublié, tapé seul : la valeur proposée suit', () => {
    const start = av(5000);
    const d = drafts({ deposits: { av: '300' } });
    expect(proposedValue(sheet(start), sheet(start).statements[0], d)).toBe(5300);
    expect(save(start, d).totalAmount).toBe(5300);
  });

  it('valeur du 31 décembre déjà enregistrée : corriger les versements ne la change pas', () => {
    const valued = save(av(5000), drafts({ values: { av: '5 200' } }));
    const d = drafts({ deposits: { av: '300' } });
    expect(proposedValue(sheet(valued), sheet(valued).statements[0], d)).toBe(5200);
    const after = save(valued, d);
    expect(after).toMatchObject({ totalAmount: 5200, totalDeposits: 5300 });
    expect(sheet(after).statements[0].depositsOfYear).toBe(300);
    balanced(after);
  });

  it("ouvert dans l'année à 5 200 € pour 5 000 € versés, puis un retrait : versements inconnus, rien n'est corrigé", () => {
    const open = av(5200, [], {
      openingDate: '2026-03-01',
      totalDeposits: 5000,
      movements: [initial(5200, '2026-03-01')],
    });
    const after = deposit(open, 520, 'Retrait', '2026-09-01', 'OUT');
    expect(sheet(after).statements[0]).toMatchObject({ depositsUnknown: true, withdrawalsOfYear: 520 });
    expect(sheet(after).statements[0].depositsOfYear).toBeUndefined();
    expect(closingSheetInput(sheet(after), [after], drafts({ deposits: { av: '5 000' } }), TODAY())).toMatchObject({
      input: { updates: [] },
    });
    // Le versement d'ouverture était bien le solde initial : le total est retrouvé malgré le retrait.
    const known = deposit(
      av(5000, [], { openingDate: '2026-03-01', movements: [initial(5000, '2026-03-01')] }),
      500,
      'Retrait',
      '2026-09-01',
      'OUT',
    );
    expect(sheet(known).statements[0]).toMatchObject({ depositsOfYear: 5000, withdrawalsOfYear: 500 });
  });

  it("la correction est datée du versement qu'elle corrige", () => {
    const after = save(
      av(4500, [
        ['2026-03-01', 1200],
        ['2026-06-01', 100],
      ]),
      drafts({ deposits: { av: '1 100' } }),
    );
    expect(after.movements.find(m => m.tag === 'deposit-correction')).toMatchObject({
      date: '2026-03-01',
      amount: 200,
      type: 'OUT',
    });
  });
});

describe('lignes qui se compensent', () => {
  it('supprimer les intérêts mal tapés retire aussi leur reprise : le solde relu reste juste, et « Annuler » les rend', () => {
    const start = reread(livret(), 10150, '2027-01-05');
    const typo = save(start, drafts({ credited: { la: '148' } }));
    const interest = typo.movements.find(m => m.tag === 'interest')!;
    const removed = deleteMovement({ accounts: [typo] }, { accountId: 'la', movementId: interest.id });
    if (!removed.ok) throw new Error(removed.error);
    expect(removed).toMatchObject({ removed: 2, message: 'Mouvement supprimé (2 lignes, solde inchangé)' });
    const after = apply(typo, removed);
    expect(after).toMatchObject({ totalAmount: 10150, movements: start.movements });
    expect(applyPatch({ accounts: [after] }, removed.undo({ accounts: [after] })).accounts![0]).toMatchObject({
      totalAmount: 10150,
      ownedAmount: 10150,
    });
  });

  it("des intérêts qui s'ajoutent au solde restent une ligne ordinaire", () => {
    expect(save(livret(), drafts({ credited: { la: '150' } })).movements.every(m => m.groupId === undefined)).toBe(
      true,
    );
  });

  it('versement corrigé après un retrait : supprimer la correction rend les versements cumulés au centime', () => {
    const start = deposit(av(4500, [['2026-03-01', 1200]]), 570, 'Retrait', '2026-09-01', 'OUT');
    const gains = reread({ ...start, balanceCheckedAt: '2026-06-01' }, 6000, '2026-10-01');
    const after = save(gains, drafts({ deposits: { av: '1 000' } }));
    expect(after.totalDeposits).toBe(Math.round((gains.totalDeposits! - 200) * 100) / 100);
    const removed = deleteMovement(
      { accounts: [after] },
      { accountId: 'av', movementId: after.movements.find(m => m.tag === 'deposit-correction')!.id },
    );
    expect(apply(after, removed).totalDeposits).toBe(gains.totalDeposits);
  });
});

describe('saisie gardée, reprise plus tard', () => {
  it("un champ disparu s'en va ; un montant tapé reste ; « Inchangé » ne vaut que pour le montant confirmé", () => {
    const before = sheet(livret());
    const d = drafts({ unchanged: ['la'], credited: { la: '148,20' }, claims: { la: 'parti' } });
    const amounts = confirmedAmounts(before, d);
    expect(amounts).toEqual({ la: 10148.2 });
    expect(restoreDrafts(before, d, amounts)).toEqual({
      drafts: drafts({ unchanged: ['la'], credited: { la: '148,20' } }),
      changed: [],
    });
    // Un dépôt de décembre noté entre-temps : la coche confirmait un autre montant.
    expect(restoreDrafts(sheet(deposit(livret(), 100, 'Virement', '2026-12-20')), d, amounts)).toEqual({
      drafts: drafts({ credited: { la: '148,20' } }),
      changed: [expect.objectContaining({ accountId: 'la', name: 'Livret A' })],
    });
    // Intérêts enregistrés ailleurs, solde vérifié : plus rien à confirmer.
    const verified = { ...deposit(livret(), 150, 'Intérêts 2026', '2027-01-05'), balanceCheckedAt: '2027-01-05' };
    expect(restoreDrafts(sheet(verified), d, amounts)).toEqual({ drafts: drafts(), changed: [] });
  });

  it('une étape qui contient une saisie est signalée, même déjà faite', () => {
    const valued = save(av(5000), drafts({ values: { av: '5 200' } }));
    const model = sheet(valued);
    expect(model.statements[0].done).toBe(true);
    expect(stepHasDraft(model, 'statements', drafts({ deposits: { av: 'abc' } }))).toBe(true);
    expect(stepHasDraft(model, 'statements', drafts())).toBe(false);
    expect(stepHasDraft(model, 'balances', drafts({ deposits: { av: 'abc' } }))).toBe(false);
  });

  it("versements ou taux illisibles : l'étape n'est pas « faite »", () => {
    const model = sheet(av(5000, [], { interestRate: 2.5 }));
    const ok = drafts({ unchanged: ['av'], rates: { av: '2,6' } });
    expect(stepFilledOnScreen(model, 'statements', ok)).toBe(true);
    expect(stepFilledOnScreen(model, 'statements', { ...ok, deposits: { av: 'abc' } })).toBe(false);
    expect(stepFilledOnScreen(model, 'statements', { ...ok, rates: { av: '26' } })).toBe(false);
  });
});
