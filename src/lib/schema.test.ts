import { describe, it, expect } from 'vitest';
import {
  migrate,
  canonicalize,
  isFromNewerApp,
  validateImport,
  withoutDeviceOnlyFields,
  APP_SCHEMA_VERSION,
} from './schema';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS, TAX_SCALES } from '../constants';
import { buildTaxReturnChecklist } from './taxReturn';
import { generateChaos } from '../test/chaos/generate';
import { makeAccount, makeMovement } from '../test/factories';
import { withholdingCheck } from './withholding';

describe('migrate', () => {
  it('donne un document complet à partir de rien', () => {
    const d = migrate(null);
    expect(d.accounts).toEqual([]);
    expect(d.config.grossAnnual).toBe(45000);
    expect(d.schemaVersion).toBe(APP_SCHEMA_VERSION);
    expect(d.fiscalConfig?.decote?.single).toBe(915);
  });
  it('conserve les champs inconnus (ajoutés par une version plus récente)', () => {
    const d = migrate({ accounts: [], config: { grossAnnual: 30000, futureField: 1 }, futureTop: { a: 1 } });
    expect(d).toMatchObject({ futureTop: { a: 1 }, config: { futureField: 1, grossAnnual: 30000 } });
  });
  it("reprend l'ancien Navigo stocké dans config", () => {
    const d = migrate({ accounts: [], config: { navigoBase: 86.4, navigoRate: 50 } });
    expect(d.workBenefits?.navigo).toEqual({ active: true, basePrice: 86.4, refundRate: 50 });
  });
  it('est idempotente', () => {
    const raw = {
      accounts: [
        {
          id: 'a',
          name: ' Livret  A ',
          institution: 'B',
          type: 'Livret A',
          totalAmount: 1,
          ownedAmount: 1,
          parentalCapital: 0,
        },
      ],
      config: {},
    };
    expect(canonicalize(migrate(raw))).toBe(canonicalize(raw));
  });
  it('ne garde pas la vue courante', () => {
    expect(migrate({ accounts: [], lastView: 'agenda' })).not.toHaveProperty('lastView');
  });
});

describe('canonicalize', () => {
  it("ignore l'ordre des clés, la vue et la clé Gemini", () => {
    const a = { accounts: [], config: { grossAnnual: 1, leisureBudget: 2 }, lastView: 'x' };
    const b = { config: { leisureBudget: 2, grossAnnual: 1, geminiApiKey: 'secret' }, accounts: [] };
    expect(canonicalize(a)).toBe(canonicalize(b));
  });
  it('détecte un vrai changement', () => {
    expect(canonicalize({ accounts: [], config: { grossAnnual: 1 } })).not.toBe(
      canonicalize({ accounts: [], config: { grossAnnual: 2 } }),
    );
  });
});

describe('garde-fous', () => {
  it('repère un fichier écrit par une version plus récente', () => {
    expect(isFromNewerApp({ schemaVersion: APP_SCHEMA_VERSION + 1 })).toBe(true);
    expect(isFromNewerApp({ schemaVersion: APP_SCHEMA_VERSION })).toBe(false);
    expect(isFromNewerApp({})).toBe(false);
  });
  it("schéma v3 : une app d'avant les paies reçues (v2) n'écrit pas ce fichier ; une plus récente ne le défait pas", () => {
    // L'app v2 déjà installée compare au numéro 2 : un fichier v3 est « plus récent », elle
    // refuse d'écrire et demande une mise à jour (useDriveSync, état « outdated »).
    expect(APP_SCHEMA_VERSION).toBe(3);
    expect((migrate({}).schemaVersion ?? 0) > 2).toBe(true);
    const pays = [
      { id: 'p', receivedOn: '2026-10-27', savingsMonth: '2026-11', amount: 2500, lines: [], done: {}, futur: 1 },
    ];
    const v4 = {
      schemaVersion: APP_SCHEMA_VERSION + 1,
      pays,
      config: { paydayDay: 27, payReviewsDone: ['2026-11'] },
      nouveau: { x: 1 },
    };
    expect(isFromNewerApp(v4)).toBe(true);
    const m = migrate(v4) as unknown as Record<string, unknown> & ReturnType<typeof migrate>;
    // Lu pour l'affichage sans rien perdre : paies et champs inconnus gardés, points de paie
    // validés jamais reconvertis (déjà au mois d'épargne).
    expect(m.pays).toEqual(pays);
    expect(m.nouveau).toEqual({ x: 1 });
    expect(m.config.payReviewsDone).toEqual(['2026-11']);
    // Un fichier v3 relu ne bouge plus.
    const v3 = { ...v4, schemaVersion: 3 };
    expect(migrate(migrate(v3))).toEqual(migrate(v3));
    expect(migrate(v3).config.payReviewsDone).toEqual(['2026-11']);
  });
  it("schéma v2 sans liste ni réglage de la paie : rien d'inventé", () => {
    const m = migrate({ schemaVersion: 2, config: { paydayDay: 27, payReviewsDone: ['2026-09'] } });
    expect(m.pays).toEqual([]);
    expect(m.config.payReviewsDone).toEqual(['2026-10']);
    // Sans jour de paie, mois de versement = mois d'épargne (mois civils).
    expect(migrate({ schemaVersion: 2, config: { payReviewsDone: ['2026-09', 'vu'] } }).config.payReviewsDone).toEqual([
      '2026-09',
      'vu',
    ]);
    // Paie le 5 : la paie d'octobre finance octobre.
    expect(
      migrate({ schemaVersion: 2, config: { paydayDay: 5, payReviewsDone: ['2026-12'] } }).config.payReviewsDone,
    ).toEqual(['2026-12']);
    expect(
      migrate({ schemaVersion: 2, config: { paydayDay: 27, payReviewsDone: ['2026-12'] } }).config.payReviewsDone,
    ).toEqual(['2027-01']);
  });
  it('liste de la paie (v2) : reprise par une paie déjà déclarée pour ce mois si elle est vide, sinon la paie gagne', () => {
    const checklist = {
      month: '2026-10',
      lines: [{ key: 's:la', label: 'Livret A', amount: 500, kind: 'saving' }],
      done: { 's:la': { amount: 500 } },
    };
    const empty = { id: 'p', receivedOn: '2026-10-26', savingsMonth: '2026-11', amount: 2500, lines: [], done: {} };
    expect(migrate({ config: { paydayDay: 27 }, pays: [empty], payChecklist: checklist }).pays).toEqual([
      { ...empty, lines: checklist.lines, done: checklist.done },
    ]);
    const filled = { ...empty, lines: [{ key: 's:av', label: 'AV', amount: 300, kind: 'saving' }] };
    expect(migrate({ config: { paydayDay: 27 }, pays: [filled], payChecklist: checklist }).pays).toEqual([filled]);
    // Liste sans mois lisible : laissée telle quelle (rien n'est perdu).
    expect((migrate({ payChecklist: { lines: [] } }) as unknown as Record<string, unknown>).payChecklist).toEqual({
      lines: [],
    });
  });
  it('refuse un import invalide et accepte un fichier correct', () => {
    expect(validateImport('x').length).toBeGreaterThan(0);
    expect(validateImport({ accounts: [{ id: 'a', name: 'A', totalAmount: '<script>' }] }).length).toBe(1);
    expect(validateImport({ accounts: [{ id: 'a', name: 'A', totalAmount: 10 }] })).toEqual([]);
  });
  it('retire la clé Gemini avant tout envoi', () => {
    const d = withoutDeviceOnlyFields(migrate({ accounts: [], config: { geminiApiKey: 'k', pickerApiKey: 'p' } }));
    expect(d.config).not.toHaveProperty('geminiApiKey');
    expect(d.config.pickerApiKey).toBe('p');
  });
});

describe('mois des fiches de paie (relecture du lot 1.6)', () => {
  const slip = (id: string, period: unknown, netTaxable = 2000) => ({
    id,
    fileId: '',
    fileName: 'f.pdf',
    addedAt: '2026-02-01',
    reviewed: true,
    extracted: { period, netTaxable, incomeTaxWithheld: 100 },
  });

  it('« 01/2026 » devient « 2026-01 » ; un mois illisible ou impossible reste tel quel, à corriger', () => {
    const doc = migrate({
      payslips: [
        slip('a', '01/2026'),
        slip('b', 'août 2026'),
        slip('c', 'inconnu'),
        slip('d', '08/2062'),
        slip('e', '2026-03'),
        slip('f', undefined),
      ],
    });
    expect(doc.payslips.map(p => p.extracted.period)).toEqual([
      '2026-01',
      '2026-08',
      'inconnu',
      '08/2062',
      '2026-03',
      undefined,
    ]);
    expect(doc.payslips[0]).toMatchObject({
      id: 'a',
      reviewed: true,
      extracted: { netTaxable: 2000, incomeTaxWithheld: 100 },
    });
    // Rejouée, la migration ne change plus rien.
    expect(migrate(doc).payslips).toEqual(doc.payslips);
  });

  it('une seule réponse : la déclaration et le prélèvement à la source comptent les mêmes mois', () => {
    const doc = migrate({ payslips: [1, 2, 3, 4].map(m => slip(String(m), `0${m}/2026`)) });
    expect(withholdingCheck(doc.payslips, [], DEFAULT_FISCAL_CONFIG, 2026)).toMatchObject({ months: 4 });
    expect(buildTaxReturnChecklist(doc, 2026).find(l => l.id === 'salary')).toMatchObject({ amount: 8000 });
  });
});

describe('migrate : fichier abîmé', () => {
  const acc = (over: Record<string, unknown>) => ({
    id: 'a',
    name: 'Livret A',
    institution: 'B',
    type: 'Livret A',
    ...over,
  });

  it('reconstitue un montant illisible et garde total = part propre + parents', () => {
    const [a] = migrate({ accounts: [acc({ totalAmount: 1000, ownedAmount: 'abc', parentalCapital: 400 })] }).accounts;
    expect(a.ownedAmount).toBe(600);
    expect(a.totalAmount).toBe(1000);
  });

  it('parts à plus de deux décimales : le total est la somme des parts arrondies, et une relecture ne change rien', () => {
    // 10,004 + 10,004 : deux parts de 10,00 €, donc 20,00 € (et non 20,01 €).
    const once = migrate({
      accounts: [
        acc({ ownedAmount: 10.004, parentalCapital: 10.004 }),
        acc({ id: 'b', ownedAmount: -25657.394999999953, parentalCapital: 1.8e-12 }),
      ],
    });
    expect(once.accounts.map(a => [a.ownedAmount, a.parentalCapital, a.totalAmount])).toEqual([
      [10, 10, 20],
      [-25657.4, 0, -25657.4],
    ]);
    expect(migrate(once)).toEqual(once);
  });

  it('accepte un montant écrit en texte et recalcule un total incohérent', () => {
    const [a] = migrate({ accounts: [acc({ totalAmount: 5, ownedAmount: '12.5', parentalCapital: 0 })] }).accounts;
    expect(a.ownedAmount).toBe(12.5);
    expect(a.totalAmount).toBe(12.5);
  });

  it('ne laisse passer aucun NaN ni Infinity', () => {
    const [a] = migrate({
      accounts: [
        acc({ ownedAmount: Number.NaN, parentalCapital: Number.POSITIVE_INFINITY, interestRate: 'x', ceiling: 22950 }),
      ],
    }).accounts;
    expect(a.ownedAmount).toBe(0);
    expect(a.parentalCapital).toBe(0);
    expect(a.totalAmount).toBe(0);
    expect(a.interestRate).toBeUndefined();
    expect(a.ceiling).toBe(22950);
  });

  it('écarte les mouvements illisibles et garde les autres, champs inconnus compris', () => {
    const movements = [
      { id: '1', date: '2026-01-02', amount: 50, type: 'IN', futur: 'x' },
      { id: '2', date: '2026-01-03', amount: 'NaN', type: 'IN' },
      { id: '3', date: '2026-01-04', amount: 10, type: 'AUTRE' },
      { id: '4', amount: 10, type: 'OUT' },
      null,
      { id: '5', date: '2026-01-05', amount: '20', type: 'OUT' },
    ];
    const [a] = migrate({ accounts: [acc({ ownedAmount: 30, parentalCapital: 0, movements })] }).accounts;
    expect(a.movements!.map(m => m.id)).toEqual(['1', '5']);
    expect(a.movements![1].amount).toBe(20);
    expect((a.movements![0] as unknown as Record<string, unknown>).futur).toBe('x');
  });

  it('ignore les entrées de comptes qui ne sont pas des objets', () => {
    const accounts = migrate({ accounts: [null, 'x', acc({ ownedAmount: 1, parentalCapital: 0 })] }).accounts;
    expect(accounts).toHaveLength(1);
  });

  it("est stable : migrer deux fois donne le même résultat (pas d'écriture inutile à l'ouverture)", () => {
    const raw = {
      accounts: [
        acc({
          totalAmount: 1000,
          ownedAmount: 'abc',
          parentalCapital: 400,
          movements: [{ id: '1', date: '2026-01-02', amount: '5', type: 'IN' }],
        }),
      ],
    };
    expect(canonicalize(migrate(raw))).toBe(canonicalize(raw));
  });

  it("écarte les points d'historique illisibles au lieu de planter", () => {
    const m = migrate({
      accounts: [],
      history: [
        {},
        null,
        { date: 1 },
        'x',
        { date: '2026-01-05', totalAmount: 'abc', ownedAmount: 1 },
        { date: '2026-02-01', totalAmount: '200', ownedAmount: 150, futur: 1 },
      ],
      expensesHistory: [null, { date: {} }, { total: 3 }, { date: '2026-03-01', total: 42 }],
    });
    expect(m.history).toEqual([{ date: '2026-02-01', totalAmount: 200, ownedAmount: 150, futur: 1 }]);
    expect(m.expensesHistory).toEqual([{ date: '2026-03-01', total: 42 }]);
  });

  it('complète des paramètres fiscaux incomplets ou abîmés, sans perdre les champs inconnus', () => {
    const f = migrate({
      accounts: [],
      fiscalConfig: {
        salaryChargesRate: 'x',
        ceilings: { livretA: 30000, lep: 'abc' },
        taxBrackets: [],
        futur: 'garde',
        lepHouseholdParts: '1.5',
        decote: 'x',
      },
    }).fiscalConfig!;
    expect(f.salaryChargesRate).toBe(DEFAULT_FISCAL_CONFIG.salaryChargesRate);
    expect(f.ceilings).toEqual({ ...DEFAULT_FISCAL_CONFIG.ceilings, livretA: 30000 });
    const past = { key: 'livretA', amount: 20000, replacedOn: '2026-03-10' };
    const ceilingsHistory = [
      past,
      { ...past, key: 'pea' },
      { ...past, amount: 0 },
      { ...past, replacedOn: 'hier' },
      null,
    ];
    expect(migrate({ accounts: [], fiscalConfig: { ceilingsHistory } }).fiscalConfig!.ceilingsHistory).toEqual([past]);
    expect(migrate({ accounts: [], fiscalConfig: { ceilingsHistory: 'x' } }).fiscalConfig).not.toHaveProperty(
      'ceilingsHistory',
    );
    // Un plafond à 0 € (champ vidé avant décembre 2026) s'affichait « 0 € » alors que les calculs prenaient la vraie valeur.
    expect(
      migrate({ accounts: [], fiscalConfig: { ceilings: { livretA: 0, ldds: -5, lep: 9000 } } }).fiscalConfig!.ceilings,
    ).toEqual({ ...DEFAULT_FISCAL_CONFIG.ceilings, lep: 9000 });
    expect(f.legalMaturity).toEqual(DEFAULT_FISCAL_CONFIG.legalMaturity);
    expect(f.taxBrackets).toEqual(DEFAULT_FISCAL_CONFIG.taxBrackets);
    // Tranches illisibles remplacées : la décote et l'abattement sont de la même année qu'elles.
    expect(f.decote).toEqual(DEFAULT_FISCAL_CONFIG.decote);
    expect(f.standardAllowanceCap).toBe(DEFAULT_FISCAL_CONFIG.standardAllowanceCap);
    const junk = migrate({ accounts: [], fiscalConfig: { taxBrackets: [{ limit: 'x' }] } }).fiscalConfig!;
    expect(junk.decote).toEqual(DEFAULT_FISCAL_CONFIG.decote);
    const { brackets } = TAX_SCALES[1];
    expect(migrate({ accounts: [], fiscalConfig: { taxBrackets: brackets } }).fiscalConfig!.decote).toEqual(
      TAX_SCALES[1].decote,
    );
    expect(f.lepHouseholdParts).toBe(1.5);
    expect((f as unknown as Record<string, unknown>).futur).toBe('garde');
    // Un champ facultatif absent le reste : son absence a un sens (barème saisi à la main…).
    expect(f.taxScaleYear).toBeUndefined();
    expect(f.lepIncomeCeiling).toBeUndefined();
  });

  it('garde un barème lisible, limite infinie comprise, et écarte les tranches illisibles', () => {
    const brackets = [{ limit: 10000, rate: 0 }, { limit: 'x', rate: 0.1 }, null, { limit: null, rate: 0.3 }];
    const f = migrate({
      accounts: [],
      fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, taxBrackets: brackets },
    }).fiscalConfig!;
    expect(f.taxBrackets).toEqual([
      { limit: 10000, rate: 0 },
      { limit: null, rate: 0.3 },
    ]);
  });

  it('complète des avantages salariaux incomplets ou abîmés', () => {
    const wb = migrate({
      accounts: [],
      workBenefits: {
        navigo: { active: false },
        mutuelle: 'x',
        mealVouchers: { faceValue: '12', employerRate: null },
        futur: 2,
      },
    }).workBenefits!;
    expect(wb.navigo).toEqual({ ...DEFAULT_WORK_BENEFITS.navigo, active: false });
    expect(wb.mutuelle).toEqual(DEFAULT_WORK_BENEFITS.mutuelle);
    expect(wb.mealVouchers).toEqual({ ...DEFAULT_WORK_BENEFITS.mealVouchers, faceValue: 12 });
    expect((wb as unknown as Record<string, unknown>).futur).toBe(2);
  });

  it('ne plante sur aucune forme de fichier, et reste idempotente', () => {
    const junk: unknown[] = [null, 0, 'x', [], {}, { a: 1 }, [null], { toString: 1 }];
    const fields = [
      'accounts',
      'history',
      'expensesHistory',
      'expenses',
      'goals',
      'payslips',
      'subscriptions',
      'donations',
      'recurringMovements',
      'fiscalConfig',
      'workBenefits',
      'config',
      'payChecklist',
      'parentalRestitution',
      'activePayslipId',
    ];
    for (const field of fields)
      for (const v of junk) {
        const raw = { [field]: v };
        const m = migrate(raw);
        expect(m.fiscalConfig!.taxBrackets.length).toBeGreaterThan(0);
        expect(typeof m.workBenefits!.navigo.active).toBe('boolean');
        expect(Number.isFinite(m.config.grossAnnual)).toBe(true);
        expect(canonicalize(migrate(m))).toBe(canonicalize(raw));
      }
  });
});

describe('migrate : compte courant de la paie (refonte du Pilotage)', () => {
  const pay = (over: Record<string, unknown>) => ({
    id: 'pay-2026-11',
    receivedOn: '2026-10-27',
    savingsMonth: '2026-11',
    amount: 2000,
    lines: [],
    done: {},
    ...over,
  });

  it('nature de l’argent reçu : gardée sur un versement en plus, retirée ailleurs ou illisible', () => {
    expect(migrate({ pays: [pay({ kind: 'extra', nature: 'gift' })] }).pays![0].nature).toBe('gift');
    expect('nature' in migrate({ pays: [pay({ kind: 'extra', nature: 'loterie' })] }).pays![0]).toBe(false);
    expect('nature' in migrate({ pays: [pay({ nature: 'refund' })] }).pays![0]).toBe(false);
    // Ancien versement sans nature : valide tel quel (il se lit « Autre »).
    expect(migrate({ pays: [pay({ kind: 'extra' })] }).pays![0]).toEqual(pay({ kind: 'extra' }));
  });

  it('garde un solde lisible, champs inconnus compris ; une ancienne paie sans solde reste telle quelle', () => {
    const ok = { before: 30, seen: 2030, source: 'typed', note: 'banque' };
    expect(migrate({ pays: [pay({ balance: ok })] }).pays![0].balance).toEqual(ok);
    expect(migrate({ pays: [pay({ balance: { before: -50, source: 'estimated' } })] }).pays![0].balance).toEqual({
      before: -50,
      source: 'estimated',
    });
    expect('balance' in migrate({ pays: [pay({})] }).pays![0]).toBe(false);
  });

  it('écarte un solde illisible, retire un solde vu illisible, une source inconnue vaut « inconnu »', () => {
    expect('balance' in migrate({ pays: [pay({ balance: { before: 'beaucoup', source: 'typed' } })] }).pays![0]).toBe(
      false,
    );
    expect('balance' in migrate({ pays: [pay({ balance: 30 })] }).pays![0]).toBe(false);
    expect(
      migrate({ pays: [pay({ balance: { before: 30, seen: Number.NaN, source: 'typed' } })] }).pays![0].balance,
    ).toEqual({ before: 30, source: 'typed' });
    expect(migrate({ pays: [pay({ balance: { before: 30, source: 'deviné' } })] }).pays![0].balance).toEqual({
      before: 30,
      source: 'unknown',
    });
  });

  it('champs ajoutés avec le lot 1.9 : gardés s’ils sont lisibles, sinon la coche et le solde se lisent comme avant', () => {
    const good = { before: 400, seen: 2089.55, source: 'typed', withPay: true, debited: 310.45 };
    expect(migrate({ pays: [pay({ balance: good })] }).pays![0].balance).toEqual(good);
    expect(migrate({ pays: [pay({ balance: { ...good, withPay: 'oui', debited: -1 } })] }).pays![0].balance).toEqual({
      before: 400,
      seen: 2089.55,
      source: 'typed',
    });
    const done = (d: unknown) => migrate({ pays: [pay({ done: { 't:e:loyer': d } })] }).pays![0].done;
    const at = '2026-10-28T18:00:00.000Z';
    const noted = (balanceNotedAt: unknown) =>
      migrate({
        accounts: [
          {
            id: 'cc',
            name: 'CC',
            type: 'COMPTE_COURANT',
            totalAmount: 10,
            ownedAmount: 10,
            parentalCapital: 0,
            movements: [],
            balanceNotedAt,
          },
        ],
      }).accounts[0].balanceNotedAt;
    expect([noted(at), noted('hier'), noted(12)]).toEqual([at, undefined, undefined]);
    expect(done({ amount: 800, on: '2026-10-28', at, note: 'x' })).toEqual({
      't:e:loyer': { amount: 800, on: '2026-10-28', at, note: 'x' },
    });
    for (const bad of ['hier soir', '2026-10-28', 1793210400000])
      expect(done({ amount: 800, on: '28/10/2026', at: bad })).toEqual({ 't:e:loyer': { amount: 800 } });
    expect(done('fait')).toEqual({});
  });

  it("garde le compte où arrive la paie s'il est lisible ; le solde de départ garde la clé leisureBudget", () => {
    expect(migrate({ config: { payAccountId: 'cc' } }).config.payAccountId).toBe('cc');
    expect('payAccountId' in migrate({ config: { payAccountId: '' } }).config).toBe(false);
    expect('payAccountId' in migrate({ config: { payAccountId: 42 } }).config).toBe(false);
    // Fiche dont la hausse est traitée : même contrôle (AUDIT-TEST-03).
    expect(migrate({ config: { payRaiseSeen: 'fiche-1' } }).config.payRaiseSeen).toBe('fiche-1');
    expect('payRaiseSeen' in migrate({ config: { payRaiseSeen: '' } }).config).toBe(false);
    expect('payRaiseSeen' in migrate({ config: { payRaiseSeen: 42 } }).config).toBe(false);
    expect(migrate({ config: { leisureBudget: 400 } }).config.leisureBudget).toBe(400);
  });
});

describe('migrate : retraits prévus (« J’ai besoin d’argent »)', () => {
  const plan = { id: 'p1', date: '2026-11-16', needDate: '2026-11-20', lines: [{ accountId: 'la', amount: 800 }] };
  it('garde un retrait prévu lisible, retire le reste, sans changer de version', () => {
    const ok = migrate({ config: { plannedWithdrawals: [plan, { id: 'abîmé' }] } });
    expect(ok.config.plannedWithdrawals).toEqual([plan]);
    expect(ok.schemaVersion).toBe(migrate({}).schemaVersion);
    expect('plannedWithdrawals' in migrate({ config: { plannedWithdrawals: [{ id: 'abîmé' }] } }).config).toBe(false);
    expect('plannedWithdrawals' in migrate({ config: { plannedWithdrawals: 'non' } }).config).toBe(false);
    expect('plannedWithdrawals' in migrate({ config: {} }).config).toBe(false);
  });
});

describe('migrate : objectifs annuels (clôture de l’année)', () => {
  it('garde les années « AAAA » à montant positif, retire le reste, sans changer de version', () => {
    const ok = migrate({ config: { yearGoals: { 2027: 9000, 2028: -5, abc: 100, 2029: 'beaucoup', 2030: 0 } } });
    expect(ok.config.yearGoals).toEqual({ 2027: 9000 });
    expect(ok.schemaVersion).toBe(migrate({}).schemaVersion);
    expect('yearGoals' in migrate({ config: { yearGoals: { 2027: Number.NaN } } }).config).toBe(false);
    expect('yearGoals' in migrate({ config: { yearGoals: 'non' } }).config).toBe(false);
    expect('yearGoals' in migrate({ config: {} }).config).toBe(false);
  });
});

describe("migrate : soldes des avis d'imposition", () => {
  it('garde les soldes valides, retire le reste, sans changer de version', () => {
    const ok = migrate({
      config: {
        taxNoticeBalances: {
          2025: { kind: 'due', amount: 320.456, date: '2026-12-15' },
          2024: { kind: 'refund', amount: 150, date: '2025-02-30' },
          2023: { kind: 'autre', amount: 10 },
          2022: { kind: 'due', amount: -1 },
          abc: { kind: 'due', amount: 5 },
        },
      },
    });
    expect(ok.config.taxNoticeBalances).toEqual({
      2025: { kind: 'due', amount: 320.46, date: '2026-12-15' },
      2024: { kind: 'refund', amount: 150 },
    });
    expect(ok.schemaVersion).toBe(migrate({}).schemaVersion);
    expect('taxNoticeBalances' in migrate({ config: { taxNoticeBalances: 'non' } }).config).toBe(false);
    expect('taxNoticeBalances' in migrate({ config: {} }).config).toBe(false);
  });
});

describe('migrate : envies', () => {
  const wish = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    name: `Envie ${id}`,
    price: 40,
    priceDate: '2026-11-01',
    category: 'Livres',
    ...over,
  });

  it("garde absente une liste d'envies absente, sans changer de version", () => {
    const d = migrate({});
    expect('wishes' in d).toBe(false);
    expect('wishCategories' in d.config).toBe(false);
    expect(d.schemaVersion).toBe(APP_SCHEMA_VERSION);
    expect(APP_SCHEMA_VERSION).toBe(3);
  });

  it('nettoie la liste : entrées illisibles écartées, lien non http(s) retiré', () => {
    const d = migrate({
      wishes: [
        wish('ok', { url: 'https://exemple.fr/livre', note: 'Poche' }),
        wish('nom', { name: '' }),
        wish('lien', { url: 'javascript:alert(1)' }),
        'pas un objet',
        null,
      ],
    });
    expect(d.wishes?.map(w => w.id)).toEqual(['ok', 'lien']);
    expect(d.wishes?.[0]).toMatchObject({ url: 'https://exemple.fr/livre', note: 'Poche' });
    expect(d.wishes?.[1].url).toBeUndefined();
  });

  it("une envie sans prix reste (à compléter) ; un prix illisible est retiré avec sa date, l'envie reste", () => {
    const d = migrate({
      wishes: [
        { id: 'sans', name: 'Valise', category: 'Loisirs' },
        wish('inf', { price: Number.POSITIVE_INFINITY }),
        wish('neg', { price: -5 }),
        wish('date', { priceDate: '2026-13-01' }),
        wish('bon'),
      ],
    });
    expect(d.wishes?.map(w => w.id)).toEqual(['sans', 'inf', 'neg', 'date', 'bon']);
    for (const w of d.wishes!.slice(0, 4)) {
      expect('price' in w).toBe(false);
      expect('priceDate' in w).toBe(false);
    }
    expect(d.wishes?.[4]).toMatchObject({ price: 40, priceDate: '2026-11-01' });
    expect(d.schemaVersion).toBe(APP_SCHEMA_VERSION);
  });

  it("une liste qui n'en est pas une est retirée ; une liste vide reste vide", () => {
    expect('wishes' in migrate({ wishes: 'non' })).toBe(false);
    expect(migrate({ wishes: [] }).wishes).toEqual([]);
  });

  it('nettoie les catégories : noms propres, sans doublon, retirées si rien de lisible', () => {
    expect(migrate({ config: { wishCategories: [' Maison ', 'maison', 3, 'Voyages'] } }).config.wishCategories).toEqual(
      ['Maison', 'Voyages'],
    );
    expect('wishCategories' in migrate({ config: { wishCategories: [1, ''] } }).config).toBe(false);
    expect('wishCategories' in migrate({ config: { wishCategories: 'Maison' } }).config).toBe(false);
  });

  it('est stable (pas d’écriture inutile à l’ouverture) et se retrouve dans la forme comparable', () => {
    const raw = {
      wishes: [wish('a', { url: 'https://exemple.fr' }), wish('b', { boughtAt: '2026-10-10', boughtPrice: 35 })],
      config: { wishCategories: ['Livres', 'Maison'] },
    };
    const once = migrate(raw);
    expect(migrate(once)).toEqual(once);
    expect(canonicalize(once)).toBe(canonicalize(raw));
    expect(canonicalize(raw)).not.toBe(canonicalize({ ...raw, wishes: [wish('a')] }));
  });

  it("garde l'envie achetée avec sa date et son prix payé", () => {
    expect(migrate({ wishes: [wish('b', { boughtAt: '2026-10-10', boughtPrice: 35 })] }).wishes?.[0]).toMatchObject({
      boughtAt: '2026-10-10',
      boughtPrice: 35,
    });
  });

  it('nettoie `currentReading` des paies : garde un constat valide, écarte un constat illisible', () => {
    const d = migrate({
      pays: [
        {
          id: 'p1',
          receivedOn: '2026-10-27',
          savingsMonth: '2026-11',
          amount: 2000,
          lines: [],
          done: {},
          currentReading: {
            accountId: 'cc',
            date: '2026-10-28',
            stays: 630.004,
            movementId: 'm1',
            checkedBefore: '2026-10-20',
          },
        },
        {
          id: 'p2',
          receivedOn: '2026-11-27',
          savingsMonth: '2026-12',
          amount: 2000,
          lines: [],
          done: {},
          currentReading: { accountId: '', date: 'date-cassée', stays: 'NaN' },
        },
      ],
    });
    expect(d.pays?.[0].currentReading).toEqual({
      accountId: 'cc',
      date: '2026-10-28',
      stays: 630,
      movementId: 'm1',
      checkedBefore: '2026-10-20',
    });
    expect(d.pays?.[1].currentReading).toBeUndefined();
  });

  it('répare une date de mouvement vide ou inexistante au calendrier par le jour de la dernière sauvegarde (AUDIT-DATA-04)', () => {
    const raw = {
      lastWrite: { savedAt: '2026-12-24T18:30:00.000Z', deviceId: 'd1' },
      accounts: [
        {
          id: 'la',
          name: 'Livret A',
          institution: 'B',
          type: 'Livret A',
          ownedAmount: 300,
          parentalCapital: 0,
          totalAmount: 300,
          movements: [
            { id: 'm1', date: '', amount: 200, label: 'Dépôt', type: 'IN' },
            { id: 'm2', date: '2026-02-31', amount: 100, label: 'Dépôt', type: 'IN' },
          ],
        },
      ],
    };
    const once = migrate(raw);
    expect(once.accounts[0].movements.map(m => m.date)).toEqual(['2026-12-24', '2026-12-24']);
    expect(migrate(once)).toEqual(once);
  });
});

describe('migrate : une date mal tapée ne fait pas perdre la donnée', () => {
  const line = { accountId: 'a', amount: 120 };

  it('garde une paie, un retrait prévu, une avance et une envie datés hors des années habituelles', () => {
    const doc = migrate({
      accounts: [],
      pays: [
        { id: 'p', receivedOn: '1026-12-27', savingsMonth: '2027-01', amount: 2100, lines: [], done: {} },
        {
          id: 'q',
          receivedOn: '2026-11-27',
          savingsMonth: '2026-12',
          amount: 2100,
          lines: [],
          done: {},
          currentReading: { accountId: 'a', date: '2206-11-27', stays: 300, checkedBefore: '1026-11-20' },
        },
      ],
      advances: [{ id: 'v', kind: 'work', amount: 40, date: '1999-12-31', settledOn: '2206-01-05' }],
      wishes: [{ id: 'w', name: 'Vélo', price: 640.2, priceDate: '2206-10-01', addedAt: '1999-10-01' }],
      config: { plannedWithdrawals: [{ id: 'r', date: '2026-12-01', needDate: '2206-02-01', lines: [line] }] },
    });
    expect(doc.pays?.map(p => p.receivedOn)).toEqual(['1026-12-27', '2026-11-27']);
    expect(doc.pays?.[1]?.currentReading).toEqual({
      accountId: 'a',
      date: '2206-11-27',
      stays: 300,
      checkedBefore: '1026-11-20',
    });
    expect(doc.advances?.[0]).toMatchObject({ date: '1999-12-31', settledOn: '2206-01-05' });
    expect(doc.wishes?.[0]).toMatchObject({ price: 640.2, priceDate: '2206-10-01', addedAt: '1999-10-01' });
    expect(doc.config.plannedWithdrawals?.[0]?.needDate).toBe('2206-02-01');
  });

  it("écarte toujours ce qui n'est pas une date", () => {
    const doc = migrate({
      accounts: [],
      pays: [{ id: 'p', receivedOn: 'hier', amount: 2100, lines: [], done: {} }],
      advances: [{ id: 'v', kind: 'work', amount: 40, date: '2026-02-31' }],
      config: { plannedWithdrawals: [{ id: 'r', date: '2026-12-01', needDate: '', lines: [line] }] },
    });
    expect(doc.pays ?? []).toEqual([]);
    expect(doc.advances ?? []).toEqual([]);
    expect(doc.config.plannedWithdrawals).toBeUndefined();
  });
});

describe('migrate : un mouvement sain n’est pas recopié', () => {
  const sound = makeMovement({ id: 'm1', date: '2026-03-01', amount: 12.34, linkId: 'l1', depositsDelta: -3.21 });
  const accountWith = (movements: unknown[]) => ({ accounts: [{ ...makeAccount({ id: 'c1' }), movements }] });
  it('le même objet est rendu, et le fichier lu n’est jamais modifié', () => {
    const raw = accountWith([sound]);
    const before = JSON.stringify(raw);
    expect(migrate(raw).accounts[0]?.movements[0]).toBe(sound);
    expect(JSON.stringify(raw)).toBe(before);
  });
  it.each([
    ['montant en texte', { amount: '12,34' }, { amount: 12.34 }],
    ['identifiant absent', { id: '' }, { id: 'c1:mouvement-1' }],
    ['libellé illisible', { label: 3 }, { label: '' }],
    ['lien vide', { linkId: '' }, { linkId: undefined }],
    ['effet sur les versements en texte', { depositsDelta: '-3.211' }, { depositsDelta: -3.21 }],
    ['effet sur les versements illisible', { depositsDelta: 'x' }, { depositsDelta: undefined }],
    ['marque PER illisible', { fromPer: 'oui' }, { fromPer: undefined }],
  ])('%s : une copie corrigée, l’original intact', (_nom, broken, fixed) => {
    const line = { ...sound, ...broken };
    const before = JSON.stringify(line);
    const [out] = migrate(accountWith([line])).accounts[0]?.movements ?? [];
    expect(out).not.toBe(line);
    expect(out).toEqual({ ...sound, ...fixed });
    expect(JSON.stringify(line)).toBe(before);
  });
  it('forme comparable : identique, que les mouvements soient déjà connus ou relus d’un fichier', () => {
    const doc = migrate(generateChaos({ seed: 2, movements: 300 }));
    const first = canonicalize(doc);
    expect(canonicalize(doc)).toBe(first);
    expect(canonicalize(JSON.parse(JSON.stringify(doc)))).toBe(first);
    const [a, ...rest] = doc.accounts;
    const m = a?.movements[0];
    if (!a || !m) throw new Error('document d’essai vide');
    const changed = {
      ...doc,
      accounts: [{ ...a, movements: [{ ...m, label: 'autre' }, ...a.movements.slice(1)] }, ...rest],
    };
    expect(canonicalize(changed)).not.toBe(first);
    expect(canonicalize(changed)).toBe(canonicalize(JSON.parse(JSON.stringify(changed))));
  });
});
