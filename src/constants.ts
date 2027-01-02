// ================================================
// FILE: src/constants.ts
// ================================================
import { FiscalConfig, WorkBenefits, TaxBracket } from './types';
import { must } from './lib/must';

// Barèmes officiels de l'impôt sur le revenu (1 part), du plus ancien au plus récent.
// `limit` = borne HAUTE de la tranche. Source : service-public.fr. En ajouter un chaque
// année : l'app propose alors de l'appliquer (voir findFiscalReview).
export interface TaxScale {
  year: number;
  label: string;
  brackets: TaxBracket[];
  // Paramètres publiés avec le barème (appliqués avec lui).
  decote?: { single: number; rate: number; threshold: number };
  allowanceCap?: number;
  allowanceMin?: number;
}
export const TAX_SCALES: TaxScale[] = [
  {
    year: 2024,
    label: 'Barème 2024 (revenus 2023)',
    brackets: [
      { limit: 11294, rate: 0 },
      { limit: 28797, rate: 0.11 },
      { limit: 82341, rate: 0.3 },
      { limit: 177106, rate: 0.41 },
      { limit: Infinity, rate: 0.45 },
    ],
  },
  {
    year: 2026,
    label: 'Barème 2026 (revenus 2025)',
    decote: { single: 897, rate: 0.4525, threshold: 1982 },
    allowanceCap: 14555,
    allowanceMin: 509,
    brackets: [
      { limit: 11600, rate: 0 },
      { limit: 29579, rate: 0.11 },
      { limit: 84577, rate: 0.3 },
      { limit: 181917, rate: 0.41 },
      { limit: Infinity, rate: 0.45 },
    ],
  },
  {
    // Loi de finances pour 2027. Vérifié le 2027-01-02 (pages à jour au 1er janvier 2027) :
    // barème F1419, décote F34328, abattement de 10 % F1989, sur
    // https://www.service-public.gouv.fr/particuliers/vosdroits/
    year: 2027,
    label: 'Barème 2027 (revenus 2026)',
    decote: { single: 915, rate: 0.4525, threshold: 2022 },
    allowanceCap: 14875,
    allowanceMin: 520,
    brackets: [
      { limit: 11855, rate: 0 },
      { limit: 30230, rate: 0.11 },
      { limit: 86438, rate: 0.3 },
      { limit: 185919, rate: 0.41 },
      { limit: Infinity, rate: 0.45 },
    ],
  },
];
export const LATEST_TAX_SCALE = must(TAX_SCALES.at(-1), 'barème le plus récent');

// Abattement de 10 % sur les salaires et décote de 2026 : repli des fichiers antérieurs à l'ajout de ces
// champs, dont le barème est au plus celui de 2026. Le barème suivant apporte les siens (applyTaxScale).
export const DEFAULT_STANDARD_ALLOWANCE_CAP = 14555;
export const DEFAULT_STANDARD_ALLOWANCE_MIN = 509;
export const DEFAULT_DECOTE = { single: 897, rate: 0.4525, threshold: 1982 };
// Prélèvements sociaux 2026 (LFSS 2026) : 18,6 % en général, 17,2 % sur l'assurance vie et l'épargne logement d'avant 2018 (voir socialChargesRateFor).
const SOCIAL_CHARGES_2026 = 0.186;
/**
 * Avant 2026, 17,2 % pour tous les placements : le taux de 18,6 % vaut pour les intérêts versés à
 * partir du 1er janvier 2026. Vérifié le 2026-12-31 :
 * https://www.economie.gouv.fr/particuliers/gerer-mon-argent/gerer-mon-budget-et-mon-epargne/le-livret-depargne-bancaire-comment-ca-marche
 */
export const SOCIAL_CHARGES_BEFORE_2026 = 0.172;
export const SOCIAL_CHARGES_RISE_YEAR = 2026;
export const SOCIAL_CHARGES_LIFE_INSURANCE = 0.172;

export const DEFAULT_FISCAL_CONFIG: FiscalConfig = {
  salaryChargesRate: 0.2232,
  socialChargesCapital: SOCIAL_CHARGES_2026,
  socialChargesLifeInsurance: SOCIAL_CHARGES_LIFE_INSURANCE,
  standardAllowance: 0.1,
  standardAllowanceCap: LATEST_TAX_SCALE.allowanceCap ?? DEFAULT_STANDARD_ALLOWANCE_CAP,
  standardAllowanceMin: LATEST_TAX_SCALE.allowanceMin ?? DEFAULT_STANDARD_ALLOWANCE_MIN,
  decote: LATEST_TAX_SCALE.decote ?? DEFAULT_DECOTE,
  // Dons aux organismes d'aide aux personnes en difficulté : 75 % jusqu'à 2 000 € depuis le
  // 14 octobre 2025 (1 000 € avant).
  donation75Ceiling: 2000,

  ceilings: {
    livretA: 22950,
    ldds: 12000,
    lep: 10000,
  },

  legalMaturity: {
    pea: 5,
    assuranceVie: 8,
    pee: 5,
  },
  // Plafond RFR LEP 2026 pour 1 part (métropole), plus 6 149 € par demi-part. À réviser
  // chaque année : le montant est publié avec la loi de finances.
  lepIncomeCeiling: 23028,
  lepCeilingPerHalfPart: 6149,
  lepHouseholdParts: 1,

  taxBrackets: LATEST_TAX_SCALE.brackets,
  taxScaleYear: LATEST_TAX_SCALE.year,
};

export const DEFAULT_WORK_BENEFITS: WorkBenefits = {
  navigo: {
    active: true,
    basePrice: 90.8,
    refundRate: 67.24,
  },
  mutuelle: {
    active: true,
    totalCost: 50.0,
    employerRate: 50.0,
  },
  mealVouchers: {
    active: true,
    faceValue: 10.0,
    employerRate: 60.0,
    daysPerMonth: 20,
  },
};
