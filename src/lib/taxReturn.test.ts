import { describe, it, expect } from 'vitest';
import {
  buildTaxReturnChecklist,
  buildTaxReturnAlert,
  buildTaxReturnReminder,
  taxReturnSeason,
  taxReturnTopics,
  isLikelyForeignAccount,
  TAX_RETURN_CALENDAR_TEXT,
  TAX_RETURN_CALENDAR,
  taxReturnDatedStage,
  describeTaxDeadlines,
  buildTaxReturnDatedReminder,
} from './taxReturn';
import { buildAgenda } from './agenda';
import { setDiscreetAmounts } from './format';
import { migrate } from './schema';
import { AccountMovement, AccountType, GlobalAppData, SavingsAccount } from '../types';

const mv = (
  date: string,
  amount: number,
  type: 'IN' | 'OUT' = 'IN',
  extra: Partial<AccountMovement> = {},
): AccountMovement => ({
  id: `${date}-${amount}-${type}-${extra.kind ?? ''}`,
  date,
  amount,
  type,
  label: 'x',
  ...extra,
});

const acc = (over: Partial<SavingsAccount> & { id: string; type: AccountType }): SavingsAccount => ({
  name: over.id,
  institution: 'Banque',
  totalAmount: over.ownedAmount ?? 0,
  ownedAmount: 0,
  parentalCapital: 0,
  movements: [],
  ...over,
});

const data = (accounts: SavingsAccount[], extra: Partial<GlobalAppData> = {}) => ({
  accounts,
  payslips: [],
  donations: [],
  ...extra,
});
const line = (lines: ReturnType<typeof buildTaxReturnChecklist>, id: string) => lines.find(l => l.id === id);

describe('aide à la déclaration : intérêts imposables', () => {
  const livretBancaire = acc({
    id: 'lb',
    name: 'Livret Boursorama',
    type: AccountType.AUTRE,
    ownedAmount: 1000,
    totalAmount: 1000,
    interestRate: 3,
    movements: [mv('2025-01-01', 1000, 'IN', { tag: 'initial', label: 'Solde initial' })],
  });

  it('calcule 2TR et l’acompte 2CK (12,8 %) sur un livret bancaire, pas sur le Livret A', () => {
    const livretA = acc({
      id: 'la',
      type: AccountType.LIVRET_A,
      ownedAmount: 5000,
      totalAmount: 5000,
      interestRate: 1.7,
      movements: [mv('2025-01-01', 5000)],
    });
    const lines = buildTaxReturnChecklist(data([livretBancaire, livretA]), 2025);
    expect(line(lines, 'interest')).toMatchObject({
      box: '2TR',
      amount: 30,
      confidence: 'estimate',
      section: 'savings',
    });
    expect(line(lines, 'interest')!.note).toMatch(/pré-rempli/);
    expect(line(lines, 'interest-credit')).toMatchObject({ box: '2CK', amount: 4 });
    expect(line(lines, 'interest-credit')!.note).toMatch(/25 000 €.*30 novembre/);
    expect(line(lines, 'interest-option')?.box).toBe('2OP');
    expect(line(lines, 'livrets')?.note).toMatch(/exonérés/);
    expect(lines.every(l => !l.link || l.link.url.startsWith('https://www.'))).toBe(true);
  });

  it('un compte à l’étranger : rien de pré-rempli, formulaire 2047', () => {
    const lines = buildTaxReturnChecklist(data([{ ...livretBancaire, heldAbroad: true }]), 2025);
    expect(line(lines, 'interest')).toBeUndefined();
    expect(line(lines, 'interest-abroad')).toMatchObject({ box: '2047 → 2TR', amount: 30, confidence: 'todo' });
  });

  it('rien sans intérêts', () => {
    const cc = acc({
      id: 'cc',
      type: AccountType.COMPTE_COURANT,
      ownedAmount: 2000,
      totalAmount: 2000,
      interestRate: 0,
    });
    const lines = buildTaxReturnChecklist(data([cc]), 2025);
    expect(lines.some(l => l.id.startsWith('interest'))).toBe(false);
    expect(lines.some(l => l.id.startsWith('cto-'))).toBe(false);
  });

  it('compte-titres : l’IFU (2DC, 2TR, 2CK pré-remplis ; 3VG / 3VH à saisir) et l’option 2OP', () => {
    const cto = acc({ id: 'cto', name: 'Compte-titres', type: AccountType.CTO, ownedAmount: 3000, totalAmount: 3000 });
    const lines = buildTaxReturnChecklist(data([cto]), 2025);
    expect(line(lines, 'cto-income')).toMatchObject({
      box: '2DC · 2TR · 2CK',
      confidence: 'check',
      section: 'savings',
    });
    expect(line(lines, 'cto-income')!.note).toMatch(/IFU.*pré-remplis/);
    expect(line(lines, 'cto-gains')).toMatchObject({ box: '3VG / 3VH', confidence: 'todo' });
    expect(line(lines, 'cto-gains')!.note).toMatch(/Jamais pré-remplies/);
    expect(line(lines, 'cto-gains')!.link!.url).toMatch(/^https:\/\/www\.impots\.gouv\.fr\//);
    expect(line(lines, 'interest-option')?.box).toBe('2OP');
    // Vidé avant l'année et sans mouvement dans l'année, ou tenu à l'étranger : pas d'IFU.
    expect(
      line(buildTaxReturnChecklist(data([{ ...cto, totalAmount: 0, ownedAmount: 0 }]), 2025), 'cto-income'),
    ).toBeUndefined();
    expect(line(buildTaxReturnChecklist(data([{ ...cto, heldAbroad: true }]), 2025), 'cto-income')).toBeUndefined();
  });
});

describe('aide à la déclaration : chiffres légaux dans les textes (AUDIT-FIN-32)', () => {
  const payslips = [
    { id: 'p', extracted: { period: '2025-03', netTaxable: 2000, incomeTaxWithheld: 50 } },
  ] as GlobalAppData['payslips'];
  const notes = (allowanceRate: number) =>
    buildTaxReturnChecklist(
      data([], {
        payslips,
        donations: [{ id: 'd', date: '2025-10-20', amount: 100, organization: 'X', rate: 75, receiptReceived: true }],
      }),
      2025,
      { allowanceRate, allowanceCap: 14555 },
    )
      .map(l => l.note ?? '')
      .join(' ')
      .replace(/[\u202f\u00a0]/g, ' ');
  it('l’abattement suit les paramètres ; les plafonds publics restent lisibles en mode discret', () => {
    expect(notes(0.1)).toContain("L'abattement automatique de 10 %");
    expect(notes(0.12)).toContain("L'abattement automatique de 12 %");
    expect(notes(0.1)).toContain('dans la limite de 1 000 € pour les dons');
    setDiscreetAmounts(true);
    try {
      expect(notes(0.1)).toContain('dans la limite de 1 000 € pour les dons');
    } finally {
      setDiscreetAmounts(false);
    }
  });
});

describe('aide à la déclaration : PER', () => {
  it('somme les versements de l’année (6NS), hors solde initial, valorisation, part des parents et corrections', () => {
    const per = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 5000,
      totalAmount: 5000,
      movements: [
        mv('2025-01-10', 3000, 'IN', { tag: 'initial', label: 'Solde initial' }),
        mv('2025-03-01', 1000),
        mv('2025-09-01', 500),
        mv('2025-12-31', 200, 'IN', { kind: 'valuation' }),
        mv('2025-06-01', 300, 'IN', { kind: 'adjustment' }),
        mv('2024-12-31', 999),
        mv('2025-10-01', 100, 'OUT'),
      ],
    });
    const l = line(buildTaxReturnChecklist(data([per]), 2025), 'per');
    expect(l).toMatchObject({ box: '6NS', amount: 1500, confidence: 'estimate', section: 'deductions' });
    expect(l!.note).toMatch(/plafond.*avis d'impôt/);
    expect(l!.note).toMatch(/6NT/);
    // Solde initial daté de 2025 : il peut contenir des versements de l'année.
    expect(l!.note).toMatch(/solde de départ/);
  });

  it('versement noté en trop, corrigé à la clôture : les versements à déclarer baissent d’autant', () => {
    const per = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 5000,
      totalAmount: 5000,
      movements: [mv('2025-03-01', 1000), mv('2025-03-01', 200, 'OUT', { tag: 'deposit-correction' })],
    });
    expect(line(buildTaxReturnChecklist(data([per]), 2025), 'per')).toMatchObject({ box: '6NS', amount: 800 });
  });

  it('transfert d’un PER vers un autre : ni 6NS, ni montant, comme au Rendement', () => {
    const link = { linkId: 'v', label: 'Virement' };
    const old = acc({
      id: 'ancien',
      type: AccountType.PER,
      ownedAmount: 0,
      totalAmount: 0,
      movements: [mv('2025-05-04', 8000, 'OUT', link)],
    });
    const recent = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 8000,
      totalAmount: 8000,
      movements: [mv('2025-05-04', 8000, 'IN', link)],
    });
    const l = line(buildTaxReturnChecklist(data([old, recent]), 2025), 'per');
    expect(l?.amount).toBeUndefined();
    expect(l!.note).toMatch(/rien à déclarer en 6NS/);
  });

  it('PER sans versement : rien à déclarer', () => {
    const per = acc({ id: 'per', type: AccountType.PER, ownedAmount: 5000, totalAmount: 5000 });
    const l = line(buildTaxReturnChecklist(data([per]), 2025), 'per');
    expect(l?.confidence).toBe('info');
    expect(l?.amount).toBeUndefined();
    expect(l!.note).toMatch(/rien à déclarer en 6NS/);
  });

  it('PER ajouté pendant l’année : son solde de départ peut contenir des versements, pas de « rien à déclarer »', () => {
    const withInitial = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 5000,
      totalAmount: 5000,
      movements: [mv('2025-06-01', 5000, 'IN', { tag: 'initial', label: 'Solde initial' })],
    });
    const opened = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 5000,
      totalAmount: 5000,
      openingDate: '2025-03-15',
    });
    for (const per of [withInitial, opened]) {
      const l = line(buildTaxReturnChecklist(data([per]), 2025), 'per');
      expect(l).toMatchObject({ box: '6NS', confidence: 'check' });
      expect(l?.amount).toBeUndefined();
      expect(l!.note).toMatch(/solde de départ.*2025.*attestation/);
      expect(l!.note).not.toMatch(/rien à déclarer/);
    }
    // Ajouté l'année d'avant : la conclusion « rien à déclarer » reste juste.
    const older = acc({
      id: 'per',
      type: AccountType.PER,
      ownedAmount: 5000,
      totalAmount: 5000,
      openingDate: '2023-01-01',
      movements: [mv('2024-06-01', 5000, 'IN', { tag: 'initial', label: 'Solde initial' })],
    });
    expect(line(buildTaxReturnChecklist(data([older]), 2025), 'per')?.confidence).toBe('info');
  });
});

describe('aide à la déclaration : comptes à l’étranger', () => {
  it('une ligne 8UU par compte tenu à l’étranger : 3916, 3916-bis pour la crypto', () => {
    const lines = buildTaxReturnChecklist(
      data([
        acc({ id: 'rev', name: 'Revolut', institution: 'Revolut', type: AccountType.COMPTE_COURANT, heldAbroad: true }),
        acc({ id: 'bin', name: 'Binance', institution: 'Binance', type: AccountType.CRYPTO, heldAbroad: true }),
        acc({
          id: 'av',
          name: 'AV Luxembourg',
          institution: 'Lux Vie',
          type: AccountType.ASSURANCE_VIE,
          heldAbroad: true,
        }),
      ]),
      2025,
    );
    expect(line(lines, 'abroad-rev')).toMatchObject({ box: '8UU · 3916', confidence: 'todo', label: 'Revolut' });
    expect(line(lines, 'abroad-rev')!.note).toMatch(/1 500 €/);
    expect(line(lines, 'abroad-bin')).toMatchObject({ box: '8UU · 3916-bis' });
    expect(line(lines, 'abroad-bin')!.note).toMatch(/750 €.*1 500 €.*50 000 €/);
    expect(line(lines, 'abroad-av')!.note).toMatch(/3916/);
    expect(taxReturnTopics(lines)).toContain("3 comptes à l'étranger (8UU)");
  });

  it('crypto ou néobanque non précisée : à vérifier ; « non » explicite : rien', () => {
    const lines = buildTaxReturnChecklist(
      data([
        acc({ id: 'c', name: 'Mon wallet', institution: 'Kraken', type: AccountType.CRYPTO }),
        acc({ id: 'n', name: 'Compte N26', institution: 'N26', type: AccountType.COMPTE_COURANT }),
        acc({ id: 'f', name: 'Coinhouse', institution: 'Coinhouse', type: AccountType.CRYPTO, heldAbroad: false }),
        acc({ id: 'b', name: 'Compte joint', institution: 'BNP', type: AccountType.COMPTE_COURANT }),
      ]),
      2025,
    );
    expect(line(lines, 'abroad-check-c')).toMatchObject({ confidence: 'check', box: '3916-bis ?' });
    expect(line(lines, 'abroad-check-n')!.note).toMatch(/IBAN.*FR/);
    expect(line(lines, 'abroad-check-n')!.note).toMatch(/« Compte détenu à l'étranger \? » \(Oui ou Non\)/);
    expect(lines.some(l => l.id.endsWith('-f'))).toBe(false);
    expect(lines.some(l => l.id.endsWith('-b'))).toBe(false);
    expect(taxReturnTopics(lines)).toContain("2 comptes peut-être tenus à l'étranger");
  });

  it('ignore un compte ouvert après l’année déclarée', () => {
    const lines = buildTaxReturnChecklist(
      data([acc({ id: 'rev', type: AccountType.COMPTE_COURANT, heldAbroad: true, openingDate: '2026-03-01' })]),
      2025,
    );
    expect(line(lines, 'abroad-rev')).toBeUndefined();
  });

  it('repère les établissements souvent étrangers', () => {
    expect(
      isLikelyForeignAccount({ type: AccountType.COMPTE_COURANT, institution: 'Trade Republic', name: 'CTO' }),
    ).toBe(true);
    expect(
      isLikelyForeignAccount({ type: AccountType.COMPTE_COURANT, institution: 'Crédit Agricole', name: 'CCP' }),
    ).toBe(false);
    expect(
      isLikelyForeignAccount({ type: AccountType.CRYPTO, institution: 'Ledger', name: 'Clé', heldAbroad: false }),
    ).toBe(false);
  });
});

describe('aide à la déclaration : ventes de crypto', () => {
  const crypto = (movements: AccountMovement[]) =>
    acc({ id: 'c', type: AccountType.CRYPTO, heldAbroad: true, ownedAmount: 1000, totalAmount: 1000, movements });

  it('retraits jusqu’à 305 € : exonérés, mais le 2086 reste à remplir', () => {
    const l = line(
      buildTaxReturnChecklist(
        data([crypto([mv('2025-05-01', 200, 'OUT'), mv('2025-06-01', 50, 'OUT', { kind: 'valuation' })])]),
        2025,
      ),
      'crypto-sales',
    );
    // Rien ne va en 3AN / 3BN sous le seuil : seul le formulaire 2086 est cité.
    expect(l).toMatchObject({ box: '2086', amount: 200, confidence: 'todo' });
    expect(l!.note).toMatch(/305\s€.*exonérées.*2086/);
  });

  it('une correction de versement ou un solde relu n’est pas une vente', () => {
    const lines = buildTaxReturnChecklist(
      data([
        crypto([
          mv('2025-01-05', 900),
          mv('2025-05-01', 400, 'OUT', { tag: 'deposit-correction' }),
          mv('2025-06-01', 500, 'OUT', { kind: 'valuation', tag: 'reread' }),
        ]),
      ]),
      2025,
    );
    const none = buildTaxReturnChecklist(data([crypto([mv('2025-01-05', 900)])]), 2025);
    expect(line(lines, 'crypto-sales')).toEqual(line(none, 'crypto-sales'));
  });

  it('au-delà de 305 € : plus-value en 3AN, moins-value en 3BN, et quoi rassembler', () => {
    const l = line(buildTaxReturnChecklist(data([crypto([mv('2025-05-01', 400, 'OUT')])]), 2025), 'crypto-sales');
    expect(l).toMatchObject({ box: '2086 · 3AN / 3BN', amount: 400 });
    expect(l!.note).toMatch(/3AN.*3BN/);
    expect(l!.note).toMatch(/valeur totale de votre portefeuille/);
    // Un retrait n'est qu'un indice de vente : rien d'affirmé.
    expect(l!.note).toMatch(/Si vos ventes de l'année dépassent 305\s€.*plus-value éventuelle/);
    expect(l!.note).toMatch(/pas forcément une vente/);
    expect(l!.note).not.toMatch(/la plus-value est imposable/);
  });

  it('sans retrait noté : à vérifier (ventes restées sur la plateforme)', () => {
    const l = line(buildTaxReturnChecklist(data([crypto([mv('2024-05-01', 400, 'OUT')])]), 2025), 'crypto-sales');
    expect(l).toMatchObject({ box: '2086', confidence: 'check' });
    expect(l?.amount).toBeUndefined();
  });
});

describe('saison de la déclaration', () => {
  it('du 1er avril au 10 juin, pour les revenus de l’année écoulée', () => {
    expect(taxReturnSeason(new Date(2027, 2, 31))).toBeNull();
    expect(taxReturnSeason(new Date(2027, 3, 1))).toEqual({ incomeYear: 2026 });
    expect(taxReturnSeason(new Date(2027, 5, 10))).toEqual({ incomeYear: 2026 });
    expect(taxReturnSeason(new Date(2027, 5, 11))).toBeNull();
  });

  it('alerte pour tout le monde, sans date inventée', () => {
    const a = buildTaxReturnAlert(data([]), new Date(2027, 3, 15));
    expect(a).toEqual({
      key: 'tax-return-2026',
      incomeYear: 2026,
      title: 'Déclaration des revenus 2026',
      detail: TAX_RETURN_CALENDAR_TEXT,
    });
    expect(TAX_RETURN_CALENDAR_TEXT).not.toMatch(/\d/);
    expect(buildTaxReturnAlert(data([]), new Date(2027, 8, 1))).toBeNull();
  });

  it("l'alerte suit la campagne : l'ouverture en avril, la date limite en mai et juin", () => {
    const detail = (d: Date) => buildTaxReturnAlert(data([]), d)?.detail;
    // Dates de l'année pas encore connues : aucune date inventée.
    expect(detail(new Date(2027, 4, 25))).toBe(
      'La date limite tombe fin mai ou début juin selon votre département : vérifiez la vôtre sur impots.gouv.fr.',
    );
    expect(detail(new Date(2027, 5, 5))).toMatch(/^Dernières dates limites début juin/);
    // Dates connues (2026) : celles qui restent.
    expect(detail(new Date(2026, 4, 25))).toBe(
      'Date limite en ligne : le 28 mai ou le 4 juin, selon votre département.',
    );
    expect(detail(new Date(2026, 5, 4))).toBe('Date limite en ligne : le 4 juin, selon votre département.');
    expect(detail(new Date(2026, 5, 8))).toMatch(/^Les dates limites en ligne sont passées/);
  });

  it('le rappel résume ce qui concerne l’utilisateur', () => {
    const r = buildTaxReturnReminder(
      data([acc({ id: 'per', type: AccountType.PER, movements: [mv('2026-02-01', 100)] })], {
        donations: [{ id: 'd', date: '2026-05-01', amount: 50, organization: 'X', rate: 66, receiptReceived: true }],
      }),
      2026,
    );
    expect(r.detail).toMatch(
      /^À vérifier : vos versements PER \(6NS\) et vos dons \(7UD, 7UF\)\. La déclaration en ligne/,
    );
  });

  it('l’agenda annonce la déclaration même sans don', () => {
    const full = {
      ...data([]),
      expenses: [],
      history: [],
      config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0 },
    } as GlobalAppData;
    const e = buildAgenda(full, new Date(2026, 9, 14)).events.find(x => x.date === '2027-04-10');
    expect(e).toMatchObject({ kind: 'fiscal', title: 'Déclaration des revenus 2026', view: 'donations' });
    expect(e!.detail).toMatch(/fin mai ou début juin/);
  });
});

describe('format du fichier : compte détenu à l’étranger', () => {
  it('garde un oui/non, écarte une valeur illisible', () => {
    const raw = (v: unknown) => ({
      accounts: [
        {
          id: 'a',
          name: 'A',
          type: AccountType.CRYPTO,
          institution: 'X',
          totalAmount: 0,
          ownedAmount: 0,
          parentalCapital: 0,
          heldAbroad: v,
        },
      ],
    });
    expect(migrate(raw(true)).accounts[0].heldAbroad).toBe(true);
    expect(migrate(raw(false)).accounts[0].heldAbroad).toBe(false);
    expect('heldAbroad' in migrate(raw('oui')).accounts[0]).toBe(false);
    expect(
      'heldAbroad' in
        migrate({
          accounts: [
            {
              id: 'b',
              name: 'B',
              type: AccountType.LIVRET_A,
              institution: 'X',
              totalAmount: 0,
              ownedAmount: 0,
              parentalCapital: 0,
            },
          ],
        }).accounts[0],
    ).toBe(false);
  });
});

describe('rappels datés de la déclaration', () => {
  const day = (year: number, month: number, d: number) => ({ year, month, day: d });
  const data = { payslips: [], donations: [], accounts: [] };

  it('dates connues (2026) : début mai, puis la semaine de la première date limite (21 mai)', () => {
    expect(taxReturnDatedStage(day(2026, 5, 1))?.stage).toBe('may');
    expect(taxReturnDatedStage(day(2026, 5, 7))?.stage).toBe('may');
    expect(taxReturnDatedStage(day(2026, 5, 8))).toBeNull();
    expect(taxReturnDatedStage(day(2026, 5, 14))).toBeNull();
    expect(taxReturnDatedStage(day(2026, 5, 15))?.stage).toBe('deadline');
    expect(taxReturnDatedStage(day(2026, 5, 21))?.stage).toBe('deadline');
    expect(taxReturnDatedStage(day(2026, 5, 22))).toBeNull();
    expect(taxReturnDatedStage(day(2026, 5, 4))).toMatchObject({
      incomeYear: 2025,
      deadlines: ['2026-05-21', '2026-05-28', '2026-06-04'],
    });
  });
  it('année absente du calendrier : aucun rappel daté', () => {
    expect(TAX_RETURN_CALENDAR[2027]).toBeUndefined();
    expect(taxReturnDatedStage(day(2027, 5, 3))).toBeNull();
    expect(taxReturnDatedStage(day(2027, 5, 20))).toBeNull();
  });
  it('texte : dates limites en clair et « déjà déclaré ? »', () => {
    expect(describeTaxDeadlines(['2026-05-21', '2026-05-28', '2026-06-04'])).toBe('le 21 mai, le 28 mai ou le 4 juin');
    const may = buildTaxReturnDatedReminder(data, { stage: 'may', incomeYear: 2025, deadlines: ['2026-05-21'] });
    expect(may.title).toBe("Déclaration des revenus 2025 : l'avez-vous faite ?");
    expect(may.detail).toContain('le 21 mai');
    expect(may.detail).toContain('Ignorez ce rappel');
    const last = buildTaxReturnDatedReminder(data, { stage: 'deadline', incomeYear: 2025, deadlines: ['2026-05-21'] });
    expect(last.title).toBe('Déclaration des revenus 2025 : la date limite approche');
  });
});
