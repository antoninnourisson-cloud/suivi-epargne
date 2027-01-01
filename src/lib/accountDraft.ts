// Saisie de la fiche d'un compte : règles du type, plafond, versements cumulés, contrôle de la
// saisie et compte à enregistrer. Fonctions pures (la fiche elle-même vit dans components/accounts/form).
import { AccountType, type FiscalConfig, type SavingsAccount } from '../types';
import { applyRateChange, hasCeiling, legalCeiling, personalCeiling, tracksDeposits } from './finance';
import { depositsCashPlan, depositsGap, type AccountTouchedField } from './commands';
import type { AccountPerformance } from './performance';
import { defaultAccountName } from './accountTypeNames';
import { isLikelyForeignAccount } from './taxReturn';
import { isUnlikelyBalance, oddAmountsQuestion } from './unlikelyAmount';
import { formatEUR, formatRate, slashDay, withClearAmounts } from './format';

/** Raccourcis de création : choisissent le type (et un nom par défaut modifiable). */
export const ACCOUNT_PRESETS: { type: AccountType; label: string }[] = [
  { type: AccountType.LIVRET_A, label: 'Livret A' },
  { type: AccountType.LDDS, label: 'LDDS' },
  { type: AccountType.LEP, label: 'LEP' },
  { type: AccountType.LIVRET_BANCAIRE, label: 'Livret bancaire' },
  { type: AccountType.ASSURANCE_VIE, label: 'Assurance vie' },
  { type: AccountType.PEA, label: 'PEA' },
  { type: AccountType.CTO, label: 'Compte-titres' },
  { type: AccountType.COMPTE_COURANT, label: 'Compte courant' },
];

// Comptes « avec impôt différé » (tableau « Si vous retiriez vos gains » de Rendement).
const DEFERRED_TAX_TYPES = [
  AccountType.ASSURANCE_VIE,
  AccountType.PEA,
  AccountType.PEE,
  AccountType.CRYPTO,
  AccountType.IMMOBILIER,
  AccountType.CTO,
];
const FEE_TYPES = [AccountType.ASSURANCE_VIE, AccountType.PEA, AccountType.PER, AccountType.CTO];

/** Taux servi par l'établissement (historisé), et non rendement supposé d'un placement. */
const hasServedRate = (t: AccountType) => !tracksDeposits(t) || t === AccountType.ASSURANCE_VIE;

/** Ce que le type choisi fait apparaître dans la fiche. */
export const accountTypeTraits = (type: AccountType) => {
  const market = tracksDeposits(type);
  const servedRate = hasServedRate(type);
  return {
    showFee: FEE_TYPES.includes(type),
    market,
    servedRate,
    assumedRateField: market && !servedRate,
    showDeposits: market,
    toRecover: type === AccountType.A_RECUPERER,
    isTaxable: DEFERRED_TAX_TYPES.includes(type),
  };
};

/** Placement : un 0 % enregistré par l'ancienne fiche voulait dire « pas de taux » (vide). */
export const initialInterestRate = (initial: SavingsAccount | undefined): number | null =>
  initial?.interestRate !== undefined && !(tracksDeposits(initial.type) && initial.interestRate === 0)
    ? initial.interestRate
    : null;

/** Taux servi déjà noté, celui qu'un nouveau taux remplacerait. */
export const previousServedRateOf = (initial: SavingsAccount | undefined): number | undefined =>
  initial &&
  initial.interestRate !== undefined &&
  hasServedRate(initial.type) &&
  !(tracksDeposits(initial.type) && initial.interestRate === 0)
    ? initial.interestRate
    : undefined;

/** Seulement un plafond à vous ; `null` : le compte suit le plafond légal des Paramètres. */
export const initialCeiling = (initial: SavingsAccount | undefined, fiscalConfig: FiscalConfig): number | null =>
  initial ? (personalCeiling(initial, fiscalConfig) ?? null) : null;

export const isCeilingAboveLaw = (type: AccountType, ceiling: number | null, fiscalConfig: FiscalConfig): boolean => {
  const legal = legalCeiling(type, fiscalConfig);
  return hasCeiling(type) && legal > 0 && ceiling !== null && ceiling > legal + 0.004;
};

export const isOwnedNegative = (ownedAmount: number): boolean => ownedAmount < -0.004;

/**
 * Ce que change la saisie des versements cumulés : l'écart, puis ce que « vrai versement » ou
 * « vrai retrait » enregistrerait (l'argent, et le reste de l'écart de solde).
 */
export const depositsChangeOf = ({
  initial,
  showDeposits,
  unreadable,
  totalDeposits,
  ownedAmount,
}: {
  initial: SavingsAccount | undefined;
  showDeposits: boolean;
  unreadable: boolean;
  totalDeposits: number | null;
  ownedAmount: number;
}) => {
  const depositsMoved = initial && showDeposits && !unreadable ? depositsGap(initial, totalDeposits ?? undefined) : 0;
  const cashPlan =
    initial && depositsMoved !== 0
      ? depositsCashPlan(initial, { ownedAmount, totalDeposits: totalDeposits ?? undefined })
      : null;
  const valueMove = cashPlan && Math.abs(cashPlan.valuation) >= 0.005 ? cashPlan.valuation : 0;
  return {
    depositsMoved,
    cash: Math.abs(cashPlan?.cash ?? 0),
    valueMove,
    valueMoveSize: Math.abs(valueMove),
  };
};

/** Plus-value latente : le solde moins les versements. */
export const latentGain = (totalAmount: number, totalDeposits: number): number => totalAmount - totalDeposits;

/** « Détenu à l'étranger » : la réponse, sinon « oui » proposé pour une nouvelle crypto. */
export const heldAbroadOf = (
  heldAbroad: boolean | undefined,
  initial: SavingsAccount | undefined,
  type: AccountType,
): boolean | undefined => heldAbroad ?? (!initial && type === AccountType.CRYPTO ? true : undefined);

/** Sans réponse, mais le compte a l'air d'être à l'étranger. */
export const isAbroadToCheck = (
  heldAbroadValue: boolean | undefined,
  account: { type: AccountType; institution: string; name: string },
): boolean => heldAbroadValue === undefined && isLikelyForeignAccount({ ...account, heldAbroad: undefined });

/** Une saisie illisible dans un champ affiché pour ce type. */
export const hasUnreadableInput = ({
  type,
  rate,
  fee,
  euroFund,
  deposits,
  fields,
}: {
  type: AccountType;
  rate: string | undefined;
  fee: string | undefined;
  euroFund: string | undefined;
  deposits: string | undefined;
  fields: Record<string, boolean>;
}): boolean => {
  const { toRecover, showFee, showDeposits } = accountTypeTraits(type);
  return Boolean(
    (!toRecover && rate !== undefined) ||
    (!toRecover && showFee && fee !== undefined) ||
    (!toRecover && type === AccountType.ASSURANCE_VIE && euroFund !== undefined) ||
    (!toRecover && showDeposits && deposits !== undefined) ||
    Object.values(fields).some(Boolean),
  );
};

/** Pourquoi « Enregistrer » est inactif ; `null` : il ne l'est pas. */
export const whySaveDisabled = (checks: {
  hasUnreadable: boolean;
  ceilingAboveLaw: boolean;
  openingAhead: boolean;
  ownedNegative: boolean;
}): string | null =>
  checks.hasUnreadable || checks.ceilingAboveLaw
    ? 'Corrigez le montant signalé en rouge pour enregistrer.'
    : checks.openingAhead
      ? 'Corrigez la date signalée en rouge pour enregistrer.'
      : checks.ownedNegative
        ? 'Votre part ne peut pas être négative.'
        : null;

/** Nom saisi, espaces répétés réduits. */
const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Question à poser avant d'enregistrer un solde très différent du précédent ; `null` : aucune. */
export const oddBalanceQuestion = ({
  initial,
  touched,
  type,
  name,
  ownedAmount,
  parentalCapital,
}: {
  initial: SavingsAccount | undefined;
  touched: ReadonlySet<AccountTouchedField>;
  type: AccountType;
  name: string;
  ownedAmount: number;
  parentalCapital: number;
}) => {
  if (
    !initial ||
    !(touched.has('owned') || touched.has('total')) ||
    !isUnlikelyBalance(type, initial.ownedAmount, ownedAmount)
  )
    return null;
  const displayName = tidy(name) || initial.name;
  return withClearAmounts(() =>
    oddAmountsQuestion([
      {
        name: `${displayName}${parentalCapital > 0 ? ', votre part' : ''}`,
        amount: ownedAmount,
        known: `Il y avait ${formatEUR(initial.ownedAmount)}.`,
      },
    ]),
  );
};

/** Un raccourci remplace le nom vide, ou celui qu'un autre raccourci avait mis. */
export const presetReplacesName = (name: string): boolean =>
  !name.trim() || ACCOUNT_PRESETS.some(p => p.label === name);

/** Étiquettes avec la nouvelle ; `null` : vide ou déjà là. */
export const withTag = (tags: string[], input: string): string[] | null => {
  const t = input.trim();
  return t && !tags.includes(t) ? [...tags, t] : null;
};

/** Les champs de la fiche, tels que saisis. */
export interface AccountDraftValues {
  type: AccountType;
  name: string;
  institution: string;
  totalAmount: number;
  ownedAmount: number;
  parentalCapital: number;
  interestRate: number | null;
  openingDate: string;
  contractEndDate: string;
  ceiling: number | null;
  tags: string[];
  rateEffectiveDate: string;
  euroFundPct: number | null;
  managementFee: number | null;
  totalDeposits: number | null;
  heldAbroad: boolean | undefined;
  blocked: boolean;
}

/** Le compte à enregistrer, et la date d'effet d'un nouveau taux. */
export const accountToSave = (
  draft: AccountDraftValues,
  initial: SavingsAccount | undefined,
  fiscalConfig: FiscalConfig,
  { today, newId }: { today: string; newId: () => string },
): { account: SavingsAccount; effectiveDate: string } => {
  const { type, name, institution, ceiling, tags } = draft;
  const { toRecover, market, servedRate, showFee, showDeposits, isTaxable } = accountTypeTraits(type);
  const previousServedRate = previousServedRateOf(initial);
  const effectiveDate = draft.rateEffectiveDate || today;

  const newRate = toRecover ? 0 : (draft.interestRate ?? (market ? undefined : 0));
  let rateHistory = initial?.rateHistory || [];
  if (
    servedRate &&
    previousServedRate !== undefined &&
    newRate !== undefined &&
    previousServedRate !== newRate &&
    initial
  ) {
    rateHistory = applyRateChange(initial, newRate, effectiveDate).rateHistory || [];
  }

  const account: SavingsAccount = {
    ...initial,
    movements: initial?.movements ?? [],
    id: initial?.id || newId(),
    name: tidy(name) || defaultAccountName(type, institution),
    type,
    institution: tidy(institution),
    totalAmount: draft.totalAmount,
    ownedAmount: draft.ownedAmount,
    parentalCapital: draft.parentalCapital,
    interestRate: toRecover ? undefined : newRate,
    openingDate: draft.openingDate,
    contractEndDate:
      type === AccountType.PEE || type === AccountType.COMPTE_A_TERME || toRecover
        ? draft.contractEndDate || undefined
        : undefined,
    ceiling: hasCeiling(type) ? personalCeiling({ type, ceiling: ceiling ?? undefined }, fiscalConfig) : undefined,
    isTaxable,
    rateHistory: rateHistory.length > 0 ? rateHistory : undefined,
    tags: tags.length > 0 ? tags : undefined,
    euroFundPct: type === AccountType.ASSURANCE_VIE && draft.euroFundPct !== null ? draft.euroFundPct : undefined,
    managementFee: showFee && draft.managementFee !== null ? draft.managementFee : undefined,
    totalDeposits: showDeposits && draft.totalDeposits !== null ? draft.totalDeposits : undefined,
    heldAbroad: toRecover ? undefined : draft.heldAbroad,
    blocked: type === AccountType.AUTRE && draft.blocked ? true : undefined,
  };
  return { account, effectiveDate };
};

/** La performance observée d'un placement, en une phrase ; `null` : rien à dire. */
export const observedPerformanceText = (
  observed: Pick<AccountPerformance, 'annualized' | 'periodReturn' | 'since'> | null,
): string | null =>
  observed?.annualized !== null && observed?.annualized !== undefined
    ? `Performance observée : ${formatRate(Math.round(observed.annualized * 1000) / 10)} par an depuis le ${slashDay(observed.since)}.`
    : observed?.periodReturn !== null && observed?.periodReturn !== undefined
      ? `Performance observée : ${formatRate(Math.round(observed.periodReturn * 1000) / 10)} depuis le ${slashDay(observed.since)} (moins d'un an : pas encore annualisée).`
      : null;
