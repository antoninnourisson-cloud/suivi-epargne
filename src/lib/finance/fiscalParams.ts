// Paramètres fiscaux : barèmes, vérification annuelle, migration, nettoyage.
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { FiscalConfig, TaxBracket, AccountMovement } from '../../types';
import {
  DEFAULT_STANDARD_ALLOWANCE_CAP,
  DEFAULT_STANDARD_ALLOWANCE_MIN,
  DEFAULT_DECOTE,
  SOCIAL_CHARGES_LIFE_INSURANCE,
  DEFAULT_FISCAL_CONFIG,
  TAX_SCALES,
  LATEST_TAX_SCALE,
  TaxScale,
} from '../../constants';
import { formatISODay } from '../dates';

// ---------------------------------------------------------------------------
// Paramètres fiscaux : nouveau barème, vérification annuelle
// ---------------------------------------------------------------------------

/**
 * Tranche « sans limite » : Infinity, `null` une fois passé par le JSON du fichier Drive, ou l'ancien
 * nombre (999 999 999) qu'on demandait de saisir.
 */
export const isUnlimited = (limit: number | null | undefined): boolean =>
  limit === null || limit === undefined || limit >= 999_999_999;
const bracketLimit = (b: TaxBracket) => (isUnlimited(b.limit) ? Infinity : b.limit);
export const sameTaxBrackets = (a: TaxBracket[], b: TaxBracket[]) =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i];
    return y !== undefined && bracketLimit(x) === bracketLimit(y) && Math.abs(x.rate - y.rate) < 1e-9;
  });

/** Écart de la limite proposée pour une tranche ajoutée, à corriger aussitôt. */
const NEW_BRACKET_WIDTH = 10_000;
/**
 * Une tranche de plus, au taux de la dernière : l'impôt ne change pas tant qu'elle n'est pas corrigée.
 * Elle se place avant « et au-delà », au-dessus de la limite précédente. Sans tranche « et au-delà »
 * (supprimée), la nouvelle la recrée : sinon le revenu au-dessus de la dernière limite ne serait plus imposé.
 */
export const withNewBracket = (list: TaxBracket[]): TaxBracket[] => {
  const last = list.at(-1);
  if (!last || !isUnlimited(last.limit)) return [...list, { limit: Infinity, rate: last?.rate ?? 0 }];
  const below = list.at(-2)?.limit ?? 0;
  return [...list.slice(0, -1), { limit: below + NEW_BRACKET_WIDTH, rate: last.rate }, last];
};

/** « Annuler » une suppression : la tranche revient à sa place, sauf si une tranche de même limite existe déjà. */
export const withBracketBack = (list: TaxBracket[], bracket: TaxBracket, index: number): TaxBracket[] =>
  list.some(b => bracketLimit(b) === bracketLimit(bracket))
    ? list
    : [...list.slice(0, index), bracket, ...list.slice(index)];

/** Barème officiel correspondant exactement au barème utilisé, s'il y en a un. */
export const identifyTaxScale = (brackets: TaxBracket[]): TaxScale | undefined =>
  TAX_SCALES.find(sc => sameTaxBrackets(sc.brackets, brackets));

export interface FiscalReview {
  newScale?: TaxScale; // barème officiel plus récent que celui utilisé
  annualCheckDue: boolean; // janvier à mars : paramètres de l'année pas encore vérifiés
}

export const findFiscalReview = (cfg: FiscalConfig, asOfDate: Date = clockDate()): FiscalReview => {
  const current = identifyTaxScale(cfg.taxBrackets);
  const usedYear = current?.year ?? cfg.taxScaleYear;
  const newScale =
    !sameTaxBrackets(cfg.taxBrackets, LATEST_TAX_SCALE.brackets) &&
    (usedYear === undefined || usedYear < LATEST_TAX_SCALE.year)
      ? LATEST_TAX_SCALE
      : undefined;
  const annualCheckDue = asOfDate.getMonth() <= 2 && (cfg.paramsReviewedYear ?? 0) < asOfDate.getFullYear();
  return { newScale, annualCheckDue };
};

/**
 * En début d'année, le barème de l'année n'est pas encore connu de Pécule (loi de finances, puis
 * mise à jour de l'app) : « barème 2026, en attendant celui de 2027 ». `undefined` le reste du temps.
 */
export const pendingTaxScale = (
  cfg: Pick<FiscalConfig, 'taxBrackets'>,
  asOfDate: Date = clockDate(),
): string | undefined => {
  const year = asOfDate.getFullYear();
  return LATEST_TAX_SCALE.year < year && sameTaxBrackets(cfg.taxBrackets, LATEST_TAX_SCALE.brackets)
    ? `barème ${LATEST_TAX_SCALE.year}, en attendant celui de ${year}`
    : undefined;
};

/** Applique un barème officiel en gardant l'ancien dans l'historique. */
export const applyTaxScale = (cfg: FiscalConfig, scale: TaxScale, asOfDate: Date = clockDate()): FiscalConfig => ({
  ...cfg,
  taxBrackets: scale.brackets.map(b => ({ ...b })),
  taxScaleYear: scale.year,
  ...(scale.decote ? { decote: { ...scale.decote } } : {}),
  ...(scale.allowanceCap ? { standardAllowanceCap: scale.allowanceCap } : {}),
  ...(scale.allowanceMin ? { standardAllowanceMin: scale.allowanceMin } : {}),
  taxBracketsHistory: [
    ...(cfg.taxBracketsHistory || []),
    {
      year: identifyTaxScale(cfg.taxBrackets)?.year ?? cfg.taxScaleYear,
      replacedOn: formatISODay(asOfDate),
      brackets: cfg.taxBrackets,
    },
  ],
});

/**
 * Mise à niveau des paramètres fiscaux d'un ancien fichier : seuls les champs ABSENTS sont
 * complétés. Une valeur présente n'est jamais réécrite, même égale au chiffre légal d'une
 * année passée (elle peut être voulue, pour une simulation par exemple) : la veille fiscale
 * propose le nouveau chiffre avec sa source et le rappel de janvier fait vérifier les
 * paramètres, l'utilisateur valide.
 * Seule exception, marquée par l'absence de `socialChargesLifeInsurance` (fichier antérieur
 * aux prélèvements sociaux 2026) : 17,2 % devient 18,6 %, l'assurance vie restant à 17,2 %.
 * Le champ ajouté au passage fait que cette mise à niveau ne joue qu'une fois.
 */
export const migrateFiscalConfig = (cfg: FiscalConfig): FiscalConfig => {
  const out: FiscalConfig = { ...cfg };
  if (out.socialChargesLifeInsurance === undefined) {
    out.socialChargesLifeInsurance = SOCIAL_CHARGES_LIFE_INSURANCE;
    if (Math.abs(out.socialChargesCapital - 0.172) < 1e-9)
      out.socialChargesCapital = DEFAULT_FISCAL_CONFIG.socialChargesCapital;
  }
  // Décote et abattement de la même année que les tranches ; un barème sans les siens, ou saisi à la
  // main, garde le repli.
  const year: Partial<TaxScale> = identifyTaxScale(out.taxBrackets) ?? {};
  if (!out.decote) out.decote = { ...(year.decote ?? DEFAULT_DECOTE) };
  if (out.standardAllowanceMin === undefined)
    out.standardAllowanceMin = year.allowanceMin ?? DEFAULT_STANDARD_ALLOWANCE_MIN;
  if (out.standardAllowanceCap === undefined)
    out.standardAllowanceCap = year.allowanceCap ?? DEFAULT_STANDARD_ALLOWANCE_CAP;
  if (out.lepCeilingPerHalfPart === undefined) out.lepCeilingPerHalfPart = DEFAULT_FISCAL_CONFIG.lepCeilingPerHalfPart;
  if (out.donation75Ceiling === undefined) out.donation75Ceiling = DEFAULT_FISCAL_CONFIG.donation75Ceiling;
  return out;
};

// ---------------------------------------------------------------------------
// Nettoyage des données au chargement
// ---------------------------------------------------------------------------

const cleanLabel = (s: string | undefined) => (s || '').trim().replace(/\s+/g, ' ');

/** Noms et établissements sans espaces superflus (« BPVF » et « BPVF  » feraient deux banques). */
export const normalizeAccounts = <T extends { name: string; institution: string; movements?: AccountMovement[] }>(
  accounts: T[],
): T[] =>
  accounts.map(a => ({
    ...a,
    name: cleanLabel(a.name),
    institution: cleanLabel(a.institution),
    movements: a.movements || [],
  }));

/**
 * Un seul point par mois (le plus récent) : d'anciennes versions en enregistraient
 * plusieurs, d'où des mois répétés dans l'historique.
 */
export const dedupeMonthlySnapshots = <T extends { date: string }>(snapshots: T[]): T[] => {
  const byMonth = new Map<string, T>();
  for (const s of [...snapshots].sort((a, b) => a.date.localeCompare(b.date))) byMonth.set(s.date.slice(0, 7), s);
  return [...byMonth.values()];
};
