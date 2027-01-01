import { describe, it, expect } from 'vitest';
import { computeReminders, parisCivilDate, applyDiscreetMode, isDiscreet, Reminder } from '../src/reminders';
import { isReminderEnabled } from '../../src/lib/notificationPrefs';
import { quietInRespite } from '../../src/lib/motivation';
import { AccountType, GlobalAppData } from '../../src/types';
import { migrate } from '../../src/lib/schema';
import { DEFAULT_FISCAL_CONFIG } from '../../src/constants';
import { monthSummary } from '../../src/lib/monthSummary';

const base = (over: Partial<GlobalAppData> = {}): GlobalAppData => ({
  accounts: [],
  expenses: [],
  history: [],
  config: {
    grossAnnual: 0,
    leisureBudget: 0,
    projectSavings: 0,
    taxRateManual: 0,
    extraMonthlyIncome: 0,
    rfrByYear: { '2025': 10000 },
  },
  ...over,
});
const APP = 'https://example.github.io/app/';
// Paie habituelle connue (fiche de paie de référence) : la règle de la paie ne place que ce
// que la paie permet. Chaque jeu de test qui fixe un montant d'épargne a la paie qui le couvre.
const salary = (netPaid: number): Partial<GlobalAppData> => ({
  payslips: [
    { id: 'ref', fileId: 'f', fileName: 'fiche.pdf', addedAt: '2026-01-01', reviewed: true, extracted: { netPaid } },
  ] as GlobalAppData['payslips'],
  activePayslipId: 'ref',
});

describe('fichier au champ illisible (AUDIT-DATA-11)', () => {
  it('la tournée finit tout de suite, et rappelle les abonnements lisibles', () => {
    const sub = (over: object) => ({
      id: 's',
      name: 'Salle',
      amount: 30,
      debitAccount: 'BP',
      frequency: 'monthly',
      anchorDate: '2026-09-29',
      active: true,
      ...over,
    });
    const data = migrate({
      ...base(),
      subscriptions: [
        sub({ anchorDate: '29/09/2026' }),
        sub({ id: 't', frequency: 'mensuel' }),
        sub({ id: 'u', name: 'Presse' }),
      ],
      recurringMovements: [{ id: 'r', accountId: null, amount: 'x', dayOfMonth: 'cinq', active: true }],
      donations: [{ date: 3 }],
      payslips: [{ extracted: 4 }],
      config: { ...base().config, taxNoticeBalances: { 2026: { amount: 100, dueDate: '2026-13-45' } } },
    });
    const began = performance.now();
    const debits = computeReminders(data, new Date(2026, 8, 28, 9), APP).filter(r =>
      /Salle|Presse/.test(JSON.stringify(r.message)),
    );
    expect(debits).toHaveLength(1);
    expect(JSON.stringify(debits[0].message)).toContain('Presse');
    expect(performance.now() - began).toBeLessThan(1000);
  });
});

describe('computeReminders', () => {
  const livret = {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    totalAmount: 1000,
    ownedAmount: 1000,
    parentalCapital: 0,
    interestRate: 3,
    movements: [{ id: 'm', date: '2026-09-20', amount: 10, label: 'x', type: 'IN' as const }],
    balanceCheckedAt: '2026-09-20',
  };

  it("n'envoie rien quand rien n'est à signaler", () => {
    expect(computeReminders(base({ accounts: [livret] }), new Date(2026, 8, 28, 9), APP)).toEqual([]);
  });

  it('annonce une échéance récurrente due, avec une clé propre au mois', () => {
    const data = base({
      accounts: [livret],
      recurringMovements: [
        { id: 'r1', accountId: 'la', amount: 200, type: 'IN', label: 'Épargne auto', dayOfMonth: 5, active: true },
      ],
    });
    const r = computeReminders(data, new Date(2026, 8, 28, 9), APP);
    expect(r).toHaveLength(1);
    expect(r[0].key).toBe('recurring:r1:2026-09');
    expect(r[0].message.body).toContain('Livret A');
  });

  it('signale la révision des taux dans sa fenêtre', () => {
    const r = computeReminders(base({ accounts: [livret] }), new Date(2026, 1, 10, 9), APP);
    expect(r.map(x => x.key)).toContain('rates:2026-02');
  });

  it("n'annonce les intérêts parentaux qu'en décembre, et seulement s'il y en a", () => {
    const withParents = {
      ...livret,
      totalAmount: 2000,
      ownedAmount: 1000,
      parentalCapital: 1000,
      movements: [{ id: 'm', date: '2026-12-01', amount: 1, label: 'x', type: 'IN' as const }],
    };
    const dec = computeReminders(base({ accounts: [withParents] }), new Date(2026, 11, 15, 9), APP);
    expect(dec.map(x => x.key)).toContain('parental:2026');
    const nov = computeReminders(base({ accounts: [withParents] }), new Date(2026, 10, 15, 9), APP);
    expect(nov.map(x => x.key)).not.toContain('parental:2026');
  });

  it('intérêts de la part des parents : un compte vidé puis supprimé dans l’année y compte encore', () => {
    const line = (id: string, date: string, amount: number, type: 'IN' | 'OUT') => ({
      id,
      date,
      amount,
      label: 'x',
      type,
      kind: 'parental' as const,
    });
    const gone = {
      ...livret,
      id: 'g',
      interestRate: 2,
      openingDate: '2020-01-01',
      totalAmount: 0,
      ownedAmount: 0,
      parentalCapital: 0,
      movements: [line('a', '2024-01-01', 2400, 'IN'), line('b', '2026-10-01', 2400, 'OUT')],
    };
    const december = (over: Partial<GlobalAppData>) =>
      computeReminders(base(over), new Date(2026, 11, 15, 9), APP).find(x => x.key === 'parental:2026')?.message.body;
    expect(december({ accounts: [livret, gone] })).toMatch(/environ 36\s€/);
    expect(december({ accounts: [livret], closedAccounts: [gone] })).toBe(december({ accounts: [livret, gone] }));
    expect(december({ accounts: [livret] })).toBeUndefined();
  });

  it('nomme les comptes dont le solde est à revérifier ; un versement prévu ne compte pas comme un constat', () => {
    // Livret : solde lu il y a plus de 90 jours, puis seulement des versements de la paie.
    const old = {
      ...livret,
      balanceCheckedAt: '2026-06-01',
      movements: [{ id: 'm', date: '2026-09-27', amount: 10, label: 'Épargne du mois', type: 'IN' as const }],
    };
    const r = computeReminders(base({ accounts: [old] }), new Date(2026, 8, 28, 9), APP);
    const stale = r.find(x => x.key.startsWith('stale:'))!;
    expect(stale.message.title).toBe('Solde à vérifier');
    expect(stale.message.body).toBe('Livret A (vérifié le 1er juin). Comparez avec votre banque, puis Actualiser.');
    // Mode discret : ni nom de compte ni montant sur l'écran verrouillé.
    expect(applyDiscreetMode([stale])[0].message.body).not.toContain('Livret A');
    // Même liste le lendemain : même clé (un seul envoi) ; un nouveau constat la change.
    const next = computeReminders(base({ accounts: [old] }), new Date(2026, 8, 29, 9), APP).find(x =>
      x.key.startsWith('stale:'),
    )!;
    expect(next.key).toBe(stale.key);
    const fresh = computeReminders(
      base({ accounts: [{ ...old, balanceCheckedAt: '2026-09-28' }] }),
      new Date(2026, 8, 29, 9),
      APP,
    );
    expect(fresh.some(x => x.key.startsWith('stale:'))).toBe(false);
  });

  describe('jour de paie', () => {
    const lep = {
      ...livret,
      id: 'lep',
      name: 'LEP',
      type: AccountType.LEP,
      totalAmount: 9600,
      ownedAmount: 9600,
      interestRate: 3.5,
    };
    const livA = { ...livret, totalAmount: 1000, ownedAmount: 1000, interestRate: 2.4 };
    const withPayday = (paydayDay: number, paydayAmount?: number) =>
      base({
        ...(paydayAmount !== undefined ? salary(paydayAmount) : {}),
        accounts: [lep, livA],
        config: { ...base().config, paydayDay, paydayAmount },
      });

    it('annonce le plan de placement le jour de paie (LEP plein en premier)', () => {
      const r = computeReminders(withPayday(28, 650), new Date(2026, 8, 28, 9), APP).filter(x =>
        x.key.startsWith('payday'),
      );
      expect(r).toHaveLength(1);
      // Paie du 28 septembre : épargne d'octobre.
      expect(r[0].key).toBe('payday:2026-10');
      expect(r[0].legacyKeys).toEqual(['payday:2026-09']);
      expect(r[0].message.title).toMatch(/^Paie reçue \? Environ 650\s€ à placer$/);
      expect(r[0].message.url).toBe(`${APP}?view=pilot&action=pay`);
      // Plafond LEP par défaut 10 000 € : 400 € de place, le reste sur le Livret A.
      expect(r[0].message.body).toMatch(/Épargne 650\s€ : 400\s€ sur LEP, 250\s€ sur Livret A/);
    });

    it('livrets pleins : le compte à ouvrir garde son nom, avec ses majuscules', () => {
      const full = withPayday(28, 650);
      full.accounts = [{ ...livA, totalAmount: 22950, ownedAmount: 22950 }];
      expect(
        computeReminders(full, new Date(2026, 8, 28, 9), APP).find(x => x.key === 'payday:2026-10')!.message.body,
      ).toMatch(/Épargne 650\s€ : 650\s€ → ouvrir un LDDS/);
    });

    it('reste valable 3 jours puis se tait', () => {
      const keys = (d: Date) => computeReminders(withPayday(25, 100), d, APP).map(x => x.key);
      expect(keys(new Date(2026, 8, 24, 9))).not.toContain('payday:2026-10');
      expect(keys(new Date(2026, 8, 27, 9))).toContain('payday:2026-10');
      expect(keys(new Date(2026, 8, 28, 9))).not.toContain('payday:2026-10');
    });

    it('ramène le 31 au dernier jour des mois courts', () => {
      const r = computeReminders(withPayday(31, 100), new Date(2026, 8, 30, 9), APP);
      expect(r.map(x => x.key)).toContain('payday:2026-10');
    });

    it('sans montant saisi, prend la capacité calculée du Pilotage et se tait si elle est nulle', () => {
      const data = withPayday(28);
      expect(computeReminders(data, new Date(2026, 8, 28, 9), APP).map(x => x.key)).not.toContain('payday:2026-10');
      data.config.grossAnnual = 45000;
      const r = computeReminders(data, new Date(2026, 8, 28, 9), APP).find(x => x.key === 'payday:2026-10');
      expect(r?.message.title).toMatch(/à placer/);
    });
  });

  describe('abonnements', () => {
    const subs = [
      {
        id: 'n',
        name: 'Netflix',
        amount: 13.49,
        debitAccount: 'Compte BP',
        frequency: 'monthly' as const,
        anchorDate: '2026-09-05',
        active: true,
      },
      {
        id: 'a',
        name: 'Assurance auto',
        amount: 420,
        debitAccount: '',
        frequency: 'yearly' as const,
        anchorDate: '2025-10-05',
        active: true,
      },
    ];
    const at = (d: Date) =>
      computeReminders(base({ subscriptions: subs }), d, APP).filter(r => r.key.startsWith('sub:'));

    it('prévient une semaine avant pour 100 € et plus, la veille sinon', () => {
      const week = at(new Date(2026, 8, 28, 9));
      expect(week.map(r => r.key)).toEqual(['sub:a:2026-10-05']);
      expect(week[0].message.title).toBe('Prélèvement le 5 octobre : Assurance auto');
      expect(week[0].usefulDays).toBe(7);
      const eve = at(new Date(2026, 9, 4, 9));
      expect(eve.map(r => r.key)).toEqual(['sub:n:2026-10-05', 'sub:a:2026-10-05']);
      expect(eve[0].message.body).toContain('Compte BP');
      expect(eve[0].message.title).toBe('Prélèvement le 5 octobre : Netflix');
      expect(eve[0].usefulDays).toBe(1);
    });
  });

  describe('liens et bilan mensuel', () => {
    it("ouvre l'écran concerné au clic", () => {
      const data = base({
        accounts: [livret],
        recurringMovements: [
          { id: 'r1', accountId: 'la', amount: 200, type: 'IN', label: 'x', dayOfMonth: 5, active: true },
        ],
      });
      const r = computeReminders(data, new Date(2026, 8, 28, 9), APP);
      expect(r[0].message.url).toBe(APP); // échéance → Dashboard
      const stale = computeReminders(
        base({ accounts: [{ ...livret, balanceCheckedAt: '2026-05-01' }] }),
        new Date(2026, 8, 28, 9),
        APP,
      ).find(x => x.key.startsWith('stale:'));
      expect(stale?.message.url).toBe(`${APP}?view=update`);
    });

    it('envoie le bilan du mois écoulé les 3 premiers jours', () => {
      const acc = {
        ...livret,
        totalAmount: 1300,
        ownedAmount: 1300,
        movements: [
          { id: 'a', date: '2026-08-10', amount: 1000, label: 'x', type: 'IN' as const },
          { id: 'b', date: '2026-09-05', amount: 300, label: 'x', type: 'IN' as const },
        ],
      };
      const data = base({ accounts: [acc], config: { ...base().config, paydayAmount: 300 } });
      const r = computeReminders(data, new Date(2026, 9, 1, 9), APP).find(x => x.key === 'recap:2026-09');
      expect(r?.message.title).toBe('Bilan de septembre');
      expect(r?.message.body).toMatch(/\+300\s€ placés \(objectif 300\s€\)/);
      expect(r?.message.body).not.toContain('% de ta paie'); // paie inconnue dans ce jeu de test
      expect(r?.message.body).toMatch(/\+30\s%/);
      expect(computeReminders(data, new Date(2026, 9, 4, 9), APP).some(x => x.key.startsWith('recap:'))).toBe(false);
    });

    it("dit quoi faire de toute la paie, dans l'ordre des virements, sans rien savoir du compte courant", () => {
      const data = base({
        ...salary(900 + 11 + 200 + 750 + 500),
        accounts: [livret],
        expenses: [{ id: 'e', name: 'Revolut commun', amount: 900 }],
        subscriptions: [
          {
            id: 's',
            name: 'Spotify',
            amount: 11,
            debitAccount: 'Revolut perso',
            frequency: 'monthly',
            anchorDate: '2026-01-10',
            active: true,
          },
        ],
        config: { ...base().config, leisureBudget: 750, projectSavings: 200, paydayDay: 28, paydayAmount: 500 },
      });
      const r = computeReminders(data, new Date(2026, 8, 28, 9), APP).find(x => x.key === 'payday:2026-10');
      // Virements fixes en un total (charges + abonnements), épargne, projets, puis le compte
      // courant, qui démarre le mois au solde de départ (estimation : rien ne restait dessus).
      expect(r?.message.body).toMatch(
        /^Virements fixes 911\s€ · Épargne 500\s€ sur Livret A · Projets 200\s€ · Plaisir : le compte courant démarre à 750\s€\. Gardez le solde de votre compte courant sous la main\.( Bilan de septembre : |$)/,
      );
      expect(r?.message.url).toBe(`${APP}?view=pilot&action=pay`);
    });
  });

  describe('prêt étudiant', () => {
    const cc = { ...livret, id: 'cc', name: 'Compte courant', type: AccountType.COMPTE_COURANT };
    const withLoan = (over: Partial<GlobalAppData> = {}, config: Partial<GlobalAppData['config']> = {}) =>
      base({
        ...salary(3000),
        accounts: [{ ...livret, totalAmount: 5000, ownedAmount: 5000 }, cc],
        expenses: [{ id: 'e', name: 'Loyer', amount: 1000 }],
        loan: { monthly: 310, nextOn: '2026-08-05', count: 6, parents: 2, reserve: 2000 },
        config: { ...base().config, leisureBudget: 400, paydayDay: 28, ...config },
        ...over,
      });
    const run = (d: GlobalAppData, month: number, day: number) => computeReminders(d, { year: 2026, month, day }, APP);

    it('rappel de paie : la mensualité n’est pas un virement, elle attend sur le compte courant', () => {
      const body = run(withLoan(), 9, 28).find(x => x.key === 'payday:2026-10')!.message.body;
      expect(body).toMatch(/^Virements fixes 1\s000\s€ · /);
      expect(body).toMatch(/Plaisir : le compte courant démarre à 710\s€, dont 310\s€ pour le prêt\./);
      expect(run(withLoan({ loan: undefined }), 9, 28).find(x => x.key === 'payday:2026-10')!.message.body).toMatch(
        /démarre à 400\s€\./,
      );
    });

    it('relais, virement de la réserve et fin : dans le Pilotage, sans montant en mode discret, coupés avec leur réglage', () => {
      const relay = run(withLoan(), 9, 28).find(x => x.key === 'loan-relay:2026-10-05')!;
      expect(relay.message.url).toBe(`${APP}?view=pilot`);
      const reserve = run(
        withLoan({ loan: { monthly: 310, nextOn: '2026-10-05', count: 6, reserve: 2000, fromReserve: ['2026-10'] } }),
        10,
        2,
      ).find(x => x.key === 'loan-reserve:2026-10-05')!;
      const end = run(withLoan({ loan: { monthly: 310, nextOn: '2026-10-05', count: 1 } }), 10, 5).find(
        x => x.key === 'loan-end:2026-10-05',
      )!;
      expect([relay, reserve, end].map(r => r.usefulDays)).toEqual([7, 3, 28]);
      expect(end.message.body).toContain('le 5 octobre');
      for (const r of [relay, reserve, end]) {
        expect(r.message.body).toMatch(/310\s€/);
        const [quiet] = applyDiscreetMode([r]);
        expect(quiet.message.body).not.toMatch(/€|\d/);
        expect(isReminderEnabled(r.key, { loan: false })).toBe(false);
      }
    });

    it('épargne en retard : le repère baisse de la mensualité, payée par la paie ou prise dans la réserve', () => {
      // Épargne d'octobre jusqu'au 27 ; 1 300 € prévus sans prêt, 990 € avec.
      const saved = (amount: number, loan: GlobalAppData['loan']) =>
        run(
          withLoan(
            {
              loan,
              accounts: [
                {
                  ...livret,
                  totalAmount: 5000,
                  ownedAmount: 5000,
                  movements: [{ id: 'm', date: '2026-10-02', amount, label: 'x', type: 'IN' as const }],
                },
                cc,
              ],
            },
            { gamification: false },
          ),
          10,
          18,
        ).find(x => x.key === 'behind:2026-10');
      const mine = { monthly: 310, nextOn: '2026-10-05', count: 6, reserve: 2000 };
      const plan = Number(
        saved(1, undefined)!
          .message.body.match(/sur ([\d\s]+)\s€/)![1]
          .replace(/\s/g, ''),
      );
      expect(saved(plan - 310, undefined)).toBeDefined();
      expect(saved(plan - 310, mine)).toBeUndefined();
      expect(saved(plan - 310, { ...mine, fromReserve: ['2026-10'] })).toBeUndefined();
      expect(saved(plan - 311, mine)).toBeDefined();
    });

    it('épargne en retard avant le prélèvement : même repère que l’Accueil, rien n’est encore remboursé', () => {
      // Objectif 990 € avec le prêt, bon mois dès 500 €. Prélèvement le 25 : le 18, il manque toujours 400 €.
      const on = (nextOn: string) =>
        run(
          withLoan({
            loan: { monthly: 310, nextOn, count: 6 },
            accounts: [
              {
                ...livret,
                totalAmount: 5000,
                ownedAmount: 5000,
                movements: [{ id: 'm', date: '2026-10-02', amount: 100, label: 'x', type: 'IN' as const }],
              },
              cc,
            ],
          }),
          10,
          18,
        ).find(x => x.key === 'behind:2026-10')?.message.body;
      expect(on('2026-10-25')).toMatch(/^100\s€ mis de côté sur 500\s€/);
      expect(on('2026-10-05')).toMatch(/^100\s€ mis de côté sur 190\s€/);
    });

    it('bilan du mois : l’argent des parents gardé n’est pas une hausse', () => {
      const keptMoves = [
        {
          id: 'k1',
          date: '2026-09-10',
          amount: 500,
          label: 'x',
          type: 'OUT' as const,
          kind: 'parental' as const,
          tag: 'kept' as const,
        },
        {
          id: 'k2',
          date: '2026-09-10',
          amount: 500,
          label: 'x',
          type: 'IN' as const,
          kind: 'adjustment' as const,
          tag: 'kept' as const,
        },
        { id: 'b', date: '2026-09-15', amount: 50, label: 'x', type: 'IN' as const },
      ];
      const calendar = computeReminders(
        base({ accounts: [{ ...livret, totalAmount: 1550, ownedAmount: 1550, movements: keptMoves }] }),
        new Date(2026, 9, 1, 9),
        APP,
      ).find(x => x.key === 'recap:2026-09');
      expect(calendar?.message.body).toMatch(/\(\+5\s%\)/);
    });
  });

  describe('bilan du mois d’épargne', () => {
    // Paie le 27 : l'épargne d'octobre va du 27 sept. au 26 oct. inclus (paie de septembre).
    const acc = {
      id: 'la',
      name: 'Livret A',
      type: AccountType.LIVRET_A,
      institution: 'B',
      totalAmount: 1620,
      ownedAmount: 1620,
      parentalCapital: 0,
      interestRate: 3,
      movements: [
        { id: 'a', date: '2026-09-01', amount: 1000, label: 'x', type: 'IN' as const },
        { id: 'b', date: '2026-10-05', amount: 620, label: 'x', type: 'IN' as const },
      ],
    };
    /** Paie de fin septembre, 650 € d'épargne figés avec elle. */
    const september = {
      id: 'p10',
      receivedOn: '2026-09-27',
      savingsMonth: '2026-10',
      amount: 2000,
      lines: [{ key: 'saving:la', kind: 'saving' as const, label: 'Livret A', amount: 650 }],
      done: {},
    };
    const data = (config: Partial<GlobalAppData['config']> = {}) =>
      base({
        ...salary(650),
        accounts: [acc],
        config: { ...base().config, paydayDay: 27, paydayAmount: 650, ...config },
      });
    const at = (d: GlobalAppData, day: number, month = 10) => computeReminders(d, { year: 2026, month, day }, APP);
    /** La même épargne, paie de septembre déclarée : l'objectif du bilan est celui figé avec elle. */
    const paid = (config: Partial<GlobalAppData['config']> = {}) => ({ ...data(config), pays: [september] });

    it('part le premier jour du nouveau mois d’épargne avec les chiffres du mois écoulé', () => {
      const r = at(paid({ notificationPrefs: { payday: false } }), 27).find(x => x.key === 'recap:2026-10');
      expect(r?.message.title).toBe("Bilan d'octobre");
      expect(r?.message.body).toMatch(
        /^\+620\s€ mis de côté \(objectif 650\s€, bon mois ✓\) · série de 2 · épargne 1\s620\s€ \(\+62\s%\) · ≈ \d+\s€ d'intérêts sur vos livrets\.$/,
      );
      expect(r?.message.url).toBe(APP);
      // Ancienne clé (mois de versement de la paie) : pas de doublon le jour de la mise en service.
      expect(r?.legacyKeys).toEqual(['recap:2026-09']);
    });

    it("intérêts : le montant de l'écran, impôt retiré, même quand la paie tombe le 1er ou le 16", () => {
      const from = (eve: string) => {
        const one = (id: string, type: AccountType, interestRate: number, amount: number) => ({
          id,
          name: id,
          type,
          institution: 'B',
          totalAmount: amount,
          ownedAmount: amount,
          parentalCapital: 0,
          interestRate,
          totalDeposits: amount,
          movements: [{ id: `m-${id}`, date: eve, amount, label: 'x', type: 'IN' as const }],
        });
        return [
          one('Livret A', AccountType.LIVRET_A, 2.4, 12000),
          one('Livret bancaire', AccountType.LIVRET_BANCAIRE, 2, 10000),
          one('PEA', AccountType.PEA, 5, 10000),
        ];
      };
      // Deux quinzaines à 12 €, un mois de livret bancaire à 16,44 € avant impôt, 11,28 € versés. Le PEA ne verse rien le 31 décembre.
      // Argent posé la veille : il rapporte dès le premier jour. S'arrêter la veille de la paie perdait une quinzaine.
      for (const [paydayDay, eve, start, end, month, day] of [
        [1, '2026-08-31', '2026-09-01', '2026-10-01', 10, 1],
        [16, '2026-09-15', '2026-09-16', '2026-10-16', 10, 16],
      ] as const) {
        const accounts = from(eve);
        const sent = at({ ...data({ paydayDay, notificationPrefs: { payday: false } }), accounts }, day, month).find(
          x => x.key.startsWith('recap:'),
        );
        expect(sent?.message.body).toMatch(/≈ 35\s€ d'intérêts sur vos livrets\.$/);
        const screen = monthSummary({ review: { start, end, saved: 0 }, accounts, fiscal: DEFAULT_FISCAL_CONFIG }).find(
          l => l.id === 'interest',
        );
        expect(screen?.text).toMatch(/^environ 35\s€ gagnés/);
      }
    });

    it('le mois décroche : un seul message, dix jours avant la paie suivante ; rien si tout va bien', () => {
      // Épargne d'octobre jusqu'au 26 octobre : dix jours avant le 27, c'est le 17.
      const behind = (
        saved: number,
        day: number,
        config: Partial<GlobalAppData['config']> = {},
        missed = 0,
        loan?: GlobalAppData['loan'],
      ) =>
        computeReminders(
          {
            ...data(config),
            loan,
            accounts: [{ ...acc, movements: [acc.movements[0], { ...acc.movements[1], amount: saved }] }],
          },
          { year: 2026, month: 10, day },
          APP,
          missed,
        ).filter(x => x.key.startsWith('behind:'));
      expect(behind(140, 16)).toEqual([]);
      const [r] = behind(140, 17);
      expect(r.key).toBe('behind:2026-10');
      expect(r.message.title).toBe("Épargne d'octobre : à finir avant le 27 octobre");
      expect(r.message.body).toMatch(/^140\s€ mis de côté sur 500\s€\. La prochaine paie ouvre le mois suivant\.$/);
      expect(r.usefulDays).toBe(10);
      // Même clé les jours suivants (un seul envoi), puis plus rien.
      expect(behind(140, 19).map(x => x.key)).toEqual(['behind:2026-10']);
      expect(behind(140, 20)).toEqual([]);
      expect(behind(140, 20, {}, 2)).toHaveLength(1);
      // Repère atteint : silence. Objectif plus bas que le seuil : c'est lui qui compte.
      expect(behind(520, 17)).toEqual([]);
      expect(behind(320, 17, { paydayAmount: 300 })).toEqual([]);
      expect(behind(0.2, 17)[0].message.body).toMatch(/^Rien de mis de côté pour l'instant, sur 500\s€/);
      // Prêt étudiant remboursé le 5 : il compte. 200 € et 310 € font un bon mois ; avec 140 €, il manque 50 €.
      const loan = { monthly: 310, nextOn: '2026-10-05', count: 6 };
      expect(behind(200, 17, { paydayAmount: 800 }, 0, loan)).toEqual([]);
      expect(behind(140, 17, { paydayAmount: 800 }, 0, loan)[0].message.body).toMatch(
        /^140\s€ mis de côté sur 190\s€\./,
      );
      // Mois de répit : plus un mot sur l'épargne. Un autre mois, ou la motivation coupée : sans effet.
      expect(behind(140, 17, { respiteMonths: ['2026-10'] })).toEqual([]);
      expect(behind(140, 17, { respiteMonths: ['2026-09'] })).toHaveLength(1);
      expect(behind(140, 17, { respiteMonths: ['2026-10'], gamification: false })).toHaveLength(1);
      expect(['stale:x', 'payday-followup:2026-10', 'behind:2026-10'].every(quietInRespite)).toBe(true);
      expect(['payday:2026-10', 'sub:x', 'low-point:x', 'tax-return:2026', 'money-back:x'].some(quietInRespite)).toBe(
        false,
      );
      // Désactivable, et sans montant en mode discret.
      expect(isReminderEnabled('behind:2026-10', { behind: false })).toBe(false);
      expect(applyDiscreetMode([r])[0].message.body).not.toMatch(/€/);
    });

    it('compte courant trop bas avant la paie : une fois par paie, avec un solde récent seulement', () => {
      const cc = (total: number, checked: string) => ({
        id: 'cc',
        name: 'Compte courant',
        type: AccountType.COMPTE_COURANT,
        institution: 'B',
        totalAmount: total,
        ownedAmount: total,
        parentalCapital: 0,
        movements: [],
        balanceCheckedAt: checked,
      });
      const low = (total: number, checked = '2026-10-04', config: Partial<GlobalAppData['config']> = {}) =>
        computeReminders(
          {
            ...data(config),
            accounts: [acc, cc(total, checked)],
            subscriptions: [
              {
                id: 's',
                name: 'Assurance',
                amount: 120,
                frequency: 'monthly',
                anchorDate: '2026-08-24',
                active: true,
                debitAccount: '',
              },
            ],
          },
          { year: 2026, month: 10, day: 5 },
          APP,
        ).filter(x => x.key.startsWith('low-point:'));
      expect(low(500)).toEqual([]);
      const [r] = low(100);
      expect(r.key).toMatch(/^low-point:2026-10-2\d$/);
      expect(r.message.body).toMatch(/^Il devrait descendre à -?−?20\s€ le 24 octobre, un découvert\./);
      expect(low(200, '2026-10-04', { lowPointFloor: 150 })[0].message.body).toMatch(/sous votre plancher de 150\s€/);
      expect(low(100, '2026-08-01')).toEqual([]);
      expect(applyDiscreetMode([r])[0].message.body).not.toMatch(/€/);
    });

    it('compte courant trop bas : le rappel part encore quand le loyer vient d’être coché (AUDIT-FIN-18)', () => {
      const low = (done: Record<string, { amount: number; on?: string }>) =>
        computeReminders(
          {
            ...data(),
            accounts: [
              acc,
              {
                id: 'cc',
                name: 'Compte courant',
                type: AccountType.COMPTE_COURANT,
                institution: 'B',
                totalAmount: 1000,
                ownedAmount: 1000,
                parentalCapital: 0,
                movements: [],
                balanceCheckedAt: '2026-10-04',
              },
            ],
            subscriptions: [
              {
                id: 's',
                name: 'Assurance',
                amount: 120,
                frequency: 'monthly',
                anchorDate: '2026-08-24',
                active: true,
                debitAccount: '',
              },
            ],
            pays: [
              {
                id: 'p',
                receivedOn: '2026-09-27',
                savingsMonth: '2026-10',
                amount: 2000,
                lines: [{ key: 't:loyer', label: 'Loyer', amount: 900, kind: 'transfer' }],
                done,
              },
            ],
          },
          { year: 2026, month: 10, day: 5 },
          APP,
        )
          .filter(x => x.key.startsWith('low-point:'))
          .map(x => x.message.body);
      expect(low({})[0]).toMatch(/^Il devrait descendre à -?−?20\s€ le 24 octobre, un découvert\./);
      expect(low({ 't:loyer': { amount: 900, on: '2026-10-05' } })).toEqual(low({}));
      // Viré avant le solde noté : il n'est plus à attendre, le compte reste au-dessus de zéro.
      expect(low({ 't:loyer': { amount: 900, on: '2026-10-02' } })).toEqual([]);
    });

    it('dépôt à récupérer : le jour prévu, puis se tait', () => {
      const deposit = {
        id: 'd',
        name: 'Caution',
        type: AccountType.A_RECUPERER,
        institution: 'Agence',
        totalAmount: 600,
        ownedAmount: 600,
        parentalCapital: 0,
        movements: [],
        contractEndDate: '2026-10-12',
      };
      const on = (day: number) =>
        computeReminders({ ...data(), accounts: [acc, deposit] }, { year: 2026, month: 10, day }, APP).filter(x =>
          x.key.startsWith('money-back:'),
        );
      expect(on(11)).toEqual([]);
      expect(on(12)[0]).toMatchObject({ key: 'money-back:d:2026-10-12', message: { title: 'À récupérer : Caution' } });
      expect(on(20)).toEqual([]);
    });

    it('rattrape 3 jours un cron manqué, puis se tait ; plus de bilan calendaire le 1er', () => {
      const keys = (day: number, month = 10) =>
        at(data({ notificationPrefs: { payday: false } }), day, month)
          .map(x => x.key)
          .filter(k => k.startsWith('recap:'));
      expect(keys(26)).toEqual([]);
      expect(keys(29)).toEqual(['recap:2026-10']);
      expect(keys(30)).toEqual([]);
      // Panne de quatre jours avant cette tournée : le bilan reste dû quatre jours de plus.
      const caughtUp = (missed: number) =>
        computeReminders(data({ notificationPrefs: { payday: false } }), new Date(2026, 9, 31, 9), APP, missed)
          .map(x => x.key)
          .filter(k => k.startsWith('recap:'));
      expect(caughtUp(1)).toEqual([]);
      expect(caughtUp(4)).toEqual(['recap:2026-10']);
      expect(keys(1)).toEqual([]); // 1er octobre : l'épargne de septembre s'est terminée le 27 septembre
    });

    it('prêt étudiant : la mensualité remboursée se dit et compte pour le bon mois', () => {
      const light = { ...acc, movements: [acc.movements[0], { ...acc.movements[1], amount: 220 }] };
      const d = {
        ...paid({ notificationPrefs: { payday: false } }),
        accounts: [light],
        loan: { monthly: 310, nextOn: '2026-10-05', count: 6 },
      };
      expect(at(d, 27).find(x => x.key === 'recap:2026-10')?.message.body).toMatch(
        /^\+220\s€ mis de côté et 310\s€ de prêt remboursés \(objectif 650\s€, bon mois ✓\)/,
      );
      expect(at({ ...d, loan: undefined }, 27).find(x => x.key === 'recap:2026-10')?.message.body).toMatch(
        /^\+220\s€ mis de côté \(objectif 650\s€\)/,
      );
      // 650 € fixes par paie. La réserve paie octobre : l'épargne n'est attendue que de 340 €, comme l'Accueil l'a dit tout le mois.
      const own = { ...d.loan, reserve: 2000, fromReserve: ['2026-10'] };
      expect(at({ ...d, loan: own }, 27).find(x => x.key === 'recap:2026-10')?.message.body).toMatch(
        /^\+220\s€ mis de côté \(objectif 340\s€\)/,
      );
    });

    it('jugé avec le plan de sa paie : un montant changé après la fin du mois ne réécrit pas le bilan (AUDIT-TIME-09)', () => {
      const body = (d: GlobalAppData) => at(d, 27).find(x => x.key === 'recap:2026-10')?.message.body;
      const quiet = paid({ notificationPrefs: { payday: false } });
      expect(body({ ...quiet, config: { ...quiet.config, paydayAmount: 900 } })).toBe(body(quiet));
      // Paie jamais déclarée : aucun objectif annoncé, plutôt que celui d'aujourd'hui.
      expect(body({ ...quiet, pays: [] })).toMatch(/^\+620\s€ mis de côté \(bon mois ✓\)/);
    });

    it('livret vidé par virement puis supprimé : même bilan que s’il était encore là (AUDIT-FIN-16)', () => {
      const moved = { date: '2026-10-20', amount: 1620, label: 'Regroupement', linkId: 'v' };
      const emptied = {
        ...acc,
        totalAmount: 0,
        ownedAmount: 0,
        movements: [...acc.movements, { ...moved, id: 'out', type: 'OUT' as const }],
      };
      const ldds = {
        ...acc,
        id: 'ldds',
        name: 'LDDS',
        type: AccountType.LDDS,
        movements: [{ ...moved, id: 'in', type: 'IN' as const }],
      };
      const body = (d: GlobalAppData) => at(d, 27).find(x => x.key === 'recap:2026-10')?.message.body;
      const quiet = data({ notificationPrefs: { payday: false } });
      const both = body({ ...quiet, accounts: [emptied, ldds] });
      expect(both).toMatch(/^\+620\s€ mis de côté .* · épargne 1\s620\s€ \(\+62\s%\)/);
      expect(body({ ...quiet, accounts: [ldds], closedAccounts: [emptied] })).toBe(both);
    });

    it('sans gamification : ni « bon mois » ni « série », les chiffres restent', () => {
      const r = at(paid({ gamification: false, notificationPrefs: { payday: false } }), 27).find(
        x => x.key === 'recap:2026-10',
      );
      expect(r?.message.body).toMatch(/^\+620\s€ mis de côté \(objectif 650\s€\) · épargne/);
      expect(r?.message.body).not.toMatch(/bon mois|série/);
    });

    it('le jour de paie, une seule notification : le bilan est replié dans « Paie reçue ? »', () => {
      for (const day of [27, 28, 29]) {
        const r = at(data(), day);
        expect(r.some(x => x.key.startsWith('recap:'))).toBe(false);
        const pay = r.find(x => x.key === 'payday:2026-11');
        expect(pay?.message.title).toMatch(/^Paie reçue \? Environ 650\s€ à placer$/);
        expect(pay?.message.body).toMatch(/ Bilan d'octobre : \+620\s€ mis de côté, bon mois ✓, série de 2\.$/);
      }
      const off = at(data({ gamification: false }), 27).find(x => x.key === 'payday:2026-11');
      expect(off?.message.body).toMatch(/Bilan d'octobre : \+620\s€ mis de côté\.$/);
    });

    it('bilan désactivé : le rappel de paie reste tel quel', () => {
      const r = at(data({ notificationPrefs: { recap: false } }), 27);
      expect(r.find(x => x.key === 'payday:2026-11')?.message.body).not.toContain('Bilan');
    });

    it('bilan déjà validé dans l’app (rituel ou Accueil) : ni bilan seul, ni phrase dans le rappel', () => {
      for (const d of [
        data({ payReviewsDone: ['2026-10'] }),
        {
          ...data(),
          pays: [
            {
              id: 'pay-2026-10',
              receivedOn: '2026-09-27',
              savingsMonth: '2026-10',
              amount: 2400,
              lines: [],
              done: {},
              reviewedAt: '2026-10-27',
            },
          ],
        },
      ]) {
        const r = at(d, 27);
        expect(r.some(x => x.key.startsWith('recap:'))).toBe(false);
        expect(r.find(x => x.key === 'payday:2026-11')?.message.body).not.toContain('Bilan');
      }
    });

    it('sans jour de paie ni fiche de paie : bilan du mois calendaire du 1er au 3', () => {
      const d = data({ paydayDay: undefined });
      const r = at(d, 1).find(x => x.key.startsWith('recap:'));
      expect(r?.key).toBe('recap:2026-09');
      expect(r?.legacyKeys).toBeUndefined();
      expect(r?.message.title).toBe('Bilan de septembre');
      expect(at(d, 27).some(x => x.key.startsWith('recap:'))).toBe(false);
      // Prêt étudiant : l'objectif est celui que l'app annonce, et le prêt remboursé se dit.
      const body = (loan?: GlobalAppData['loan']) =>
        at({ ...data({ paydayDay: undefined, paydayAmount: undefined, grossAnnual: 45000 }), loan }, 1).find(
          x => x.key === 'recap:2026-09',
        )!.message.body;
      const goal = (text: string) => Number(text.match(/objectif ([\d\s]+)\s€/)![1].replace(/\s/g, ''));
      const without = body();
      const withLoan = body({
        monthly: 310,
        nextOn: '2026-10-05',
        count: 6,
        past: [{ date: '2026-09-05', amount: 310, by: 'pay' }],
      });
      expect(without).not.toContain('prêt');
      expect(withLoan).toMatch(/placés et 310\s€ de prêt remboursés \(objectif/);
      expect(goal(without) - goal(withLoan)).toBe(310);
    });

    it('en mode discret, aucun montant', () => {
      const [r] = applyDiscreetMode(
        at(data({ notificationPrefs: { payday: false } }), 27).filter(x => x.key.startsWith('recap:')),
      );
      expect(r.message).toMatchObject({ title: "Bilan d'octobre", body: 'Le bilan du mois est prêt.' });
      expect(r.legacyKeys).toEqual(['recap:2026-09']);
    });

    it('paie du 27 décembre : épargne de janvier de l’année suivante, bilan de décembre', () => {
      // Le 27 est un dimanche, le 25 un jour sans virement : rappel le jeudi 24.
      expect(at(data(), 23, 12).some(x => x.key.startsWith('payday:'))).toBe(false);
      const r = at(data(), 24, 12);
      const pay = r.find(x => x.key.startsWith('payday:'));
      expect(pay?.key).toBe('payday:2027-01');
      expect(pay?.legacyKeys).toEqual(['payday:2026-12']);
      expect(pay?.message.body).toMatch(/ Bilan de décembre : /);
      const recap = at(data({ notificationPrefs: { payday: false } }), 25, 12).find(x => x.key.startsWith('recap:'));
      expect(recap?.key).toBe('recap:2026-12');
      expect(recap?.legacyKeys).toEqual(['recap:2026-11']);
      expect(recap?.message.title).toBe('Bilan de décembre');
      const followup = at(data(), 27, 12).find(x => x.key.startsWith('payday-followup:'));
      expect(followup?.key).toBe('payday-followup:2027-01');
    });

    it('paie avant le 15 : même mois d’épargne qu’avant, aucune ancienne clé', () => {
      const r = at(data({ paydayDay: 5 }), 5, 11).find(x => x.key.startsWith('payday:'));
      expect(r?.key).toBe('payday:2026-11');
      expect(r?.legacyKeys).toBeUndefined();
    });
  });

  describe('relevés annuels (étape de la clôture)', () => {
    const pea = { ...livret, id: 'pea', name: 'PEA', type: AccountType.PEA, totalDeposits: 800 };
    it("n'envoient plus de rappel à part mi-janvier : la clôture nomme les placements à relever", () => {
      expect(
        computeReminders(base({ accounts: [livret, pea] }), new Date(2027, 0, 15, 9), APP).some(x =>
          x.key.startsWith('annual-statement'),
        ),
      ).toBe(false);
      const closing = computeReminders(base({ accounts: [livret, pea] }), new Date(2027, 0, 3, 9), APP).find(
        x => x.key === 'year-closing:2026',
      );
      expect(closing?.message.body).toContain('relevés de PEA');
      expect(closing?.message.body).not.toContain('relevés de Livret A');
    });
    it('ne nomme pas un placement dont la valeur est déjà reportée cette année', () => {
      const updated = {
        ...pea,
        movements: [
          ...pea.movements,
          {
            id: 'v',
            date: '2027-01-02',
            amount: 40,
            label: 'Valorisation (+)',
            type: 'IN' as const,
            kind: 'valuation' as const,
          },
        ],
      };
      const closing = computeReminders(base({ accounts: [updated] }), new Date(2027, 0, 3, 9), APP).find(
        x => x.key === 'year-closing:2026',
      );
      expect(closing?.message.body).not.toContain('relevés');
    });
  });

  describe('déclaration de revenus', () => {
    const donations = [
      {
        id: 'd1',
        date: '2026-03-01',
        amount: 100,
        organization: 'Restos du cœur',
        rate: 75 as const,
        receiptReceived: true,
      },
      { id: 'd2', date: '2026-11-20', amount: 50, organization: 'MSF', rate: 66 as const, receiptReceived: false },
      {
        id: 'd3',
        date: '2027-01-05',
        amount: 999,
        organization: 'Hors période',
        rate: 66 as const,
        receiptReceived: false,
      },
    ];
    it("rappelle en avril la déclaration, avec les dons de l'année écoulée et les reçus manquants", () => {
      const r = computeReminders(base({ donations }), new Date(2027, 3, 10, 9), APP).find(
        x => x.key === 'tax-return:2026',
      );
      expect(r?.message.title).toBe('Déclaration des revenus 2026');
      expect(r?.message.body).toMatch(/À vérifier : vos dons \(7UD, 7UF\)/);
      expect(r?.message.body).toMatch(/fin mai ou début juin selon votre département/);
      expect(r?.message.body).toMatch(/Dons : 150\s€, ≈ 108\s€ de réduction d'impôt, 1 reçu fiscal manquant/);
      expect(r?.message.url).toBe(`${APP}?view=donations`);
      expect(
        computeReminders(base({ donations }), new Date(2027, 3, 25, 9), APP).some(x => x.key.startsWith('tax-return')),
      ).toBe(false);
    });

    it('rappelle la déclaration à tout le monde, même sans don, avec les comptes à déclarer', () => {
      const crypto = {
        id: 'c',
        name: 'Binance',
        type: AccountType.CRYPTO,
        institution: 'Binance',
        totalAmount: 500,
        ownedAmount: 500,
        parentalCapital: 0,
        heldAbroad: true,
        movements: [],
      };
      const r = computeReminders(base({ accounts: [crypto] }), new Date(2027, 3, 12, 9), APP).find(
        x => x.key === 'tax-return:2026',
      );
      expect(r?.message.body).toMatch(/1 compte à l'étranger \(8UU\)/);
      expect(r?.message.body).not.toMatch(/Dons/);
      const none = computeReminders(base(), new Date(2027, 3, 12, 9), APP).find(x => x.key === 'tax-return:2026');
      expect(none?.message.body).toBe(
        'La déclaration en ligne ouvre en avril ; la date limite tombe fin mai ou début juin selon votre département.',
      );
    });
  });

  describe('paramètres fiscaux', () => {
    it('rappelle fin janvier de vérifier les paramètres, sauf si déjà fait', () => {
      const at = (reviewed?: number) =>
        computeReminders(
          base({ fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, paramsReviewedYear: reviewed } }),
          new Date(2027, 0, 20, 9),
          APP,
        ).find(x => x.key === 'fiscal-review:2027');
      expect(at()?.message.url).toBe(`${APP}?view=settings&section=fiscal`);
      expect(at(2027)).toBeUndefined();
    });
    it("se tait tant que la clôture de l'année écoulée est ouverte (c'en est une étape), revient une fois clôturée", () => {
      const fiscal = (config?: Record<string, unknown>) =>
        computeReminders(
          base({ accounts: [livret], ...(config ? { config: { ...base().config, ...config } } : {}) }),
          new Date(2027, 0, 20, 9),
          APP,
        ).some(x => x.key === 'fiscal-review:2027');
      expect(fiscal()).toBe(false);
      expect(fiscal({ yearClosings: { 2026: { closedOn: '2027-01-12' } } })).toBe(true);
    });
  });

  describe('relance de la paie (J+3)', () => {
    const data = (done?: Record<string, { amount: number; movementId?: string }>) =>
      base({
        ...salary(1400),
        accounts: [livret],
        expenses: [{ id: 'e', name: 'Revolut commun', amount: 900 }],
        config: { ...base().config, paydayDay: 27, paydayAmount: 500 },
        payChecklist: done
          ? {
              month: '2026-09',
              lines: [
                { key: 't:Revolut commun', label: 'Revolut commun', amount: 900, kind: 'transfer' },
                { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving', accountId: 'la' },
              ],
              done,
            }
          : undefined,
      });
    // Liste et réglages écrits au format d'avant le schéma v3 : le serveur lit le fichier
    // passé par migrate() (worker/src/google.ts), qui les reporte sur la paie déclarée de
    // l'épargne d'octobre (paie du 27 septembre).
    const at = (d: GlobalAppData, day: number) =>
      computeReminders(migrate(d), new Date(2026, 8, day, 9), APP).find(x => x.key === 'payday-followup:2026-10');

    it('paie déclarée : relance 3 jours après la paie les lignes ni faites ni cochées', () => {
      const r = at(data({ 't:Revolut commun': { amount: 900 } }), 30);
      expect(r?.message.title).toBe('1 virement à faire');
      expect(r?.message.body).toBe('Livret A. Cochez-les dans « Ma paie » une fois faits.');
      expect(r?.message.url).toBe(`${APP}?view=pilot`);
      expect(r?.legacyKeys).toEqual(['payday-followup:2026-09']);
      expect(at(data({}), 30)?.message.title).toBe('2 virements à faire');
    });

    it('paie pas encore déclarée : « Paie pas encore déclarée ? », vers le rituel, et rien avant le délai', () => {
      const r = at(data(), 30);
      expect(r?.message.title).toBe('Paie pas encore déclarée ?');
      expect(r?.message.body).toBe(
        "Attendue le 25 septembre. Dès qu'elle est là, déclarez-la : Pécule vous dit quoi placer, et où.",
      );
      expect(r?.message.url).toBe(`${APP}?view=pilot&action=pay`);
      expect(at(data(), 27)).toBeUndefined();
      expect(
        computeReminders(migrate(data()), new Date(2026, 9, 3, 9), APP).some(x => x.key.startsWith('payday-followup:')),
      ).toBe(false); // 3 octobre : rattrapage terminé
      // Aucune tournée réussie depuis une semaine : la relance part quand même le 5 octobre.
      expect(
        computeReminders(migrate(data()), new Date(2026, 9, 5, 9), APP, 7).some(
          x => x.key === 'payday-followup:2026-10',
        ),
      ).toBe(true);
    });

    it("la ligne Plaisir n'est jamais un virement à faire", () => {
      const leisure = {
        key: 't:leisure',
        label: 'Argent plaisir (reste sur le compte courant)',
        amount: 400,
        kind: 'transfer' as const,
      };
      const saving = { key: 's:la', label: 'Livret A', amount: 500, kind: 'saving' as const, accountId: 'la' };
      const checklist = (done: Record<string, { amount: number }>): GlobalAppData => ({
        ...data(),
        payChecklist: { month: '2026-09', lines: [saving, leisure], done },
      });
      expect(at(checklist({}), 30)?.message).toMatchObject({
        title: '1 virement à faire',
        body: 'Livret A. Cochez-les dans « Ma paie » une fois faits.',
      });
      expect(at(checklist({ 's:la': { amount: 500 } }), 30)).toBeUndefined();
      // Paie attendue, seul le solde de départ du mois est réglé : ni rappel, ni relance.
      const onlyLeisure = base({
        ...salary(400),
        accounts: [livret],
        config: { ...base().config, leisureBudget: 400, paydayDay: 27 },
      });
      expect(computeReminders(onlyLeisure, new Date(2026, 8, 27, 9), APP).some(x => x.key.startsWith('payday'))).toBe(
        false,
      );
      expect(at(onlyLeisure, 30)).toBeUndefined();
    });

    it('se tait quand tout est fait', () => {
      expect(at(data({ 't:Revolut commun': { amount: 900 }, 's:la': { amount: 500 } }), 30)).toBeUndefined();
    });

    it('un versement supprimé à la main redevient à faire', () => {
      const d = data({ 't:Revolut commun': { amount: 900 }, 's:la': { amount: 500, movementId: 'disparu' } });
      expect(at(d, 30)?.message.title).toBe('1 virement à faire');
      const kept = data({ 't:Revolut commun': { amount: 900 }, 's:la': { amount: 500, movementId: 'm' } });
      expect(at(kept, 30)).toBeUndefined();
    });

    it('paie déclarée sans plan figé : les lignes conseillées pour le montant reçu', () => {
      const d: GlobalAppData = {
        ...data(),
        pays: [
          { id: 'pay-2026-10', receivedOn: '2026-09-28', savingsMonth: '2026-10', amount: 1400, lines: [], done: {} },
        ],
      };
      const r = at(d, 30);
      expect(r?.message.title).toBe('2 virements à faire');
      expect(r?.message.body).toBe('Revolut commun, Livret A. Cochez-les dans « Ma paie » une fois faits.');
      // Paie déclarée : pas de « Paie reçue ? » le jour de paie.
      expect(computeReminders(d, new Date(2026, 8, 28, 9), APP).some(x => x.key.startsWith('payday:'))).toBe(false);
    });

    it('un versement en plus ne vaut pas déclaration de la paie', () => {
      const d: GlobalAppData = {
        ...data(),
        pays: [
          {
            id: 'x',
            receivedOn: '2026-09-28',
            savingsMonth: '2026-10',
            amount: 300,
            kind: 'extra',
            lines: [],
            done: {},
          },
        ],
      };
      expect(at(d, 30)?.message.title).toBe('Paie pas encore déclarée ?');
    });

    it('compte la somme en plus de cette paie (migrée), pas celle de la paie précédente', () => {
      // Rien à placer d'habitude (0 €) : seule la prime saisie pour cette paie crée la ligne d'épargne.
      const withExtra = (period?: string): GlobalAppData => {
        const d = data();
        return {
          ...d,
          config: { ...d.config, paydayAmount: 0, ...(period ? { payAdjustment: { period, extra: 300 } } : {}) },
        };
      };
      expect(at(withExtra(), 30)?.message.title).toBe('Paie pas encore déclarée ?');
      expect(at(withExtra('2026-09'), 30)?.message.title).toBe('2 virements à faire');
      expect(at(withExtra('2026-08'), 30)?.message.title).toBe('Paie pas encore déclarée ?');
      // Le rappel du jour de paie annonce le même objectif que le Pilotage ; la paie dont la
      // somme en plus a été saisie compte comme déclarée (plus de « Paie reçue ? »).
      const pay = (d: GlobalAppData) =>
        computeReminders(migrate(d), new Date(2026, 8, 27, 9), APP).find(x => x.key === 'payday:2026-10')?.message
          .title;
      const d = data();
      expect(pay({ ...d, config: { ...d.config, payAdjustment: { period: '2026-09', extra: 300 } } })).toBeUndefined();
      expect(pay({ ...d, config: { ...d.config, payAdjustment: { period: '2026-08', extra: 300 } } })).toMatch(
        /^Paie reçue \? Environ 500\s€ à placer$/,
      );
    });
  });

  describe('restitution du capital parental', () => {
    const lep = {
      ...livret,
      id: 'lep',
      name: 'LEP',
      type: AccountType.LEP,
      totalAmount: 10000,
      ownedAmount: 1754,
      parentalCapital: 8246,
      interestRate: 2.4,
    };
    const data = (done = false) =>
      base({
        accounts: [lep],
        parentalRestitution: {
          plannedDate: '2027-01-01',
          ...(done ? { done: { date: '2027-01-01', accounts: [], interestsOffered: [] } } : {}),
        },
      });
    const keys = (d: ReturnType<typeof data>, date: Date) => computeReminders(d, date, APP).map(x => x.key);

    it('prévient début décembre puis le jour J', () => {
      expect(keys(data(), new Date(2026, 11, 1, 9))).toContain('restitution-prep:2027-01-01');
      expect(keys(data(), new Date(2026, 11, 10, 9))).not.toContain('restitution-prep:2027-01-01');
      const day = computeReminders(data(), new Date(2027, 0, 1, 9), APP).find(
        x => x.key === 'restitution-day:2027-01-01',
      );
      expect(day?.message.title).toMatch(/8\s246\s€ à rendre/);
      expect(day?.message.url).toBe(`${APP}?view=parental`);
    });
    it('se tait une fois la restitution enregistrée', () => {
      expect(keys(data(true), new Date(2027, 0, 1, 9)).some(k => k.startsWith('restitution'))).toBe(false);
    });
  });

  describe("clôture de l'année", () => {
    it('une seule notification début janvier, vers Analyses › Évolution, avec les chiffres du bilan', () => {
      const r = computeReminders(base({ accounts: [livret] }), new Date(2027, 0, 2, 9), APP).filter(x =>
        x.key.startsWith('year-'),
      );
      expect(r.map(x => x.key)).toEqual(['year-closing:2026']);
      expect(r[0].message.title).toBe("Clôture de l'année 2026");
      expect(r[0].message.body).toMatch(
        /mis de côté, .*d'intérêts\. Soldes au 31 décembre, intérêts, paramètres fiscaux, bilan et archive : tout est dans Analyses › Évolution, étape par étape\.$/,
      );
      expect(r[0].message.url).toBe(`${APP}?view=history`);
      expect(applyDiscreetMode(r)[0].message.body).toBe('La clôture de l’année est prête dans Analyses › Évolution.');
      // Fenêtre d'une semaine pour un cron manqué, puis plus rien.
      expect(
        computeReminders(base({ accounts: [livret] }), new Date(2027, 0, 8, 9), APP).some(
          x => x.key === 'year-closing:2026',
        ),
      ).toBe(true);
      expect(
        computeReminders(base({ accounts: [livret] }), new Date(2027, 0, 10, 9), APP).some(x =>
          x.key.startsWith('year-'),
        ),
      ).toBe(false);
    });
    it("se tait si l'année est déjà clôturée dans l'app, ou sans compte", () => {
      const closed = base({
        accounts: [livret],
        config: { ...base().config, yearClosings: { 2026: { closedOn: '2027-01-02' } } },
      });
      expect(computeReminders(closed, new Date(2027, 0, 3, 9), APP).some(x => x.key.startsWith('year-closing'))).toBe(
        false,
      );
      expect(computeReminders(base(), new Date(2027, 0, 3, 9), APP).some(x => x.key.startsWith('year-closing'))).toBe(
        false,
      );
      // Tout nouvel utilisateur (compte ajouté en janvier) : rien à clôturer.
      const added = {
        ...livret,
        movements: [
          {
            id: 'i',
            date: '2027-01-02',
            amount: 1000,
            label: 'Solde initial',
            type: 'IN' as const,
            tag: 'initial' as const,
          },
        ],
      };
      expect(
        computeReminders(base({ accounts: [added] }), new Date(2027, 0, 3, 9), APP).some(x =>
          x.key.startsWith('year-closing'),
        ),
      ).toBe(false);
    });
  });
});

describe('fuseau Europe/Paris', () => {
  const livret = {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    totalAmount: 1000,
    ownedAmount: 1000,
    parentalCapital: 0,
    interestRate: 3,
    movements: [{ id: 'm', date: '2026-09-20', amount: 10, label: 'x', type: 'IN' as const }],
  };

  it("donne le jour parisien, pas le jour UTC, autour des changements d'heure", () => {
    // Passage à l'heure d'été (29 mars 2026, 2 h → 3 h) : UTC+1 avant, UTC+2 après.
    expect(parisCivilDate(new Date('2026-03-28T22:59:00Z'))).toEqual({ year: 2026, month: 3, day: 28 });
    expect(parisCivilDate(new Date('2026-03-28T23:30:00Z'))).toEqual({ year: 2026, month: 3, day: 29 });
    expect(parisCivilDate(new Date('2026-03-29T21:59:00Z'))).toEqual({ year: 2026, month: 3, day: 29 });
    expect(parisCivilDate(new Date('2026-03-29T22:30:00Z'))).toEqual({ year: 2026, month: 3, day: 30 });
    // Retour à l'heure d'hiver (25 octobre 2026, 3 h → 2 h) : UTC+2 avant, UTC+1 après.
    expect(parisCivilDate(new Date('2026-10-24T22:30:00Z'))).toEqual({ year: 2026, month: 10, day: 25 });
    expect(parisCivilDate(new Date('2026-10-25T22:30:00Z'))).toEqual({ year: 2026, month: 10, day: 25 });
    expect(parisCivilDate(new Date('2026-10-25T23:30:00Z'))).toEqual({ year: 2026, month: 10, day: 26 });
  });

  it("change de mois et d'année à minuit à Paris", () => {
    expect(parisCivilDate(new Date('2026-09-30T22:30:00Z'))).toEqual({ year: 2026, month: 10, day: 1 });
    expect(parisCivilDate(new Date('2026-12-31T22:59:00Z'))).toEqual({ year: 2026, month: 12, day: 31 });
    expect(parisCivilDate(new Date('2026-12-31T23:00:00Z'))).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it('le bilan mensuel suit le 1er du mois parisien, même encore la veille en UTC', () => {
    const data = base({ accounts: [livret] });
    const keys = (d: Date) => computeReminders(data, d, APP).map(r => r.key);
    expect(keys(new Date('2026-09-30T22:30:00Z'))).toContain('recap:2026-09'); // 1er oct. 00:30 à Paris
    expect(keys(new Date('2026-09-30T21:30:00Z'))).not.toContain('recap:2026-09'); // 30 sept. 23:30
    expect(keys(new Date('2026-12-31T23:30:00Z'))).toContain('recap:2026-12'); // 1er janv. 2027
  });

  it('accepte une date civile explicite, et la clé mensuelle suit ce mois', () => {
    const data = base({
      accounts: [livret],
      recurringMovements: [
        { id: 'r1', accountId: 'la', amount: 200, type: 'IN', label: 'x', dayOfMonth: 1, active: true },
      ],
    });
    const r = computeReminders(data, { year: 2026, month: 10, day: 1 }, APP);
    expect(r.map(x => x.key)).toContain('recurring:r1:2026-10');
  });

  it("compte les jours sans mise à jour en jours civils, à travers le changement d'heure", () => {
    // Compte courant : à revérifier au bout de 30 jours.
    const acc = {
      ...livret,
      type: AccountType.COMPTE_COURANT,
      name: 'Compte courant',
      balanceCheckedAt: '2026-09-25',
      movements: [],
    };
    const stale = (day: number) =>
      computeReminders(base({ accounts: [acc] }), { year: 2026, month: 10, day }, APP).some(r =>
        r.key.startsWith('stale:'),
      );
    expect(stale(24)).toBe(false); // 29 jours
    expect(stale(25)).toBe(true); // 30 jours, jour du passage à l'heure d'hiver
    expect(stale(26)).toBe(true);
  });

  it('la fenêtre de paie suit le jour parisien', () => {
    const lep = {
      ...livret,
      id: 'lep',
      name: 'LEP',
      type: AccountType.LEP,
      totalAmount: 9600,
      ownedAmount: 9600,
      interestRate: 3.5,
    };
    const data = base({
      ...salary(100),
      accounts: [lep],
      config: { ...base().config, paydayDay: 1, paydayAmount: 100 },
    });
    const keys = (d: Date) => computeReminders(data, d, APP).map(r => r.key);
    expect(keys(new Date('2026-09-30T22:30:00Z'))).toContain('payday:2026-10');
    expect(keys(new Date('2026-09-30T21:30:00Z'))).not.toContain('payday:2026-10');
  });
});

describe('mode discret', () => {
  const r = (key: string, title: string, body: string): Reminder => ({
    key,
    message: { title, body, url: `${APP}?view=x`, tag: key },
    usefulDays: 1,
  });

  it('remplace les corps chiffrés par un texte générique par type, garde titres, liens et clés', () => {
    const out = applyDiscreetMode([
      r('recurring:r1:2026-10', 'Échéance : Épargne auto', "+200 € sur Livret A — à enregistrer dans l'app."),
      r('sub:n:2026-10-05', 'Prélèvement demain : Netflix', '13,49 € sur Compte BP, lundi 5 octobre.'),
      r('recap:2026-09', 'Bilan de septembre', '+300 € placés · épargne 1 300 €.'),
      r('rates:2026-08', 'Taux réglementés révisés', 'Révision du 1er août : pensez à mettre à jour Livret A.'),
    ]);
    expect(out.map(x => x.message.body)).toEqual([
      'Une échéance est à enregistrer dans l’app.',
      'Un prélèvement approche : le détail est dans l’app.',
      'Le bilan du mois est prêt.',
      'Révision du 1er août : pensez à mettre à jour Livret A.', // sans montant : inchangé
    ]);
    expect(out.map(x => x.message.title)).toEqual([
      'Échéance : Épargne auto',
      'Prélèvement demain : Netflix',
      'Bilan de septembre',
      'Taux réglementés révisés',
    ]);
    expect(out.map(x => x.key)).toEqual(['recurring:r1:2026-10', 'sub:n:2026-10-05', 'recap:2026-09', 'rates:2026-08']);
    expect(out.every(x => x.message.url === `${APP}?view=x`)).toBe(true);
  });

  it('retire aussi les montants des titres qui en portent', () => {
    const [pay, don, unknown] = applyDiscreetMode([
      r(
        'payday:2026-10',
        'Paie reçue ? Environ 2 000 € à placer',
        '900 € Revolut commun · Épargne : 500 € sur Livret A.',
      ),
      r(
        'tax-return:2026',
        'Déclaration des revenus 2026',
        'À vérifier : vos dons (7UD, 7UF). Dons : 150 €, ≈ 108 € de réduction.',
      ),
      r('nouveau:1', 'Titre 12 €', 'Corps 12 €'),
    ]);
    expect(pay.message).toMatchObject({ title: 'Paie reçue ?', body: 'Votre rappel de paie est prêt.' });
    // Un titre sans montant (l'année seule) est gardé ; le corps devient générique.
    expect(don.message).toMatchObject({
      title: 'Déclaration des revenus 2026',
      body: 'Votre aide à la déclaration de revenus est prête dans l’app.',
    });
    expect(unknown.message).toMatchObject({ title: 'Pécule', body: 'Ouvrez Pécule pour voir le détail.' });
    expect(JSON.stringify([pay, don, unknown].map(x => x.message))).not.toMatch(/\d\s?€/);
  });

  it('ne s’active que si config.discreetNotifications vaut true', () => {
    expect(isDiscreet(base())).toBe(false);
    expect(isDiscreet(base({ config: { ...base().config, discreetNotifications: true } }))).toBe(true);
    const typed = JSON.parse('{ "discreetNotifications": "yes" }'); // une valeur imprévue dans le fichier
    expect(isDiscreet(base({ config: { ...base().config, ...typed } }))).toBe(false);
  });

  it('sur des rappels réels, aucun montant ne subsiste', () => {
    const data = base({
      accounts: [
        {
          id: 'la',
          name: 'Livret A',
          type: AccountType.LIVRET_A,
          institution: 'B',
          totalAmount: 1300,
          ownedAmount: 1300,
          parentalCapital: 0,
          interestRate: 3,
          movements: [
            { id: 'a', date: '2026-08-10', amount: 1000, label: 'x', type: 'IN' as const },
            { id: 'b', date: '2026-09-05', amount: 300, label: 'x', type: 'IN' as const },
          ],
        },
      ],
      config: { ...base().config, paydayDay: 1, paydayAmount: 300 },
    });
    const raw = computeReminders(data, { year: 2026, month: 10, day: 1 }, APP);
    expect(raw.some(x => /€/.test(x.message.body))).toBe(true);
    const out = applyDiscreetMode(raw);
    expect(out.some(x => /€/.test(x.message.title + x.message.body))).toBe(false);
  });
});

describe('rappels fiscaux datés', () => {
  const keysOf = (data: GlobalAppData, d: Date) => computeReminders(data, d, APP).map(r => r.key);
  const noRfr = (over: Partial<GlobalAppData> = {}) =>
    base({ ...over, config: { ...base().config, rfrByYear: undefined } });

  describe('déclaration : début mai et semaine de la date limite', () => {
    it('début mai 2026 (dates connues) : un rappel avec les trois dates limites', () => {
      const r = computeReminders(base(), new Date(2026, 4, 4, 9), APP).find(x => x.key === 'tax-return:2025:may')!;
      expect(r.message.title).toContain('2025');
      expect(r.message.body).toContain('le 21 mai, le 28 mai ou le 4 juin');
      expect(r.message.body).toContain('Déjà déclaré');
      expect(r.message.tag).toBe('tax-return');
    });
    it('seulement du 1er au 7 mai', () => {
      expect(keysOf(base(), new Date(2026, 4, 1, 9))).toContain('tax-return:2025:may');
      expect(keysOf(base(), new Date(2026, 4, 7, 9))).toContain('tax-return:2025:may');
      expect(keysOf(base(), new Date(2026, 4, 8, 9)).some(k => k.startsWith('tax-return'))).toBe(false);
    });
    it('semaine de la première date limite : du 15 au 21 mai 2026, pas avant ni après', () => {
      expect(keysOf(base(), new Date(2026, 4, 15, 9))).toContain('tax-return:2025:deadline');
      expect(keysOf(base(), new Date(2026, 4, 21, 9))).toContain('tax-return:2025:deadline');
      expect(keysOf(base(), new Date(2026, 4, 14, 9)).some(k => k.startsWith('tax-return'))).toBe(false);
      expect(keysOf(base(), new Date(2026, 4, 22, 9)).some(k => k.startsWith('tax-return'))).toBe(false);
    });
    it('année sans dates connues (2027) : pas de rappel daté, jamais de date inventée', () => {
      expect(keysOf(base(), new Date(2027, 4, 4, 9)).some(k => k.startsWith('tax-return'))).toBe(false);
      expect(keysOf(base(), new Date(2027, 4, 20, 9)).some(k => k.startsWith('tax-return'))).toBe(false);
    });
    it("le rappel d'avril reste inchangé", () => {
      expect(keysOf(base(), new Date(2027, 3, 12, 9))).toContain('tax-return:2026');
    });
    it('type « Impôts » désactivé dans les préférences : filtré comme le reste', () => {
      const key = 'tax-return:2025:may';
      expect(isReminderEnabled(key, { tax: false })).toBe(false);
      expect(isReminderEnabled(key, undefined)).toBe(true);
    });
    it('mode discret : corps générique', () => {
      const r = applyDiscreetMode(computeReminders(base(), new Date(2026, 4, 4, 9), APP)).find(
        x => x.key === 'tax-return:2025:may',
      )!;
      expect(r.message.body).toBe('Votre aide à la déclaration de revenus est prête dans l’app.');
    });
  });

  describe("avis d'impôt : août et septembre", () => {
    it("rappel tant que le revenu fiscal de référence de l'année de revenus n'est pas saisi", () => {
      const r = computeReminders(noRfr(), new Date(2026, 7, 1, 9), APP).find(x => x.key === 'tax-notice:2026')!;
      expect(r.message.title).toBe("Votre avis d'impôt est arrivé ?");
      expect(r.message.url).toContain('view=settings');
      expect(keysOf(noRfr(), new Date(2026, 8, 30, 9))).toContain('tax-notice:2026');
    });
    it('même clé tout au long de la période : un seul envoi par an', () => {
      const a = keysOf(noRfr(), new Date(2026, 7, 5, 9)).filter(k => k.startsWith('tax-notice'));
      const b = keysOf(noRfr(), new Date(2026, 8, 20, 9)).filter(k => k.startsWith('tax-notice'));
      expect(a).toEqual(['tax-notice:2026']);
      expect(b).toEqual(a);
    });
    it('hors août-septembre : rien', () => {
      expect(keysOf(noRfr(), new Date(2026, 6, 31, 9)).some(k => k.startsWith('tax-notice'))).toBe(false);
      expect(keysOf(noRfr(), new Date(2026, 9, 1, 9)).some(k => k.startsWith('tax-notice'))).toBe(false);
    });
    it('revenu fiscal de référence déjà saisi pour 2025 : rien', () => {
      expect(keysOf(base(), new Date(2026, 7, 10, 9)).some(k => k.startsWith('tax-notice'))).toBe(false);
    });
    it('un revenu saisi pour une autre année ne compte pas', () => {
      const data = base({ config: { ...base().config, rfrByYear: { '2024': 15000 } } });
      expect(keysOf(data, new Date(2026, 7, 10, 9))).toContain('tax-notice:2026');
    });
    it('mode discret et préférences', () => {
      const r = applyDiscreetMode(computeReminders(noRfr(), new Date(2026, 7, 10, 9), APP)).find(
        x => x.key === 'tax-notice:2026',
      )!;
      expect(r.message.body).toBe('Votre avis d’impôt est peut-être arrivé : importez-le dans l’app.');
      expect(isReminderEnabled('tax-notice:2026', { tax: false })).toBe(false);
    });
  });

  describe('anniversaire fiscal : PEA 5 ans, assurance vie 8 ans', () => {
    const pea = {
      id: 'pea1',
      name: 'PEA Bourse',
      type: AccountType.PEA,
      institution: 'B',
      totalAmount: 5000,
      ownedAmount: 5000,
      parentalCapital: 0,
      interestRate: 4,
      openingDate: '2021-03-12',
      movements: [],
      balanceCheckedAt: '2026-03-01',
    };
    const av = { ...pea, id: 'av1', name: 'Assurance vie', type: AccountType.ASSURANCE_VIE, openingDate: '2019-03-12' };
    const dataWith = (accounts: unknown[]) => base({ accounts: accounts as GlobalAppData['accounts'] });

    it('le jour même du 5e anniversaire du PEA : une notification avec ce que ça change', () => {
      const r = computeReminders(dataWith([pea]), new Date(2026, 2, 12, 9), APP).find(
        x => x.key === 'fiscal-anniversary:pea1',
      )!;
      expect(r.message.title).toBe('Anniversaire fiscal : PEA Bourse, 5 ans le 12 mars');
      expect(r.message.body).toContain('Gains sans impôt sur le revenu');
      expect(r.message.body).toContain('prélèvements sociaux');
    });
    it('assurance vie : 8 ans, impôt réduit', () => {
      const r = computeReminders(dataWith([av]), new Date(2027, 2, 12, 9), APP).find(
        x => x.key === 'fiscal-anniversary:av1',
      )!;
      expect(r.message.title).toContain('8 ans');
      expect(r.message.body).toContain('Impôt sur le revenu réduit');
    });
    it("la veille : rien ; trois jours après : plus rien ; même clé d'un jour à l'autre (une fois par compte)", () => {
      expect(keysOf(dataWith([pea]), new Date(2026, 2, 11, 9))).not.toContain('fiscal-anniversary:pea1');
      expect(keysOf(dataWith([pea]), new Date(2026, 2, 12, 9))).toContain('fiscal-anniversary:pea1');
      expect(keysOf(dataWith([pea]), new Date(2026, 2, 13, 9))).toContain('fiscal-anniversary:pea1');
      expect(keysOf(dataWith([pea]), new Date(2026, 2, 15, 9))).not.toContain('fiscal-anniversary:pea1');
    });
    it('compte vide ou sans date d’ouverture : rien', () => {
      expect(keysOf(dataWith([{ ...pea, totalAmount: 0, ownedAmount: 0 }]), new Date(2026, 2, 12, 9))).not.toContain(
        'fiscal-anniversary:pea1',
      );
      expect(keysOf(dataWith([{ ...pea, openingDate: undefined }]), new Date(2026, 2, 12, 9))).not.toContain(
        'fiscal-anniversary:pea1',
      );
    });
    it('mode discret et préférences', () => {
      const all = computeReminders(dataWith([pea]), new Date(2026, 2, 12, 9), APP);
      const r = applyDiscreetMode(all).find(x => x.key === 'fiscal-anniversary:pea1')!;
      expect(r.message.body).toBe('Un de vos comptes atteint une date fiscale : le détail est dans l’app.');
      expect(isReminderEnabled('fiscal-anniversary:pea1', { tax: false })).toBe(false);
    });
  });
});

describe('durée utile : un téléphone éteint ne perd pas un rappel, et ne le lit pas de travers', () => {
  const account = (over: Partial<GlobalAppData['accounts'][number]>): GlobalAppData['accounts'][number] => ({
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'B',
    totalAmount: 5000,
    ownedAmount: 4000,
    parentalCapital: 1000,
    interestRate: 1.5,
    openingDate: '2024-01-10',
    balanceCheckedAt: '2026-08-01',
    movements: [{ id: 'm', date: '2026-08-02', amount: 40, label: 'x', type: 'IN' }],
    ...over,
  });
  const doc = base({
    ...salary(2000),
    accounts: [
      account({}),
      account({
        id: 'pea',
        name: 'PEA Bourse',
        type: AccountType.PEA,
        parentalCapital: 0,
        ownedAmount: 5000,
        openingDate: '2021-10-12',
      }),
      account({
        id: 'dg',
        name: 'Dépôt de garantie',
        type: AccountType.A_RECUPERER,
        parentalCapital: 0,
        ownedAmount: 900,
        totalAmount: 900,
        interestRate: 0,
        contractEndDate: '2026-11-10',
      }),
    ],
    expenses: [{ id: 'e', name: 'Loyer', amount: 700 }],
    subscriptions: [
      {
        id: 'n',
        name: 'Netflix',
        amount: 13.49,
        debitAccount: 'Compte BP',
        frequency: 'monthly',
        anchorDate: '2026-09-05',
        active: true,
      },
      {
        id: 'a',
        name: 'Assurance auto',
        amount: 420,
        debitAccount: '',
        frequency: 'yearly',
        anchorDate: '2025-10-05',
        active: true,
      },
    ],
    recurringMovements: [
      { id: 'r1', accountId: 'la', amount: 200, type: 'IN', label: 'Épargne auto', dayOfMonth: 5, active: true },
    ],
    loan: { monthly: 310, nextOn: '2026-10-05', count: 3, parents: 1, reserve: 1000, fromReserve: ['2026-11'] },
    parentalRestitution: { plannedDate: '2027-01-02' },
    config: {
      ...base().config,
      rfrByYear: {},
      paydayDay: 27,
      paydayAmount: 300,
      leisureBudget: 100,
      trackingStartDate: '2026-08-01',
    },
  });
  // Chaque jour d'août 2026 à mai 2027, sans jamais rien faire dans l'app : tout ce qui peut partir part.
  const days = Array.from({ length: 304 }, (_, i) => new Date(2026, 7, 1 + i, 9));
  const sent = days.map(d => computeReminders(doc, d, APP));

  it("tient au moins jusqu'au dernier jour où il pourrait encore partir (28 jours au plus)", () => {
    const last = new Map<string, number>();
    sent.forEach((list, i) => list.forEach(r => last.set(r.key, i)));
    const kinds = new Set<string>();
    sent.forEach((list, i) =>
      list.forEach(r => {
        kinds.add(r.key.split(':')[0]);
        const window = Math.min(28, (last.get(r.key) ?? i) - i + 1);
        expect(r.usefulDays, `${r.key}, jour ${i}`).toBeGreaterThanOrEqual(window);
        expect(Number.isInteger(r.usefulDays) && r.usefulDays >= 1 && r.usefulDays <= 36, r.key).toBe(true);
      }),
    );
    // Le jeu d'essai couvre bien les familles de rappels.
    expect([...kinds].sort()).toEqual(
      expect.arrayContaining([
        'behind',
        'fiscal-anniversary',
        'loan-end',
        'loan-relay',
        'loan-reserve',
        'money-back',
        'parental',
        'payday',
        'payday-followup',
        'recap',
        'recurring',
        'restitution-day',
        'restitution-prep',
        'stale',
        'sub',
        'tax-notice',
        'tax-return',
        'year-closing',
      ]),
    );
  });

  it("il porte des dates : ni « aujourd'hui », ni « demain », ni « dans 3 jours », ni « il y a 45 jours »", () => {
    for (const list of sent) {
      for (const r of [...list, ...applyDiscreetMode(list)]) {
        expect(`${r.message.title} ${r.message.body}`, r.key).not.toMatch(
          /aujourd.hui|demain|dans \d+ jours?|encore \d+ jours?|reste \d+ jours?|il y a \d+|hier/i,
        );
      }
    }
  });
});
