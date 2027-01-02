import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  applyDecote,
  migrateFiscalConfig,
  computeDonationSummary as _cds,
  computeIncomeTax,
  computeIncome,
  nonDeductibleCsgFromNet,
  computeSavingsCapacity,
  computeWeightedAnnualRate,
  computeCapitalGainsTax,
  computeCreditedParentalInterest,
  computeMaturityCountdown,
  ownedTotalAt,
  computeRecentSavingsRate,
  payslipSuperNet,
  computeAccruedInterest,
  lastRateRevision,
  findStaleRegulatedRates,
  findDueRecurring,
  applyTaxScale,
} from './finance';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS, TAX_SCALES } from '../constants';
// Les valeurs attendues ci-dessous ont été calculées avec le barème 2024 : on le fige ici
// pour que ces tests vérifient l'algorithme, pas le barème de l'année.
/** Paramètres de 2026 : ceux des exemples chiffrés ci-dessous. */
const CFG_2026 = applyTaxScale(DEFAULT_FISCAL_CONFIG, TAX_SCALES[1]);
const LEGACY_CFG = { ...CFG_2026, taxBrackets: TAX_SCALES[0].brackets };
import {
  FiscalConfig,
  TaxBracket,
  WorkBenefits,
  AccountType,
  type AccountMovement,
  type SavingsAccount,
} from '../types';
import { makeMovement } from '../test/factories';

const NO_BENEFITS: WorkBenefits = {
  navigo: { active: false, basePrice: 0, refundRate: 0 },
  mutuelle: { active: false, totalCost: 0, employerRate: 0 },
  mealVouchers: { active: false, faceValue: 0, employerRate: 0, daysPerMonth: 0 },
};

describe('computeIncomeTax (barème progressif FR)', () => {
  const brackets = LEGACY_CFG.taxBrackets;

  it('ne taxe pas un revenu sous le seuil de la 1re tranche', () => {
    expect(computeIncomeTax(10000, brackets)).toBe(0);
  });

  it('ne taxe ni un revenu nul ni un revenu négatif', () => {
    expect(computeIncomeTax(0, brackets)).toBe(0);
    // Une assiette négative ne doit jamais produire un "impôt négatif" (crédit fictif).
    expect(computeIncomeTax(-5000, brackets)).toBe(0);
  });

  it('applique 11% uniquement sur la part dans la 2e tranche', () => {
    // 20 000 imposable : (20000 - 11294) * 0.11
    const expected = (20000 - 11294) * 0.11;
    expect(computeIncomeTax(20000, brackets)).toBeCloseTo(expected, 2);
  });

  it('cumule les tranches 0% / 11% / 30%', () => {
    const taxable = 40000;
    const expected = (28797 - 11294) * 0.11 + (taxable - 28797) * 0.3;
    expect(computeIncomeTax(taxable, brackets)).toBeCloseTo(expected, 2);
  });

  it('traite exactement les bornes du barème', () => {
    // Pile en haut de la tranche à 0% : aucun impôt.
    expect(computeIncomeTax(11294, brackets)).toBeCloseTo(0, 2);
    // Pile en haut de la tranche à 11% : (28797 - 11294) * 0.11 = 1925.33
    expect(computeIncomeTax(28797, brackets)).toBeCloseTo(1925.33, 2);
    // 1 € de plus n'est taxé qu'à 30% : 1925.33 + 0.30
    expect(computeIncomeTax(28798, brackets)).toBeCloseTo(1925.63, 2);
  });

  it('gère la dernière tranche (limit = Infinity)', () => {
    // 500 000 : 17503*0.11 + 53544*0.30 + 94765*0.41 + 322894*0.45
    //         = 1925.33 + 16063.20 + 38853.65 + 145302.30 = 202144.48
    expect(computeIncomeTax(500000, brackets)).toBeCloseTo(202144.48, 2);
  });

  it('donne le même impôt sur un barème désordonné (tranches éditables)', () => {
    // Le bouton « Ajouter tranche » des Paramètres appende en fin de liste : le barème
    // peut être désordonné. 50 000 => 17503*0.11 + 21203*0.30 = 8286.23
    const shuffled = [...brackets].reverse();
    expect(computeIncomeTax(50000, brackets)).toBeCloseTo(8286.23, 2);
    expect(computeIncomeTax(50000, shuffled)).toBeCloseTo(8286.23, 2);
  });

  it('ne laisse pas une tranche Infinity placée en tête tout absorber', () => {
    // Avant correction : 50000 * 0.45 = 22 500 €. Après tri : 8 286,23 €.
    const infinityFirst: TaxBracket[] = [
      { limit: Infinity, rate: 0.45 },
      { limit: 11294, rate: 0 },
      { limit: 28797, rate: 0.11 },
      { limit: 82341, rate: 0.3 },
      { limit: 177106, rate: 0.41 },
    ];
    expect(computeIncomeTax(50000, infinityFirst)).toBeCloseTo(8286.23, 2);
  });

  it('replace une tranche saisie après la dernière (limit null = Infinity)', () => {
    // limit null/undefined vaut Infinity et doit se retrouver en dernier après tri.
    const brokenOrder = [
      { limit: null as unknown as number, rate: 0.45 },
      { limit: 11294, rate: 0 },
      { limit: 28797, rate: 0.11 },
    ];
    // 20 000 : (20000 - 11294) * 0.11 = 957.66 (et non 20000 * 0.45)
    expect(computeIncomeTax(20000, brokenOrder)).toBeCloseTo(957.66, 2);
  });

  it('ne taxe pas deux fois la même part quand deux bornes sont identiques', () => {
    const duplicated: TaxBracket[] = [
      { limit: 10000, rate: 0.1 },
      { limit: 10000, rate: 0.2 },
      { limit: Infinity, rate: 0.3 },
    ];
    // 10000*0.1 (1re) + 0 (borne déjà consommée) + 10000*0.3 = 4000
    expect(computeIncomeTax(20000, duplicated)).toBeCloseTo(4000, 2);
  });
});

describe('computeIncome (super net)', () => {
  const baseInput = {
    grossAnnual: 45000,
    extraMonthlyIncome: 0,
    taxRateManual: 0,
  };

  // Repères calculés à la main pour 45 000 € brut, charges 22,32 % :
  // grossMonth 3750 ; charges 837 ; net 2913 ; + CSG/CRDS non déductible 106,85 (2,9 % de
  // 98,25 % du brut) ; net imposable annuel 36 238,16 ; abattement 10 % = 3 623,82 ;
  // assiette 32 614,35 ; impôt = 17503*0.11 + 3817.35*0.30 = 1925.33 + 1145.20 = 3070.53
  // (au-dessus du seuil de décote).

  it('déduit les charges salariales du brut', () => {
    const r = computeIncome(baseInput, LEGACY_CFG, NO_BENEFITS);
    expect(r.grossMonth).toBeCloseTo(3750, 2);
    expect(r.socialCharges).toBeCloseTo(837, 2);
    expect(r.netSalaryOnly).toBeCloseTo(2913, 2);
    expect(r.netTaxableYear).toBeCloseTo(32614.35, 1);
    expect(r.taxAmount).toBeCloseTo(3070.53, 1);
    expect(r.monthlyTax).toBeCloseTo(255.88, 1);
  });

  it("traite l'autre salaire comme un salaire : imposable, avec l'abattement de 10 % sur le total", () => {
    const base = computeIncome(baseInput, LEGACY_CFG, NO_BENEFITS);
    const r = computeIncome({ ...baseInput, extraMonthlyIncome: 500 }, LEGACY_CFG, NO_BENEFITS);
    // Il s'ajoute au net avant impôt, et aux salaires imposables (case 1AJ) avec sa CSG/CRDS
    // non déductible : brut retrouvé avec le taux de charges du salaire principal.
    const taxableExtra = (500 + nonDeductibleCsgFromNet(500, LEGACY_CFG.salaryChargesRate)) * 12;
    expect(r.netBeforeTax - base.netBeforeTax).toBeCloseTo(500, 6);
    expect(r.netTaxableBeforeAllowance - base.netTaxableBeforeAllowance).toBeCloseTo(taxableExtra, 6);
    // …et l'abattement de 10 % porte sur l'ensemble des salaires (sous le plafond ici).
    expect(r.netTaxableYear - base.netTaxableYear).toBeCloseTo(taxableExtra * 0.9, 6);
    expect(r.taxAmount).toBeGreaterThan(base.taxAmount);
  });

  it("CSG/CRDS non déductible d'un salaire connu par son net : 2,9 % de 98,25 % du brut retrouvé", () => {
    // Net 780 € avec 22 % de charges ⇒ brut 1 000 € ⇒ 1 000 × 0,9825 × 0,029.
    expect(nonDeductibleCsgFromNet(780, 0.22)).toBeCloseTo(1000 * 0.9825 * 0.029, 9);
    // Même résultat que pour le salaire principal au même brut.
    const main = computeIncome({ ...baseInput, grossAnnual: 12_000 }, LEGACY_CFG, NO_BENEFITS);
    const viaNet = nonDeductibleCsgFromNet(main.netSalaryOnly, LEGACY_CFG.salaryChargesRate);
    expect((main.netSalaryOnly + viaNet) * 12).toBeCloseTo(main.netTaxableBeforeAllowance, 6);
    // Rien à ajouter sans salaire ; taux de charges aberrant : le net sert de brut.
    expect(nonDeductibleCsgFromNet(0, 0.22)).toBe(0);
    expect(nonDeductibleCsgFromNet(-50, 0.22)).toBe(0);
    expect(nonDeductibleCsgFromNet(100, 1.2)).toBeCloseTo(100 * 0.9825 * 0.029, 9);
  });

  it("exclut le remboursement Navigo de l'assiette imposable", () => {
    const withNavigo = computeIncome(baseInput, LEGACY_CFG, {
      ...NO_BENEFITS,
      navigo: { active: true, basePrice: 90, refundRate: 50 },
    });
    // Le gain Navigo augmente le net avant impôt mais pas l'assiette (exonéré).
    expect(withNavigo.navigoGain).toBeCloseTo(45, 2);
    expect(withNavigo.netBeforeTax).toBeCloseTo(2913 + 45, 2);
    expect(withNavigo.netTaxableYear).toBeCloseTo(32614.35, 1);
    expect(withNavigo.taxAmount).toBeCloseTo(3070.53, 1);
  });

  it('applique le taux forcé comme le prélèvement à la source : net imposable AVANT abattement', () => {
    // Assiette du PAS : net imposable avant l'abattement de 10 % (CGI art. 204 F), soit
    // 36 238,16 / 12 * 10 % = 301,98 (et non 32 614,35 / 12 * 10 % = 271,79).
    const forced = computeIncome({ ...baseInput, taxRateManual: 10 }, LEGACY_CFG, NO_BENEFITS);
    expect(forced.netTaxableBeforeAllowance).toBeCloseTo(36238.16, 1);
    expect(forced.effectiveMonthlyTax).toBeCloseTo(301.98, 1);
    expect(forced.superNet).toBeCloseTo(forced.superNetRaw - 301.98, 1);

    const forcedWithNavigo = computeIncome({ ...baseInput, taxRateManual: 10 }, LEGACY_CFG, {
      ...NO_BENEFITS,
      navigo: { active: true, basePrice: 90, refundRate: 50 },
    });
    // Même impôt forcé que sans Navigo : le remboursement n'est pas imposé.
    expect(forcedWithNavigo.effectiveMonthlyTax).toBeCloseTo(301.98, 1);
  });

  it("forcer le taux automatique redonne exactement l'impôt du barème (même assiette)", () => {
    const auto = computeIncome(baseInput, LEGACY_CFG, NO_BENEFITS);
    // 3 070,53 / 36 238,16 = 8,473 % (et non 9,41 % rapporté à l'assiette après abattement).
    expect(auto.autoRate).toBeCloseTo(8.473, 2);
    const forced = computeIncome({ ...baseInput, taxRateManual: auto.autoRate }, LEGACY_CFG, NO_BENEFITS);
    expect(forced.effectiveMonthlyTax).toBeCloseTo(auto.monthlyTax, 6);
  });

  it("plafonne l'abattement forfaitaire de 10%", () => {
    // 400 000 brut : net 310 720 + CSG non déductible 11 397 = 322 117 ; abattement plafonné
    // à 14 555 => assiette 307 562 ; impôt = 1925.33 + 16063.20 + 38853.65 + 130456*0.45
    // = 115 547.38.
    const r = computeIncome({ ...baseInput, grossAnnual: 400000 }, LEGACY_CFG, NO_BENEFITS);
    expect(r.netTaxableYear).toBeCloseTo(307562, 0);
    expect(r.taxAmount).toBeCloseTo(115547.38, 0);
  });

  it('retombe sur le plafond par défaut si le champ est absent des données', () => {
    // Rétrocompatibilité : les fichiers enregistrés avant l'ajout du champ n'ont pas
    // standardAllowanceCap. Le résultat doit être identique, et surtout jamais NaN.
    const { standardAllowanceCap: _omit, ...legacyConfig } = LEGACY_CFG;
    const r = computeIncome({ ...baseInput, grossAnnual: 400000 }, legacyConfig as FiscalConfig, NO_BENEFITS);
    expect(r.netTaxableYear).toBeCloseTo(307562, 0);
    expect(r.taxAmount).toBeCloseTo(115547.38, 0);
    expect(Number.isNaN(r.superNet)).toBe(false);
  });

  it('retire mutuelle et tickets resto du super net', () => {
    const r = computeIncome(baseInput, LEGACY_CFG, DEFAULT_WORK_BENEFITS);
    expect(r.superNet).toBeCloseTo(r.superNetRaw - r.effectiveMonthlyTax, 2);
    expect(r.superNetRaw).toBeCloseTo(r.netBeforeTax - r.mutuelleCost - r.swileCost, 2);
    expect(r.mutuelleCost).toBeCloseTo(25, 2);
    expect(r.swileCost).toBeCloseTo(80, 2);
  });

  it('compte le remboursement Navigo comme un gain', () => {
    const withNavigo = computeIncome(baseInput, LEGACY_CFG, {
      ...NO_BENEFITS,
      navigo: { active: true, basePrice: 90, refundRate: 50 },
    });
    expect(withNavigo.navigoGain).toBeCloseTo(45, 2);
  });

  it('Navigo inactif ⇒ 0 €, même si les anciens champs navigoBase/navigoRate traînent dans la config', () => {
    const legacyConfig = { ...baseInput, navigoBase: 90.8, navigoRate: 67.24 };
    const r = computeIncome(legacyConfig, LEGACY_CFG, NO_BENEFITS);
    expect(r.navigoGain).toBe(0);
    expect(r.netBeforeTax).toBeCloseTo(2913, 2);
    const off = computeIncome(baseInput, LEGACY_CFG, NO_BENEFITS);
    expect(r.superNet).toBeCloseTo(off.superNet, 6);
  });

  it('ne produit aucun NaN sur un revenu nul', () => {
    const r = computeIncome({ ...baseInput, grossAnnual: 0 }, LEGACY_CFG, NO_BENEFITS);
    expect(r.netTaxableYear).toBe(0);
    expect(r.taxAmount).toBe(0);
    expect(r.autoRate).toBe(0);
    expect(r.superNet).toBe(0);
  });

  it('applique la décote 2026 aux petits impôts', () => {
    // 24 000 € brut, barème 2026 : assiette 17 394,32 ; impôt brut (17394.32-11600)*0.11 = 637.38 ;
    // décote 897 - 0.4525*637.38 = 608.59 => impôt 28.79.
    const r = computeIncome({ ...baseInput, grossAnnual: 24000 }, CFG_2026, NO_BENEFITS);
    expect(r.netTaxableYear).toBeCloseTo(17394.32, 1);
    expect(r.taxAmount).toBeCloseTo(28.79, 1);
  });

  it('ajoute la part patronale de la mutuelle au net imposable', () => {
    const withMut = computeIncome(baseInput, LEGACY_CFG, {
      ...NO_BENEFITS,
      mutuelle: { active: true, totalCost: 100, employerRate: 50 },
    });
    const without = computeIncome(baseInput, LEGACY_CFG, NO_BENEFITS);
    expect(withMut.netTaxableYear - without.netTaxableYear).toBeCloseTo(50 * 12 * 0.9, 1);
  });
});

describe('applyDecote', () => {
  it('annule un très petit impôt, ne touche pas un impôt au-dessus du seuil', () => {
    expect(applyDecote(500, CFG_2026)).toBe(0);
    expect(applyDecote(2500, CFG_2026)).toBe(2500);
    expect(applyDecote(1200, CFG_2026)).toBeCloseTo(1200 - (897 - 0.4525 * 1200), 5);
  });
});

describe('migrateFiscalConfig', () => {
  it("passe les anciens 17,2 % à 18,6 % et garde 17,2 % pour l'assurance vie", () => {
    const old = {
      ...CFG_2026,
      socialChargesCapital: 0.172,
      socialChargesLifeInsurance: undefined,
      decote: undefined,
    };
    const m = migrateFiscalConfig(old as FiscalConfig);
    expect(m.socialChargesCapital).toBeCloseTo(0.186);
    expect(m.socialChargesLifeInsurance).toBeCloseTo(0.172);
    expect(m.decote?.single).toBe(897);
    // Une seule fois : le champ ajouté marque le fichier comme déjà mis à niveau.
    expect(migrateFiscalConfig({ ...m, socialChargesCapital: 0.172 }).socialChargesCapital).toBe(0.172);
  });
  it('ne touche pas un réglage personnalisé', () => {
    const custom = { ...DEFAULT_FISCAL_CONFIG, socialChargesCapital: 0.2, socialChargesLifeInsurance: undefined };
    expect(migrateFiscalConfig(custom as FiscalConfig).socialChargesCapital).toBe(0.2);
  });
  it("garde une valeur égale au chiffre légal d'une année passée : la veille propose, l'utilisateur valide", () => {
    // Valeurs par défaut d'anciennes versions de l'app : gardées telles quelles.
    for (const [standardAllowanceCap, lepIncomeCeiling] of [
      [14171, 22419],
      [14426, 22823],
    ]) {
      const m = migrateFiscalConfig({
        ...DEFAULT_FISCAL_CONFIG,
        standardAllowanceCap,
        lepIncomeCeiling,
        donation75Ceiling: 1000,
      });
      expect(m).toMatchObject({ standardAllowanceCap, lepIncomeCeiling, donation75Ceiling: 1000 });
    }
  });
  it("complète seulement les champs absents (l'alerte LEP reste désactivée sans plafond)", () => {
    const {
      standardAllowanceCap: _c,
      standardAllowanceMin: _m,
      donation75Ceiling: _d,
      lepCeilingPerHalfPart: _h,
      lepIncomeCeiling: _l,
      ...old
    } = CFG_2026;
    const m = migrateFiscalConfig(old);
    expect(m).toMatchObject({
      standardAllowanceCap: 14555,
      standardAllowanceMin: 509,
      donation75Ceiling: 2000,
      lepCeilingPerHalfPart: 6149,
    });
    expect(m.lepIncomeCeiling).toBeUndefined();
  });
});

describe('computeSavingsCapacity', () => {
  it('soustrait charges fixes, plaisir et projets du super net', () => {
    expect(computeSavingsCapacity(2000, 800, 300, 200)).toBe(700);
  });

  it('retourne une capacité négative en cas de dépassement', () => {
    expect(computeSavingsCapacity(1500, 1200, 400, 100)).toBe(-200);
  });

  it("vaut le super net quand aucune dépense n'est renseignée", () => {
    expect(computeSavingsCapacity(1234.56, 0, 0, 0)).toBeCloseTo(1234.56, 2);
  });
});

describe('computeWeightedAnnualRate', () => {
  // Le temps doit être figé : la pondération dépend de "maintenant" pour l'année en cours,
  // sinon les valeurs attendues changent chaque jour (et à chaque passage d'année).
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retourne le taux courant sans historique', () => {
    expect(computeWeightedAnnualRate(3, undefined, 2026)).toBe(3);
    expect(computeWeightedAnnualRate(3, [], 2026)).toBe(3);
  });

  it("applique le taux courant depuis le dernier changement, pas depuis aujourd'hui", () => {
    // Dernier changement en 2020 : le taux courant couvre toute la période 2026 observée.
    // Avant correction : ~1.008 (le taux courant ne pesait que quelques heures).
    expect(computeWeightedAnnualRate(5, [{ date: '2020-01-01', rate: 1 }], 2026)).toBeCloseTo(5, 10);
  });

  it('pondère par la durée de chaque segment sur une année passée', () => {
    // Taux 2% jusqu'au 1er juillet 2025 (181 j), puis 4% jusqu'au 31/12 inclus (184 j).
    // (181*2 + 184*4) / 365 = 1098 / 365 = 3.008219178...
    const rate = computeWeightedAnnualRate(4, [{ date: '2025-07-01', rate: 2 }], 2025);
    expect(rate).toBeCloseTo(1098 / 365, 10);
  });

  it('compte 365 jours sur une année pleine (31/12 inclus)', () => {
    // Changement daté du 31/12/2025 : 364 j à 2% puis 1 j à 4%.
    // (364*2 + 1*4) / 365 = 732 / 365 = 2.005479452...
    // Le 31/12 compte : sans lui, ce changement aurait un poids nul.
    const rate = computeWeightedAnnualRate(4, [{ date: '2025-12-31', rate: 2 }], 2025);
    expect(rate).toBeCloseTo(732 / 365, 10);
  });

  it('enchaîne plusieurs segments de taux', () => {
    // 1% jusqu'au 01/04 (90 j), 3% jusqu'au 01/10 (183 j), 5% jusqu'au 31/12 (92 j).
    // (90*1 + 183*3 + 92*5) / 365 = 1099 / 365 = 3.010958904...
    const rate = computeWeightedAnnualRate(
      5,
      [
        { date: '2025-04-01', rate: 1 },
        { date: '2025-10-01', rate: 3 },
      ],
      2025,
    );
    expect(rate).toBeCloseTo(1099 / 365, 10);
  });

  it('ne garde que la dernière saisie en cas de dates dupliquées', () => {
    // Règle explicite : à date égale, la dernière valeur du tableau fait foi.
    // (181*9 + 184*4) / 365 = 2365 / 365
    const lastWins = computeWeightedAnnualRate(
      4,
      [
        { date: '2025-07-01', rate: 2 },
        { date: '2025-07-01', rate: 9 },
      ],
      2025,
    );
    expect(lastWins).toBeCloseTo(2365 / 365, 10);

    // Ordre inverse : c'est 2% qui l'emporte => 1098 / 365. Le résultat est donc
    // déterministe (il ne dépend plus du hasard d'un tri stable).
    const reversed = computeWeightedAnnualRate(
      4,
      [
        { date: '2025-07-01', rate: 9 },
        { date: '2025-07-01', rate: 2 },
      ],
      2025,
    );
    expect(reversed).toBeCloseTo(1098 / 365, 10);
  });

  it('ignore un changement daté dans le futur', () => {
    // Le changement du 01/09/2026 n'a pas encore eu lieu au 15/06/2026 : tout le
    // cumul de l'année observée est au taux historisé.
    const rate = computeWeightedAnnualRate(3, [{ date: '2026-09-01', rate: 1 }], 2026);
    expect(rate).toBeCloseTo(1, 10);
  });

  it("pondère l'année en cours jusqu'à aujourd'hui seulement", () => {
    // Au 15/06/2026 : 1% du 01/01 au 01/04 (90 j), puis 4% jusqu'au 15/06 (75 j).
    // (90*1 + 75*4) / 165 = 390 / 165
    const rate = computeWeightedAnnualRate(4, [{ date: '2026-04-01', rate: 1 }], 2026);
    expect(rate).toBeCloseTo(390 / 165, 10);
  });

  it('retourne le taux courant pour une année future', () => {
    expect(computeWeightedAnnualRate(5, [{ date: '2020-01-01', rate: 1 }], 2030)).toBe(5);
  });
});

describe('computeCapitalGainsTax (PFU / prélèvements sociaux)', () => {
  // Attendus en euros, écrits en dur (2026) : 18,6 % de prélèvements sociaux, 17,2 % sur l'assurance vie, PFU 12,8 %.
  const fiscal = LEGACY_CFG; // hérite des taux 2026 de DEFAULT_FISCAL_CONFIG ; legalMaturity: {pea:5, assuranceVie:8, pee:5}
  const NOW = new Date('2026-01-01T00:00:00Z');

  it("n'applique rien à un gain nul ou négatif", () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEA, openingDate: '2020-01-01' }, 0, fiscal, NOW);
    expect(r).toEqual({ grossInterest: 0, socialCharges: 0, incomeTax: 0, netInterest: 0, regime: 'PFU' });
  });

  it('applique le PFU (12,8% IR + prélèvements sociaux) sur un PEA récent', () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEA, openingDate: '2024-01-01' }, 1000, fiscal, NOW);
    expect(r.socialCharges).toBeCloseTo(186, 5);
    expect(r.incomeTax).toBeCloseTo(128, 5);
    expect(r.netInterest).toBeCloseTo(686, 5);
    expect(r.regime).toBe('PFU');
  });

  it("exonère un PEA de plus de 5 ans d'IR, mais garde les prélèvements sociaux", () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEA, openingDate: '2015-01-01' }, 1000, fiscal, NOW);
    expect(r.incomeTax).toBe(0);
    expect(r.socialCharges).toBeCloseTo(186, 5);
    expect(r.netInterest).toBeCloseTo(814, 5);
    expect(r.regime).toBe('EXONERE_IR');
  });

  it("exonère toujours un PEE d'IR, même récent", () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEE, openingDate: '2025-06-01' }, 1000, fiscal, NOW);
    expect(r.incomeTax).toBe(0);
    expect(r.regime).toBe('EXONERE_IR');
  });

  it("exonère un PEE de plus de 5 ans d'IR, comme un PEA", () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEE, openingDate: '2015-01-01' }, 1000, fiscal, NOW);
    expect(r.incomeTax).toBe(0);
    expect(r.regime).toBe('EXONERE_IR');
  });

  it('applique le taux réduit 7,5% + 17,2% social sur une Assurance Vie de plus de 8 ans', () => {
    const r = computeCapitalGainsTax({ type: AccountType.ASSURANCE_VIE, openingDate: '2015-01-01' }, 1000, fiscal, NOW);
    expect(r.incomeTax).toBeCloseTo(75, 5);
    expect(r.socialCharges).toBeCloseTo(172, 5);
    expect(r.netInterest).toBeCloseTo(753, 5);
    expect(r.regime).toBe('AV_REDUIT');
  });

  it('applique le PFU complet sur une Assurance Vie de moins de 8 ans', () => {
    const r = computeCapitalGainsTax({ type: AccountType.ASSURANCE_VIE, openingDate: '2024-01-01' }, 1000, fiscal, NOW);
    expect(r.incomeTax).toBeCloseTo(128, 5);
    expect(r.regime).toBe('PFU');
  });

  it('applique le PFU flat sur le crypto quelle que soit la durée de détention', () => {
    const recent = computeCapitalGainsTax({ type: AccountType.CRYPTO, openingDate: '2025-12-01' }, 1000, fiscal, NOW);
    const old = computeCapitalGainsTax({ type: AccountType.CRYPTO, openingDate: '2010-01-01' }, 1000, fiscal, NOW);
    expect(recent.incomeTax).toBeCloseTo(128, 5);
    expect(old.incomeTax).toBeCloseTo(128, 5); // pas d'exonération par ancienneté pour le crypto
    expect(recent.regime).toBe('PFU');
  });

  it("ne modélise pas l'immobilier ou le PER (régimes trop spécifiques)", () => {
    const immo = computeCapitalGainsTax({ type: AccountType.IMMOBILIER, openingDate: '2010-01-01' }, 1000, fiscal, NOW);
    const per = computeCapitalGainsTax({ type: AccountType.PER, openingDate: '2010-01-01' }, 1000, fiscal, NOW);
    expect(immo).toEqual({
      grossInterest: 1000,
      socialCharges: 0,
      incomeTax: 0,
      netInterest: 1000,
      regime: 'NON_MODELISE',
    });
    expect(per.regime).toBe('NON_MODELISE');
  });

  it("suppose le cas défavorable (compte récent) quand la date d'ouverture est inconnue", () => {
    const r = computeCapitalGainsTax({ type: AccountType.PEA, openingDate: undefined }, 1000, fiscal, NOW);
    expect(r.regime).toBe('PFU'); // jamais d'exonération non prouvée
  });
});

describe('computeCreditedParentalInterest', () => {
  const acc = (interestRate: number, totalAmount: number, ownedAmount: number) => ({
    type: AccountType.LIVRET_A,
    openingDate: '2020-01-01',
    interestRate,
    totalAmount,
    ownedAmount,
    movements: [],
  });
  const split = (accounts: ReturnType<typeof acc>[]) => computeCreditedParentalInterest(accounts, 2025, LEGACY_CFG);

  it('répartit les intérêts entre part propre et part parentale au prorata du capital', () => {
    const r = split([acc(4, 1000, 600)]);
    expect(r.total).toBeCloseTo(40, 5);
    expect(r.own).toBeCloseTo(24, 5);
    expect(r.parental).toBeCloseTo(16, 5);
  });

  it('ignore les comptes sans taux ou à solde nul', () => {
    expect(split([acc(0, 1000, 1000), acc(3, 0, 0)])).toEqual({ total: 0, parental: 0, own: 0 });
  });

  it('cumule plusieurs comptes', () => {
    const r = split([acc(4, 1000, 1000), acc(2, 2000, 0)]); // le premier tout à vous, le second tout aux parents
    expect(r.total).toBeCloseTo(80, 5);
    expect(r.own).toBeCloseTo(40, 5);
    expect(r.parental).toBeCloseTo(40, 5);
  });

  it('ne renvoie jamais une part parentale négative', () => {
    // Garde-fou : ownedAmount ne devrait jamais dépasser totalAmount.
    expect(split([acc(4, 1000, 1500)]).parental).toBe(0);
  });
});

describe('computeMaturityCountdown', () => {
  const fiscal = LEGACY_CFG; // legalMaturity: {pea:5, assuranceVie:8, pee:5}
  const NOW = new Date('2026-01-01T00:00:00Z');

  it('annonce le passage en régime favorable pour un PEA pas encore mature', () => {
    // Ouvert le 01/01/2022 : 4 ans révolus au 01/01/2026, maturité à 5 ans -> ~1 an restant.
    const r = computeMaturityCountdown(
      { type: AccountType.PEA, openingDate: '2022-01-01', interestRate: 5, totalAmount: 1000 },
      fiscal,
      NOW,
    );
    expect(r).not.toBeNull();
    expect(r!.regimeBefore).toBe('PFU');
    expect(r!.regimeAfter).toBe('EXONERE_IR');
    expect(r!.monthsRemaining).toBeGreaterThan(10);
    expect(r!.monthsRemaining).toBeLessThan(14);
    // Économie = 12,8% (part IR du PFU) sur les intérêts annuels actuels (1000*5%=50).
    expect(r!.annualTaxSaving).toBeCloseTo(50 * 0.128, 5);
  });

  it('renvoie null pour un compte déjà mature', () => {
    const r = computeMaturityCountdown(
      { type: AccountType.PEA, openingDate: '2015-01-01', interestRate: 5, totalAmount: 1000 },
      fiscal,
      NOW,
    );
    expect(r).toBeNull();
  });

  it("renvoie null sans date d'ouverture connue", () => {
    const r = computeMaturityCountdown(
      { type: AccountType.PEA, openingDate: undefined, interestRate: 5, totalAmount: 1000 },
      fiscal,
      NOW,
    );
    expect(r).toBeNull();
  });

  it('renvoie null pour un type de compte sans notion de maturité (Livret A, Crypto, Immobilier)', () => {
    expect(
      computeMaturityCountdown(
        { type: AccountType.LIVRET_A, openingDate: '2024-01-01', totalAmount: 1000 },
        fiscal,
        NOW,
      ),
    ).toBeNull();
    expect(
      computeMaturityCountdown({ type: AccountType.CRYPTO, openingDate: '2024-01-01', totalAmount: 1000 }, fiscal, NOW),
    ).toBeNull();
    expect(
      computeMaturityCountdown(
        { type: AccountType.IMMOBILIER, openingDate: '2024-01-01', totalAmount: 1000 },
        fiscal,
        NOW,
      ),
    ).toBeNull();
  });

  it('calcule le passage au taux réduit pour une Assurance Vie pas encore mature', () => {
    // Ouverte le 01/01/2019 : 7 ans révolus au 01/01/2026, maturité à 8 ans.
    const r = computeMaturityCountdown(
      { type: AccountType.ASSURANCE_VIE, openingDate: '2019-01-01', interestRate: 3, totalAmount: 10000 },
      fiscal,
      NOW,
    );
    expect(r).not.toBeNull();
    expect(r!.regimeBefore).toBe('PFU');
    expect(r!.regimeAfter).toBe('AV_REDUIT');
    // Économie = (12,8% - 7,5%) sur les intérêts annuels actuels (10000*3%=300).
    expect(r!.annualTaxSaving).toBeCloseTo(300 * (0.128 - 0.075), 5);
  });

  it('renvoie quand même le compte à rebours sans intérêt connu, avec une économie nulle', () => {
    const r = computeMaturityCountdown(
      { type: AccountType.PEA, openingDate: '2022-01-01', totalAmount: 1000 },
      fiscal,
      NOW,
    );
    expect(r).not.toBeNull();
    expect(r!.annualTaxSaving).toBe(0);
  });
});

describe('ownedTotalAt', () => {
  it('retire les mouvements postérieurs à la date pour reconstruire le solde passé', () => {
    const accounts = [
      {
        ownedAmount: 1000,
        movements: [
          { id: '1', date: '2026-01-10', amount: 200, label: 'x', type: 'IN' as const },
          { id: '2', date: '2026-01-20', amount: 50, label: 'x', type: 'OUT' as const },
        ],
      },
    ];
    // Avant le 10/01 : on retire le dépôt de 200 ET on annule le retrait de 50 (on l'ajoute).
    expect(ownedTotalAt(accounts, '2026-01-05')).toBe(1000 - 200 + 50);
    // Entre les deux mouvements : seul le retrait du 20/01 est encore "futur".
    expect(ownedTotalAt(accounts, '2026-01-15')).toBe(1000 + 50);
    // Après les deux : solde actuel intact.
    expect(ownedTotalAt(accounts, '2026-01-25')).toBe(1000);
  });

  it('cumule plusieurs comptes', () => {
    const accounts = [
      { ownedAmount: 500, movements: [] },
      { ownedAmount: 300, movements: [] },
    ];
    expect(ownedTotalAt(accounts, '2026-01-01')).toBe(800);
  });
});

describe('computeRecentSavingsRate', () => {
  it('renvoie null sans mouvement dans la fenêtre observée', () => {
    const accounts = [{ ownedAmount: 1000, movements: [] }];
    expect(computeRecentSavingsRate(accounts, 3, new Date('2026-01-01'))).toBeNull();
  });

  it('calcule le rythme mensuel sur la fenêtre glissante (trois mois, de quantième à quantième)', () => {
    const now = new Date('2026-01-01T00:00:00');
    const accounts = [
      {
        ownedAmount: 1600,
        movements: [
          { id: '1', date: '2025-11-01', amount: 200, label: 'x', type: 'IN' as const },
          { id: '2', date: '2025-12-01', amount: 200, label: 'x', type: 'IN' as const },
          { id: '3', date: '2025-12-15', amount: 200, label: 'x', type: 'IN' as const },
        ],
      },
    ];
    // Les 3 dépôts (600 au total) sont dans la fenêtre des trois mois -> 600/3 = 200/mois.
    expect(computeRecentSavingsRate(accounts, 3, now)).toBeCloseTo(200, 5);
  });

  it("permet de calculer le rythme d'une fenêtre PASSÉE en décalant asOfDate (utilisé pour la dérive)", () => {
    const accounts = [
      {
        ownedAmount: 1000,
        movements: [{ id: '1', date: '2025-08-01', amount: 90, label: 'x', type: 'IN' as const }],
      },
    ];
    // Fenêtre se terminant le 01/09/2025 (donc [03/06 -> 01/09] environ) contient le dépôt.
    const rate = computeRecentSavingsRate(accounts, 3, new Date('2025-09-01T00:00:00'));
    expect(rate).toBeCloseTo(30, 5); // 90 / 3 mois
    // Fenêtre se terminant aujourd'hui (bien après) ne contient plus ce dépôt isolé.
    expect(computeRecentSavingsRate(accounts, 3, new Date('2026-06-01'))).toBeNull();
  });

  it('ne compte que les versements et retraits : ni intérêts, ni valorisation, ni parents, ni compte courant', () => {
    const now = new Date('2026-01-10T00:00:00');
    const accounts = [
      {
        type: AccountType.LIVRET_A,
        movements: [
          {
            id: '1',
            date: '2025-12-31',
            amount: 120,
            label: 'Intérêts 2025',
            type: 'IN' as const,
            kind: 'adjustment' as const,
          },
          { id: '2', date: '2025-12-05', amount: 400, label: 'Versement', type: 'IN' as const },
          {
            id: '3',
            date: '2025-12-06',
            amount: 1000,
            label: 'Part des parents (+)',
            type: 'IN' as const,
            kind: 'parental' as const,
          },
          { id: '4', date: '2025-11-20', amount: 100, label: 'Retrait', type: 'OUT' as const },
        ],
      },
      {
        type: AccountType.CTO,
        movements: [
          {
            id: '5',
            date: '2025-12-15',
            amount: 900,
            label: 'Valorisation (+)',
            type: 'IN' as const,
            kind: 'valuation' as const,
          },
        ],
      },
      {
        type: AccountType.COMPTE_COURANT,
        movements: [{ id: '6', date: '2025-12-01', amount: 3000, label: 'Paie', type: 'IN' as const }],
      },
    ];
    expect(computeRecentSavingsRate(accounts, 3, now)).toBeCloseTo(100, 5); // (400 − 100) / 3
    // Rien que des intérêts et une valorisation : pas de rythme à extrapoler.
    expect(computeRecentSavingsRate([accounts[1], { movements: [accounts[0].movements[0]] }], 3, now)).toBeNull();
  });

  it('« Repartir de zéro » : ce qui précède ne compte pas, et la moyenne porte sur la durée suivie (AUDIT-FIN-17)', () => {
    const m = (date: string, amount: number) => ({ id: date, date, amount, label: 'x', type: 'IN' as const });
    const accounts = [
      { type: AccountType.LIVRET_A, movements: [m('2026-10-15', 5000), m('2026-11-05', 300), m('2026-12-05', 300)] },
    ];
    const at = (start?: string, now = new Date(2026, 11, 30)) => computeRecentSavingsRate(accounts, 3, now, start);
    expect(at()).toBeCloseTo(5600 / 3, 5);
    // Du 1er novembre au 30 décembre : 60 jours, deux mois.
    expect(at('2026-11-01')).toBeCloseTo(300, 5);
    // Moins d'un mois de suivi : jamais plus que ce qui a été versé ; départ d'avant la fenêtre : trois mois.
    expect(at('2026-12-01')).toBeCloseTo(300, 5);
    expect(at('2026-12-05', new Date(2026, 11, 5))).toBeCloseTo(300, 5);
    expect(at('2025-01-01')).toBeCloseTo(5600 / 3, 5);
    expect(at('2026-12-06')).toBeNull();
  });
});

describe('payslipSuperNet', () => {
  it('préfère le net payé réel de la fiche', () => {
    expect(payslipSuperNet({ netPaid: 2300 })).toBe(2300);
  });
  it('reconstruit net - impôt si netPaid absent', () => {
    expect(payslipSuperNet({ netAmount: 2600, incomeTaxWithheld: 200 })).toBe(2400);
  });
  it('reste indéfini si la fiche est incomplète (la formule prend le relais)', () => {
    expect(payslipSuperNet({ netAmount: 2600 })).toBeUndefined();
  });
});

describe('computeAccruedInterest (règle des quinzaines)', () => {
  const AFTER = new Date('2026-06-01T00:00:00'); // 2025 est une année révolue vue d'ici
  const livret = (over: Partial<SavingsAccount> = {}) => ({
    type: AccountType.LIVRET_A,
    totalAmount: 1000,
    interestRate: 3,
    movements: [],
    ...over,
  });

  it('année pleine sans mouvement : 24 quinzaines au taux annuel', () => {
    // 1000 € à 3% sur les 24 quinzaines = exactement 30 €
    expect(computeAccruedInterest(livret(), 2025, AFTER)).toBeCloseTo(30, 6);
  });

  it('un versement rapporte à partir de la borne STRICTEMENT suivante', () => {
    // Compte vide, 1000 € versés le 3 mars -> comptent à partir du 16 mars.
    // Bornes de 16/03 (index 5) à 16/12 (index 23) = 19 quinzaines.
    const acc = livret({ movements: [{ id: '1', date: '2025-03-03', amount: 1000, label: 'x', type: 'IN' }] });
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeCloseTo(((1000 * 0.03) / 24) * 19, 6);
  });

  it('un versement fait LE 16 ne compte qu au 1er du mois suivant', () => {
    // 16/03 est une borne : le versement de ce jour rapporte à partir du 01/04 (index 6)
    // -> 18 quinzaines. C'est toute la différence avec un versement du 15.
    const le16 = livret({ movements: [{ id: '1', date: '2025-03-16', amount: 1000, label: 'x', type: 'IN' }] });
    const le15 = livret({ movements: [{ id: '1', date: '2025-03-15', amount: 1000, label: 'x', type: 'IN' }] });
    expect(computeAccruedInterest(le16, 2025, AFTER)).toBeCloseTo(((1000 * 0.03) / 24) * 18, 6);
    expect(computeAccruedInterest(le15, 2025, AFTER)).toBeCloseTo(((1000 * 0.03) / 24) * 19, 6);
  });

  it('un retrait fait perdre les intérêts depuis la borne PRÉCÉDENTE', () => {
    // 1000 € présents depuis le début, retirés le 3 mars -> ne rapportent plus depuis le
    // 1er mars (index 4) : seules les quinzaines 0 à 3 comptent.
    const acc = livret({
      totalAmount: 0,
      movements: [{ id: '1', date: '2025-03-03', amount: 1000, label: 'x', type: 'OUT' }],
    });
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeCloseTo(((1000 * 0.03) / 24) * 4, 6);
  });

  it('un retrait fait LE 16 conserve la première quinzaine du mois', () => {
    // Retrait le 16/03 -> perte depuis le 16/03 (index 5), donc 5 quinzaines acquises.
    const acc = livret({
      totalAmount: 0,
      movements: [{ id: '1', date: '2025-03-16', amount: 1000, label: 'x', type: 'OUT' }],
    });
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeCloseTo(((1000 * 0.03) / 24) * 5, 6);
  });

  it('corrige la surévaluation qui motivait ce calcul', () => {
    // LE cas de régression : 5 000 € déposés le 20 novembre. L'ancien calcul
    // (taux × solde du jour) annonçait 150 €. Réel : comptent du 1er décembre
    // (bornes 22 et 23) = 2 quinzaines = 12,50 €.
    const acc = livret({
      totalAmount: 5000,
      movements: [{ id: '1', date: '2025-11-20', amount: 5000, label: 'x', type: 'IN' }],
    });
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeCloseTo(12.5, 6);
    expect(5000 * 0.03).toBeCloseTo(150, 6); // ce que disait l'ancien calcul
  });

  it("ne compte que les quinzaines écoulées sur l'année en cours", () => {
    // Au 1er mars 2025, seules les bornes du 01/01, 16/01, 01/02, 16/02 sont passées
    // (celle du 01/03 n'est pas < asOf) = 4 quinzaines.
    expect(computeAccruedInterest(livret(), 2025, new Date('2025-03-01T00:00:00'))).toBeCloseTo(
      ((1000 * 0.03) / 24) * 4,
      6,
    );
  });

  it('suit les changements de taux au fil des quinzaines', () => {
    // rateHistory : 4% courait jusqu'au 01/07/2025, puis le taux courant 3% prend le relais.
    // 12 quinzaines à 4% (01/01 -> 16/06 inclus) puis 12 à 3%.
    const acc = livret({ interestRate: 3, rateHistory: [{ date: '2025-07-01', rate: 4 }] });
    const expected = ((1000 * 0.04) / 24) * 12 + ((1000 * 0.03) / 24) * 12;
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeCloseTo(expected, 6);
  });

  it('renvoie 0 sans taux, et pour une année future', () => {
    expect(computeAccruedInterest(livret({ interestRate: 0 }), 2025, AFTER)).toBe(0);
    expect(computeAccruedInterest(livret(), 2030, AFTER)).toBe(0);
  });

  it('ne descend jamais sous zéro même si le solde reconstruit est négatif', () => {
    const acc = livret({
      totalAmount: 0,
      movements: [{ id: '1', date: '2025-02-10', amount: 5000, label: 'x', type: 'OUT' }],
    });
    expect(computeAccruedInterest(acc, 2025, AFTER)).toBeGreaterThanOrEqual(0);
  });

  it('applique un prorata journalier hors livret réglementé (pas de quinzaines)', () => {
    // Assurance Vie : 1000 € à 3%, versés au 1er juillet 2025 sur un contrat vide.
    // Du 01/07 au 31/12 = 184 jours -> 1000 * 3% * 184/365.
    const av = {
      type: AccountType.ASSURANCE_VIE,
      totalAmount: 1000,
      interestRate: 3,
      movements: [{ id: '1', date: '2025-07-01', amount: 1000, label: 'x', type: 'IN' as const }],
    };
    expect(computeAccruedInterest(av, 2025, AFTER)).toBeCloseTo((1000 * 0.03 * 184) / 365, 6);
  });
});

describe('lastRateRevision / findStaleRegulatedRates', () => {
  it('identifie la dernière révision (1er février ou 1er août)', () => {
    expect(lastRateRevision(new Date(2026, 0, 15)).key).toBe('2025-08');
    expect(lastRateRevision(new Date(2026, 1, 1)).key).toBe('2026-02');
    expect(lastRateRevision(new Date(2026, 6, 31)).key).toBe('2026-02');
    expect(lastRateRevision(new Date(2026, 7, 1)).key).toBe('2026-08');
  });

  const livretA = { id: 'a', name: 'Livret A', type: AccountType.LIVRET_A, interestRate: 2.4 };

  it('signale un livret non retouché depuis la révision, dans la fenêtre de rappel', () => {
    const r = findStaleRegulatedRates([livretA], new Date(2026, 1, 10));
    expect(r?.accounts.map(a => a.id)).toEqual(['a']);
    expect(r?.revision.key).toBe('2026-02');
  });

  it('ne signale plus un livret dont le taux a été modifié après la révision', () => {
    const updated = { ...livretA, rateHistory: [{ date: '2026-02-03', rate: 3 }] };
    expect(findStaleRegulatedRates([updated], new Date(2026, 1, 10))).toBeNull();
  });

  it('se tait passé la fenêtre de rappel (taux vraisemblablement inchangé)', () => {
    expect(findStaleRegulatedRates([livretA], new Date(2026, 4, 1))).toBeNull();
  });

  it('ignore les comptes non réglementés', () => {
    const av = { id: 'b', name: 'AV', type: AccountType.ASSURANCE_VIE, interestRate: 2 };
    expect(findStaleRegulatedRates([av], new Date(2026, 1, 10))).toBeNull();
  });
});

describe('findDueRecurring', () => {
  const rec = {
    id: 'r1',
    accountId: 'a1',
    amount: 200,
    type: 'IN' as const,
    label: 'Épargne auto',
    dayOfMonth: 5,
    active: true,
  };
  const acc = (movements: AccountMovement[] = []) => [{ id: 'a1', movements }];

  it("n'est pas due avant son jour", () => {
    expect(findDueRecurring([rec], acc(), new Date(2026, 8, 4))).toEqual([]);
  });

  it('est due à partir de son jour, avec la date d échéance du mois', () => {
    const r = findDueRecurring([rec], acc(), new Date(2026, 8, 10));
    expect(r).toHaveLength(1);
    expect(r[0].dueDate).toBe('2026-09-05');
  });

  it('ne se repropose pas une fois enregistrée ce mois-ci, même avec un autre libellé', () => {
    const done = acc([{ id: 'm', date: '2026-09-06', amount: 200, type: 'IN', label: 'Dépôt rapide' }]);
    expect(findDueRecurring([rec], done, new Date(2026, 8, 10))).toEqual([]);
  });

  it('deux échéances identiques se valident une par une (AUDIT-BUG-05)', () => {
    const twin = { ...rec, id: 'r2', label: 'Vacances', dayOfMonth: 3 };
    const on = (movements: AccountMovement[]) =>
      findDueRecurring([rec, twin], acc(movements), new Date(2026, 8, 10)).map(d => d.recurring.id);
    const paid = (id: string, label: string): AccountMovement => ({
      id,
      date: '2026-09-06',
      amount: 200,
      type: 'IN',
      label,
    });
    expect(on([])).toEqual(['r1', 'r2']);
    // Le libellé désigne la sienne ; sans lui, la première du mois.
    expect(on([paid('a', 'épargne auto ')])).toEqual(['r2']);
    expect(on([paid('a', 'Vacances')])).toEqual(['r1']);
    expect(on([paid('a', 'Dépôt rapide')])).toEqual(['r1']);
    expect(on([paid('a', 'Dépôt rapide'), paid('b', 'Épargne auto')])).toEqual([]);
    expect(on([paid('a', 'Dépôt rapide'), paid('b', 'Autre')])).toEqual([]);
    // Écartée ce mois-ci : le mouvement sans nom valide l'autre.
    expect(
      findDueRecurring([rec, twin], acc([paid('a', 'Dépôt rapide')]), new Date(2026, 8, 10), new Set(['r2'])),
    ).toEqual([]);
  });

  it('des intérêts, une correction, des cours, un solde de départ ou la part des parents n’enregistrent rien', () => {
    const kinds: Partial<AccountMovement>[] = [
      { kind: 'adjustment' },
      { kind: 'adjustment', tag: 'interest' },
      { kind: 'valuation' },
      { kind: 'parental' },
      { tag: 'initial' },
    ];
    for (const over of kinds) {
      expect(
        findDueRecurring(
          [rec],
          acc([makeMovement({ date: '2026-09-06', amount: 200, label: 'Épargne auto', ...over })]),
          new Date(2026, 8, 10),
        ),
        JSON.stringify(over),
      ).toHaveLength(1);
    }
  });

  it('un mouvement du mois précédent ne compte pas', () => {
    const lastMonth = acc([{ id: 'm', date: '2026-08-05', amount: 200, type: 'IN', label: 'x' }]);
    expect(findDueRecurring([rec], lastMonth, new Date(2026, 8, 10))).toHaveLength(1);
  });

  it('ramène le jour 31 au dernier jour des mois courts', () => {
    const r31 = { ...rec, dayOfMonth: 31 };
    expect(findDueRecurring([r31], acc(), new Date(2026, 1, 27))).toEqual([]);
    expect(findDueRecurring([r31], acc(), new Date(2026, 1, 28))[0].dueDate).toBe('2026-02-28');
  });

  it("ignore les récurrences inactives, écartées, ou dont le compte n'existe plus", () => {
    const d = new Date(2026, 8, 10);
    expect(findDueRecurring([{ ...rec, active: false }], acc(), d)).toEqual([]);
    expect(findDueRecurring([rec], acc(), d, new Set(['r1']))).toEqual([]);
    expect(findDueRecurring([{ ...rec, accountId: 'gone' }], acc(), d)).toEqual([]);
  });
});

describe('barème 2026', () => {
  it("retrouve l'exemple officiel : 30 000 € imposables → 2 103,99 €", () => {
    expect(computeIncomeTax(30000, CFG_2026.taxBrackets)).toBeCloseTo(2103.99, 2);
  });
});

describe('computeDonationSummary (plafonds)', () => {
  const d = (amount: number, rate: 66 | 75) => ({
    id: String(amount) + rate,
    date: '2026-03-01',
    amount,
    organization: 'X',
    rate,
    receiptReceived: true,
  });
  it("plafonne la réduction à l'impôt dû", () => {
    const s = _cds([d(500, 66)], 2026, { taxDue: 100, taxableIncome: 20000 });
    expect(s.reductionUncapped).toBeCloseTo(330);
    expect(s.reduction).toBe(100);
    expect(s.cappedByTax).toBe(true);
  });
  it('limite la base à 66 % à 20 % du revenu imposable', () => {
    const s = _cds([d(5000, 66)], 2026, { taxableIncome: 10000 });
    expect(s.total66).toBe(2000);
  });
});
