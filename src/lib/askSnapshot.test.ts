import { describe, it, expect } from 'vitest';
import { computeYearReview } from './agenda';
import { buildAskSnapshot, ASK_SNAPSHOT_MAX_CHARS } from './askSnapshot';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';

const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'x',
  name: 'x',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  interestRate: 0,
  movements: [],
  ...over,
});
const mv = (date: string, amount: number, type: 'IN' | 'OUT' = 'IN', label = 'Épargne'): AccountMovement => ({
  id: `${date}-${amount}-${type}`,
  date,
  amount,
  label,
  type,
});

const NOW = new Date(2026, 9, 28, 10); // 28 octobre 2026

const base = (over: Partial<GlobalAppData> = {}): GlobalAppData =>
  ({
    accounts: [
      acc({
        id: 'id-livret-secret',
        name: 'Livret A',
        totalAmount: 20000.456,
        ownedAmount: 15000.004,
        parentalCapital: 5000.452,
        interestRate: 2.4,
        openingDate: '2019-03-01',
        movements: [
          mv('2026-07-05', 300),
          mv('2026-08-05', 200.333),
          mv('2026-10-05', 150, 'IN', 'Note privée sur ce versement'),
          mv('2026-10-10', 50, 'OUT'),
        ],
      }),
      acc({
        id: 'pea',
        name: 'PEA Bourse',
        type: AccountType.PEA,
        totalAmount: 8000,
        ownedAmount: 8000,
        interestRate: 5,
        openingDate: '2023-02-01',
      }),
    ],
    expenses: [],
    history: [
      { date: '2026-08-31', totalAmount: 27000.111, ownedAmount: 22000 },
      { date: '2026-09-02', totalAmount: 27500, ownedAmount: 22400 },
      { date: '2026-09-30', totalAmount: 27800, ownedAmount: 22700 },
    ],
    subscriptions: [
      {
        id: 's1',
        name: 'Musique',
        amount: 10.99,
        debitAccount: 'Carte',
        frequency: 'monthly',
        anchorDate: '2026-01-03',
        active: true,
      },
      {
        id: 's2',
        name: 'Ancien',
        amount: 5,
        debitAccount: 'Carte',
        frequency: 'monthly',
        anchorDate: '2026-01-03',
        active: false,
      },
    ],
    recurringMovements: [
      {
        id: 'r1',
        accountId: 'id-livret-secret',
        amount: 100,
        type: 'IN',
        label: 'Virement auto',
        dayOfMonth: 5,
        active: true,
      },
    ],
    payslips: [
      {
        id: 'p1',
        fileId: 'DRIVE-FILE-ID-123',
        fileName: 'paie-septembre.pdf',
        addedAt: '2026-09-30T10:00:00Z',
        reviewed: true,
        extracted: { employer: 'Employeur', period: '2026-09', netPaid: 2345.678, grossAmount: 3000 },
      },
    ],
    donations: [
      {
        id: 'd1',
        date: '2026-02-01',
        amount: 50,
        organization: 'Asso',
        rate: 66,
        receiptReceived: true,
        receiptFileId: 'RECEIPT-ID',
        note: 'NOTE-DON-PRIVEE',
      },
    ],
    parentalRestitution: { plannedDate: '2027-01-01' },
    config: {
      grossAnnual: 36000,
      leisureBudget: 0,
      projectSavings: 0,
      taxRateManual: 0,
      extraMonthlyIncome: 0,
      geminiApiKey: 'AIza-SECRET-GEMINI',
      pickerApiKey: 'PICKER-SECRET',
      rfrByYear: { '2025': 28000 },
    },
    ...over,
  }) as GlobalAppData;

describe('buildAskSnapshot', () => {
  it('ne contient ni clé, ni identifiant Drive, ni texte libre, ni identifiant interne', () => {
    const { json } = buildAskSnapshot(base(), NOW);
    for (const secret of [
      'AIza-SECRET-GEMINI',
      'PICKER-SECRET',
      'DRIVE-FILE-ID-123',
      'paie-septembre.pdf',
      'RECEIPT-ID',
      'NOTE-DON-PRIVEE',
      'Note privée',
      'id-livret-secret',
      'Employeur',
      'Virement auto',
      '@',
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it('arrondit les montants au centime et agrège ce qui est déjà calculé', () => {
    const { json, asOf, truncated } = buildAskSnapshot(base(), NOW, { monthPlan: 700.129 });
    const s = JSON.parse(json);
    expect(asOf).toBe('2026-10-28');
    expect(truncated).toBe(false);
    expect(s.totaux).toEqual({ solde: 28000.46, partPropre: 23000, capitalParental: 5000.45, nombreDeComptes: 2 });
    const livret = s.comptes.find((c: { nom: string }) => c.nom === 'Livret A');
    expect(livret).toMatchObject({
      solde: 20000.46,
      partPropre: 15000,
      capitalParental: 5000.45,
      plafond: 22950,
      resteSousPlafond: 2949.54,
    });
    const pea = s.comptes.find((c: { nom: string }) => c.nom === 'PEA Bourse');
    expect(pea.maturiteFiscale.date).toBe('2028-02-01');
    // PEA : aucun plafond sur la valeur, donc aucun chiffre donné, surtout pas 0 €.
    expect(pea).not.toHaveProperty('plafond');
    expect(pea).not.toHaveProperty('resteSousPlafond');
    // Épargne : octobre 150 − 50, trimestre (oct.) 100, depuis janvier 300 + 200,33 + 100.
    expect(s.epargne).toMatchObject({
      ceMois: 100,
      ceTrimestre: 100,
      depuisLe1erJanvier: 600.33,
      prevueChaqueMois: 700.13,
    });
    // Premier versement en juillet : août (200,33 €) et septembre (0 €) comptent, les mois d'avant juillet non.
    expect(s.epargneParMois.map((m: { moisEpargne: string; epargne: number }) => [m.moisEpargne, m.epargne])).toEqual([
      ['2026-07', 300],
      ['2026-08', 200.33],
      ['2026-09', 0],
      ['2026-10', 100],
    ]);
    // Sans jour de paie : les mois d'épargne sont les mois civils.
    expect(s.epargne.moisEpargneEnCours).toBe('2026-10');
    expect(s.epargneParMois[3]).toEqual({ moisEpargne: '2026-10', depuisLe: '2026-10-01', epargne: 100 });
  });

  it("compte l'épargne par mois d'épargne avec un jour de paie (paie du 27 octobre = novembre)", () => {
    const data = base();
    const s = JSON.parse(buildAskSnapshot({ ...data, config: { ...data.config, paydayDay: 27 } }, NOW).json);
    expect(s.epargne.moisEpargneEnCours).toBe('2026-11');
    expect(s.epargne.note).toMatch(/mois d'épargne/);
    expect(s.epargneParMois).toHaveLength(5);
    expect(s.epargneParMois[4]).toMatchObject({ moisEpargne: '2026-11', depuisLe: '2026-10-27' });
    // Un relevé par mois : le dernier de septembre.
    expect(s.soldesParMois).toEqual([
      { mois: '2026-08', total: 27000.11, partPropre: 22000 },
      { mois: '2026-09', total: 27800, partPropre: 22700 },
    ]);
    expect(s.abonnements).toEqual([
      { nom: 'Musique', montant: 10.99, frequence: 'monthly', coutMensuel: 10.99, compteDebite: 'Carte' },
    ]);
    expect(s.virementsRecurrents[0]).toMatchObject({
      compte: 'Livret A',
      sens: 'versement',
      montant: 100,
      jourDuMois: 5,
    });
    expect(s.paieNetteParMois).toEqual([{ mois: '2026-09', netVerse: 2345.68, brut: 3000 }]);
    expect(s.restitutionParentale).toEqual({ faite: false, datePrevue: '2027-01-01', capitalParentalARendre: 5000.45 });
    expect(s.revenuFiscalDeReference).toEqual([{ anneeDesRevenus: 2025, rfr: 28000 }]);
    expect(s.interets.annee).toBe(2026);
    expect(s.interets.acquisADate).toBeGreaterThan(0);
    expect(s.aVenir60Jours.every((e: { date: string }) => e.date >= '2026-10-28' && e.date <= '2026-12-27')).toBe(true);
  });

  it('est déterministe : même document, même date, même texte', () => {
    expect(buildAskSnapshot(base(), NOW).json).toBe(buildAskSnapshot(base(), NOW).json);
  });

  it('raccourcit les listes au-delà de la taille maximale', () => {
    const many = Array.from({ length: 80 }, (_, i) =>
      acc({
        id: `a${i}`,
        name: `Compte numéro ${i} avec un nom assez long`,
        type: AccountType.ASSURANCE_VIE,
        totalAmount: 1000 + i,
      }),
    );
    const subs = Array.from({ length: 80 }, (_, i) => ({
      id: `s${i}`,
      name: `Abonnement ${i}`,
      amount: 9.99,
      debitAccount: 'Carte',
      frequency: 'monthly' as const,
      anchorDate: '2026-01-03',
      active: true,
    }));
    const data = base({ accounts: many, subscriptions: subs });
    expect(buildAskSnapshot(data, NOW, {}, 1_000_000).truncated).toBe(false);
    const r = buildAskSnapshot(data, NOW, {}, 8_000);
    expect(r.truncated).toBe(true);
    expect(r.json.length).toBeLessThanOrEqual(8_000);
    const s = JSON.parse(r.json);
    expect(s.tronque).toBe(true);
    // Le plus gros solde reste en tête.
    expect(s.comptes[0].nom).toBe('Compte numéro 79 avec un nom assez long');
    expect(ASK_SNAPSHOT_MAX_CHARS).toBeGreaterThan(8_000);
  });

  it('résume une restitution déjà faite et un document vide', () => {
    const done = base({
      parentalRestitution: {
        done: {
          date: '2026-01-01',
          accounts: [{ accountId: 'x', name: 'Livret A', amount: 4000.004 }],
          interestsOffered: [],
        },
      },
    });
    expect(JSON.parse(buildAskSnapshot(done, NOW).json).restitutionParentale).toEqual({
      faite: true,
      date: '2026-01-01',
      montantRendu: 4000,
    });
    const empty = buildAskSnapshot(
      { accounts: [], expenses: [], history: [], config: {} } as unknown as GlobalAppData,
      NOW,
      { taxEstimate: { taxDue: 1234.567, taxableIncome: 30000 } as never },
    );
    const s = JSON.parse(empty.json);
    expect(s.comptes).toEqual([]);
    expect(s.restitutionParentale).toBeUndefined();
    expect(s.impot).toEqual({ annee: 2026, impotEstime: 1234.57, revenuImposableSalaires: 30000 });
  });
});

describe('buildAskSnapshot : deux fiches le même mois (AUDIT-FIN-31)', () => {
  it('le rappel s’ajoute à la fiche du mois, et le résumé le dit', () => {
    const f = (id: string, netPaid: number, addsToPeriod?: boolean) => ({
      id,
      fileId: '',
      fileName: id,
      addedAt: `2026-09-2${id}T00:00:00Z`,
      reviewed: true,
      extracted: { period: '2026-09', netPaid },
      ...(addsToPeriod ? { addsToPeriod } : {}),
    });
    const s = JSON.parse(buildAskSnapshot(base({ payslips: [f('7', 2500), f('8', 420, true)] }), NOW).json);
    expect(s.paieNetteParMois).toEqual([{ mois: '2026-09', netVerse: 2920, fichesAdditionnees: 2 }]);
  });
});

describe('buildAskSnapshot : intérêts de l’année', () => {
  it('un compte vidé puis supprimé en cours d’année compte encore, comme au Rendement et dans « Votre année »', () => {
    const opened = { interestRate: 2, openingDate: '2020-01-01' };
    const gone = acc({
      id: 'g',
      name: 'Ancien',
      ...opened,
      totalAmount: 0,
      ownedAmount: 0,
      movements: [
        { ...mv('2024-01-01', 1200), tag: 'initial' },
        { ...mv('2026-07-01', 1200, 'OUT'), linkId: 'v' },
      ],
    });
    const ldds = acc({
      id: 'l',
      name: 'LDDS',
      type: AccountType.LDDS,
      ...opened,
      totalAmount: 1200,
      ownedAmount: 1200,
      movements: [{ ...mv('2026-07-01', 1200), linkId: 'v' }],
    });
    const interets = (over: Partial<GlobalAppData>) =>
      JSON.parse(buildAskSnapshot(base({ parentalRestitution: undefined, ...over }), new Date(2026, 11, 31, 10)).json)
        .interets;
    expect(interets({ accounts: [ldds, gone] })).toMatchObject({ estimationAnneeComplete: 23 });
    expect(interets({ accounts: [ldds], closedAccounts: [gone] })).toEqual(interets({ accounts: [ldds, gone] }));
    expect(interets({ accounts: [ldds] })).toMatchObject({ estimationAnneeComplete: 11 });
  });
});

describe('buildAskSnapshot : envies', () => {
  it("n'envoie jamais les envies d'achat (nom, lien, prix, note, catégories)", () => {
    const withWishes = base({
      wishes: [
        {
          id: 'w-secret',
          name: 'ENVIE-SECRETE',
          url: 'https://secret.example/ENVIE-LIEN',
          price: 4321.98,
          priceDate: '2026-10-01',
          category: 'CATEGORIE-SECRETE',
          note: 'NOTE-ENVIE-PRIVEE',
        },
      ],
      config: { ...base().config, wishCategories: ['CATEGORIE-SECRETE'] },
    });
    const a = buildAskSnapshot(withWishes, NOW).json;
    for (const secret of [
      'ENVIE-SECRETE',
      'ENVIE-LIEN',
      'secret.example',
      '4321',
      'CATEGORIE-SECRETE',
      'NOTE-ENVIE-PRIVEE',
      'w-secret',
    ])
      expect(a).not.toContain(secret);
    // Même résumé avec ou sans envies.
    expect(a).toBe(buildAskSnapshot(base(), NOW).json);
  });
});

describe('buildAskSnapshot : fin d’année et de trimestre (AUDIT-TIME-02)', () => {
  // 700 € par mois d'épargne toute l'année, puis 100 € le jour de la paie de décembre (24), pour janvier.
  const movements = [
    ...Array.from({ length: 12 }, (_, k) => mv(`2026-${String(k + 1).padStart(2, '0')}-05`, 700)),
    mv('2026-12-24', 100),
  ];
  const year = () => {
    const d = base();
    return {
      ...d,
      accounts: [acc({ name: 'Livret A', openingDate: '2025-01-01', movements: [mv('2025-12-05', 1), ...movements] })],
      config: { ...d.config, paydayDay: 27 },
      payslips: [],
    };
  };
  const epargne = (now: Date) => JSON.parse(buildAskSnapshot(year(), now).json).epargne;

  it('du jour de paie de décembre au 31 : l’année reste entière, comme « Votre année »', () => {
    for (const now of [new Date(2026, 11, 24, 0, 30), new Date(2026, 11, 28), new Date(2026, 11, 31, 23, 59)]) {
      const e = epargne(now);
      expect(e).toMatchObject({
        depuisLe1erJanvier: 8400,
        ceTrimestre: 2100,
        moisEpargneEnCours: '2027-01',
        ceMois: 100,
        dejaPlacePourLAnneeSuivante: 100,
        dejaPlacePourLeTrimestreSuivant: 100,
      });
      expect(e.depuisLe1erJanvier).toBe(computeYearReview(year(), 2026, now).saved);
    }
  });

  it('le 2 janvier : la nouvelle année commence avec ce qui était déjà placé pour elle', () => {
    const now = new Date(2027, 0, 2),
      e = epargne(now);
    expect(e).toMatchObject({ depuisLe1erJanvier: 100, ceTrimestre: 100 });
    expect(e).not.toHaveProperty('dejaPlacePourLAnneeSuivante');
    expect(e.depuisLe1erJanvier).toBe(computeYearReview(year(), 2027, now).saved);
  });
});
