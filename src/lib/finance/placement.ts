// Capacité d'épargne et plan de placement (Pilotage, rappel de paie).
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { FiscalConfig, AccountType, SavingsAccount, GlobalAppData, PayslipExtractedData } from '../../types';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../../constants';
import { formatISODay } from '../dates';
import { formatEUR, listFr } from '../format';
import { type Cents, ZERO, fromCents, minus, plus, shareOut, smallest, toCents } from '../cents';
import { accountCeiling, depositRoom, legalCeiling } from './ceilings';
import { withRateOn } from './interest';
import { computeIncome, computeSavingsCapacity } from './income';
import { totalFixedCharges } from './subscriptions';
import { must } from '../must';

// ---------------------------------------------------------------------------
// Capacité d'épargne et plan de placement (Pilotage)
// ---------------------------------------------------------------------------
// Sortis du composant pour que le serveur (rappel du jour de paie) calcule EXACTEMENT le
// même plan que l'écran Pilotage.

/** « Super net » réel d'une fiche de paie : net payé, sinon net avant impôt − impôt prélevé. */
export const payslipSuperNet = (e: PayslipExtractedData): number | undefined =>
  e.netPaid ??
  (e.netAmount !== undefined && e.incomeTaxWithheld !== undefined ? e.netAmount - e.incomeTaxWithheld : undefined);

/**
 * Capacité d'épargne mensuelle théorique : super net − charges fixes − loisirs − projets.
 * Le super net vient de la fiche de paie de référence si elle en donne un, sinon de la
 * formule (même règle que le Pilotage).
 */
/**
 * Paie mensuelle nette (« super net ») : fiche de paie de référence, sinon la formule, avec les
 * règles de `year` (année de la paie : payYearOf, lib/payCalendar).
 */
export const computeMonthlyPay = (data: GlobalAppData, year?: number): number => {
  const c = data.config || ({} as GlobalAppData['config']);
  const formula = computeIncome(
    {
      grossAnnual: c.grossAnnual ?? 0,
      extraMonthlyIncome: c.extraMonthlyIncome ?? 0,
      taxRateManual: c.taxRateManual ?? 0,
    },
    data.fiscalConfig || DEFAULT_FISCAL_CONFIG,
    data.workBenefits || DEFAULT_WORK_BENEFITS,
    year,
  ).superNet;
  const payslip = (data.payslips || []).find(p => p.id === data.activePayslipId);
  return (payslip && payslipSuperNet(payslip.extracted)) ?? formula;
};

export const computeMonthlySavingsCapacity = (data: GlobalAppData, year?: number): number => {
  const c = data.config || ({} as GlobalAppData['config']);
  const superNet = computeMonthlyPay(data, year);
  const totalFixed = totalFixedCharges(data.expenses || [], data.subscriptions || []);
  return computeSavingsCapacity(superNet, totalFixed, c.leisureBudget ?? 0, c.projectSavings ?? 0);
};

// formatEUR garde ses formateurs Intl en cache : le simulateur appelle le plan de placement
// des dizaines de milliers de fois (fourchette).
const formatEUR2 = (n: number) => formatEUR(n, 0);

/** Le compte après un versement : son solde, et ses versements cumulés s'ils sont connus. */
const withDeposit = (a: SavingsAccount, amount: number): SavingsAccount => ({
  ...a,
  totalAmount: a.totalAmount + amount,
  ...(a.totalDeposits !== undefined ? { totalDeposits: a.totalDeposits + amount } : {}),
});

/** Comptes qui peuvent recevoir automatiquement le surplus une fois les livrets pleins. */
const SURPLUS_TYPES: readonly AccountType[] = [AccountType.ASSURANCE_VIE, AccountType.PEA];

/**
 * Épargne disponible mais imposée, remplie après les livrets réglementés et jusqu'à son
 * plafond : CEL (plafond du compte, sinon le plafond légal) et livret bancaire (plafond du
 * compte). Un livret bancaire sans plafond ne reçoit le reste que s'il n'y a ni Assurance
 * Vie ni PEA.
 */
const AVAILABLE_TAXED_TYPES: readonly AccountType[] = [AccountType.CEL, AccountType.LIVRET_BANCAIRE];

export interface PlacementStep {
  accountId?: string; // absent quand le compte est à ouvrir
  accountName: string;
  type: AccountType;
  rate?: number;
  fillAmount: number;
  isFullAfter: boolean;
  isLiquid: boolean;
  alert?: boolean; // suggestion d'ouvrir un compte (pas de compte réel derrière)
  // Suggestion seulement : le montant n'est PAS retiré du plan (ex. LDDS conseillé alors
  // que le surplus part déjà sur l'Assurance Vie existante).
  infoOnly?: boolean;
  hint?: string;
}

/** Répartition personnalisée : part (en %) de chaque compte. */
export type SavingsSplit = { accountId: string; pct: number }[];

/** Répartition personnalisée en vigueur à cette date, sinon `undefined` (plan automatique). */
export const activeSavingsSplit = (
  config: { savingsSplit?: SavingsSplit; savingsSplitFrom?: string } | undefined,
  asOfDate: Date = clockDate(),
): SavingsSplit | undefined => {
  const split = (config?.savingsSplit || []).filter(s => s.pct > 0);
  if (split.length === 0) return undefined;
  if (config?.savingsSplitFrom && config.savingsSplitFrom > formatISODay(asOfDate)) return undefined;
  return split;
};

/** Une part au moins va à un compte qui existe ; sinon le calcul suit le plan automatique. */
export const splitHasShares = (split: SavingsSplit, accounts: { id: string }[]): boolean =>
  split.some(row => row.pct > 0 && accounts.some(a => a.id === row.accountId));

/**
 * Répartition personnalisée : chaque compte reçoit sa part (pourcentages ramenés à 100 si
 * besoin), dans la limite de la place qui lui reste (depositRoom) ; l'excédent va sur un
 * compte de la répartition qui peut tout prendre, sinon il suit le plan automatique.
 * Les parts sont calculées au centime dès le départ, le centime restant va à la plus grosse (100 €
 * en trois tiers : 33,34 + 33,33 + 33,33) : arrondies après coup, elles dépassaient la place d'un compte.
 */
const splitPlacement = (
  totalToInvest: Cents,
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  split: SavingsSplit,
  asOf: Date,
): PlacementStep[] | null => {
  // Un même compte présent sur deux lignes : parts additionnées (sinon la seconde écraserait
  // la première et le plafond serait vérifié deux fois sur le même solde).
  const merged = new Map<string, number>();
  for (const row of split)
    if (row.pct > 0 && accounts.some(a => a.id === row.accountId))
      merged.set(row.accountId, (merged.get(row.accountId) || 0) + row.pct);
  const valid = [...merged.entries()].map(([accountId, pct]) => ({ accountId, pct }));
  if (valid.length === 0) return null;
  const shares = shareOut(
    totalToInvest,
    valid.map(s => s.pct),
  );
  const byId = new Map<string, PlacementStep>();
  let overflow = ZERO;
  const overflowFrom: string[] = [];
  for (const [i, s] of valid.entries()) {
    const a = accounts.find(x => x.id === s.accountId)!;
    const share = must(shares[i], 'part du compte');
    const room = toCents(depositRoom(a, fiscalConfig));
    const take = smallest(share, room);
    if (share > take) {
      overflow = minus(plus(overflow, share), take);
      overflowFrom.push(a.name);
    }
    if (take > ZERO)
      byId.set(a.id, {
        accountId: a.id,
        accountName: a.name,
        type: a.type,
        rate: a.interestRate,
        fillAmount: fromCents(take),
        isFullAfter: take >= room,
        isLiquid: accountCeiling(a, fiscalConfig) > 0,
      });
  }
  const steps = () => [...byId.values()];
  if (overflow > ZERO) {
    const target = valid
      .map(s => accounts.find(x => x.id === s.accountId)!)
      .find(
        a =>
          accountCeiling(a, fiscalConfig) === 0 &&
          toCents(depositRoom(a, fiscalConfig)) >= plus(toCents(byId.get(a.id)?.fillAmount ?? 0), overflow),
      );
    let where = target ? `vont sur ${target.name}` : 'vont sur les autres comptes';
    if (target) {
      const cur = byId.get(target.id);
      byId.set(
        target.id,
        cur
          ? { ...cur, fillAmount: fromCents(plus(toCents(cur.fillAmount), overflow)) }
          : {
              accountId: target.id,
              accountName: target.name,
              type: target.type,
              rate: target.interestRate,
              fillAmount: fromCents(overflow),
              isFullAfter: false,
              isLiquid: false,
            },
      );
    } else {
      const after = accounts.map(a => {
        const st = byId.get(a.id);
        return st ? withDeposit(a, st.fillAmount) : a;
      });
      const rest = computePlacementStrategy(fromCents(overflow), after, fiscalConfig, undefined, asOf);
      const placed = rest.filter(st => !st.infoOnly);
      if (placed.every(st => !st.accountId)) where = 'restent sur votre compte courant';
      else if (placed.some(st => !st.accountId))
        where = 'vont sur les autres comptes, ou restent sur votre compte courant';
      for (const st of rest) {
        const cur = st.accountId ? byId.get(st.accountId) : undefined;
        if (cur)
          byId.set(cur.accountId!, {
            ...cur,
            fillAmount: fromCents(plus(toCents(cur.fillAmount), toCents(st.fillAmount))),
          });
        else byId.set(st.accountId || st.accountName, st);
      }
    }
    const info: PlacementStep = {
      accountName: 'Répartition',
      type: AccountType.AUTRE,
      fillAmount: fromCents(overflow),
      isFullAfter: false,
      isLiquid: false,
      alert: true,
      infoOnly: true,
      hint: `${overflowFrom.join(', ')} ${overflowFrom.length > 1 ? 'sont pleins' : 'est plein'} : ${formatEUR2(fromCents(overflow))} de votre répartition ${where}.`,
    };
    return [...steps(), info];
  }
  return steps();
};

/**
 * Répartit `total`, au centime : livrets réglementés d'abord (meilleur taux, puis LEP > Livret A
 * > LDDS) jusqu'à leur plafond, puis le CEL et les livrets bancaires plafonnés (disponibles
 * mais imposés), le reste sur l'Assurance Vie et le PEA, au meilleur taux d'abord, sans dépasser
 * 150 000 € de versements sur le PEA (jamais un PEE/PER bloqué ni de la crypto, sauf répartition
 * personnalisée), sinon sur un livret bancaire sans plafond, sinon il reste sur le compte courant
 * avec la suggestion d'ouvrir un PEA ou une Assurance Vie.
 */
export const computePlacementStrategy = (
  total: number,
  allAccounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  split?: SavingsSplit,
  /** Jour du placement : les comptes sont classés au taux de ce jour-là, pas à un taux annoncé pour plus tard. */
  asOf: Date = clockDate(),
): PlacementStep[] => {
  const totalToInvest = toCents(total);
  const accounts = allAccounts.map(a => withRateOn(a, asOf));
  if (split && split.length > 0) {
    const custom = splitPlacement(totalToInvest, accounts, fiscalConfig, split, asOf);
    if (custom) return custom;
  }
  let remainingMoney = totalToInvest;
  const steps: PlacementStep[] = [];
  const liquidTypes = [AccountType.LEP, AccountType.LIVRET_A, AccountType.LDDS];
  const userLiquidAccounts = accounts.filter(a => liquidTypes.includes(a.type));
  const availableAccounts = accounts.filter(a => AVAILABLE_TAXED_TYPES.includes(a.type));
  // Débordement automatique : seulement les enveloppes disponibles (Assurance Vie, PEA).
  // PEE et PER (bloqués), crypto (volatile), immobilier et « Autre » ne reçoivent de
  // l'argent que si la répartition personnalisée les cite.
  const userOtherAccounts = accounts.filter(a => SURPLUS_TYPES.includes(a.type));
  const skipped = accounts.filter(
    a =>
      !liquidTypes.includes(a.type) &&
      !SURPLUS_TYPES.includes(a.type) &&
      !AVAILABLE_TAXED_TYPES.includes(a.type) &&
      a.type !== AccountType.COMPTE_COURANT,
  );

  const priority: Partial<Record<AccountType, number>> = {
    [AccountType.LEP]: 3,
    [AccountType.LIVRET_A]: 2,
    [AccountType.LDDS]: 1,
    [AccountType.CEL]: 1,
  };
  const sortAccounts = (a: SavingsAccount, b: SavingsAccount) => {
    const rateA = a.interestRate || 0;
    const rateB = b.interestRate || 0;
    if (rateA !== rateB) return rateB - rateA;
    return (priority[b.type] || 0) - (priority[a.type] || 0);
  };
  userLiquidAccounts.sort(sortAccounts);
  availableAccounts.sort(sortAccounts);
  userOtherAccounts.sort(sortAccounts);

  // Chaque compte reçoit au plus la place qui lui reste.
  const fillUp = (list: SavingsAccount[]) => {
    for (const acc of list) {
      if (remainingMoney <= ZERO) break;
      const room = toCents(depositRoom(acc, fiscalConfig));
      if (room <= ZERO) continue;
      const fillAmount = smallest(remainingMoney, room);
      steps.push({
        accountId: acc.id,
        accountName: acc.name,
        type: acc.type,
        rate: acc.interestRate,
        fillAmount: fromCents(fillAmount),
        isFullAfter: fillAmount >= room,
        isLiquid: !SURPLUS_TYPES.includes(acc.type),
      });
      remainingMoney = minus(remainingMoney, fillAmount);
    }
  };
  fillUp(userLiquidAccounts);

  // Le reste, dans l'ordre : CEL et livrets bancaires plafonnés, Assurance Vie et PEA, puis un
  // livret bancaire sans plafond.
  const uncapped = (a: SavingsAccount) => accountCeiling(a, fiscalConfig) === 0;
  const destinations = [
    ...availableAccounts.filter(a => !uncapped(a)),
    ...userOtherAccounts,
    ...availableAccounts.filter(uncapped),
  ];

  // Livrets existants pleins et pas de LDDS : en ouvrir un garderait le surplus disponible
  // à tout moment, sans impôt (12 000 €, même taux que le Livret A).
  let ldds: PlacementStep | undefined;
  const livretsState =
    userLiquidAccounts.length + availableAccounts.length > 0
      ? 'Vos livrets sont pleins'
      : "Vous n'avez pas encore de livret";
  if (remainingMoney > ZERO && !accounts.some(a => a.type === AccountType.LDDS)) {
    const livretA = accounts.find(a => a.type === AccountType.LIVRET_A);
    // Ce que vos comptes ne peuvent pas prendre : seul ce manque attendrait sur le compte courant.
    const missing = minus(remainingMoney, ...destinations.map(a => toCents(depositRoom(a, fiscalConfig))));
    const hasDestination = missing <= ZERO;
    const amount = smallest(
      hasDestination ? remainingMoney : missing,
      toCents(legalCeiling(AccountType.LDDS, fiscalConfig)),
    );
    ldds = {
      accountName: 'Ouvrir un LDDS',
      type: AccountType.LDDS,
      rate: livretA?.interestRate,
      fillAmount: fromCents(amount),
      isFullAfter: false,
      isLiquid: true,
      alert: true,
      infoOnly: hasDestination,
      hint: `${livretsState} : ouvrez un LDDS (même taux que le Livret A, disponible à tout moment, sans impôt) pour y placer ${formatEUR2(fromCents(amount))}.`,
    };
    steps.push(ldds);
    if (!hasDestination) remainingMoney = minus(remainingMoney, amount);
  }

  fillUp(destinations);

  if (remainingMoney > ZERO) {
    // Rien de disponible : l'argent reste sur le compte courant (suggestion sans compte
    // réel derrière, donc aucun virement à cocher).
    const why =
      skipped.length > 0
        ? ` ${skipped.map(a => a.name).join(', ')} ${skipped.length > 1 ? 'ne sont pas choisis' : "n'est pas choisi"} automatiquement (argent bloqué ou risqué) : ajoutez-${skipped.length > 1 ? 'les' : 'le'} à votre répartition si vous le souhaitez.`
        : '';
    // Un seul PEA par personne : s'il est plein, il reste l'Assurance Vie.
    const hasPea = userOtherAccounts.some(a => a.type === AccountType.PEA);
    steps.push({
      accountName: hasPea ? 'Ouvrir une Assurance Vie' : 'Ouvrir un PEA/AV',
      type: AccountType.AUTRE,
      rate: 0,
      fillAmount: fromCents(remainingMoney),
      isFullAfter: false,
      isLiquid: false,
      alert: true,
      hint: `${formatEUR2(fromCents(remainingMoney))} de plus que ${hasPea ? 'vos comptes' : 'vos livrets'} ne peuvent accueillir : en attendant, ils restent sur votre compte courant. Ouvrez ${hasPea ? '' : 'un PEA ou '}une Assurance Vie.${why}`,
    });
  }

  // LDDS seulement conseillé : dire où va l'argent en attendant (comptes remplis après lui).
  if (ldds?.infoOnly) {
    const names = steps
      .slice(steps.indexOf(ldds) + 1)
      .filter(st => st.accountId)
      .map(st => st.accountName);
    ldds.hint = `${livretsState} : un LDDS (même taux que le Livret A, disponible à tout moment, sans impôt) accueillerait ${formatEUR2(ldds.fillAmount)} sans les bloquer. En attendant, ce surplus va sur ${listFr(names)}.`;
  }
  return steps;
};
