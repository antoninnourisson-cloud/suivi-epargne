// Capacité d'épargne et plan de placement (Pilotage, rappel de paie).
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { FiscalConfig, AccountType, SavingsAccount, GlobalAppData, PayslipExtractedData } from '../../types';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../../constants';
import { formatISODay } from '../dates';
import { formatEUR } from '../format';
import { round2 } from '../money';
import { computeIncome, computeSavingsCapacity } from './income';
import { totalFixedCharges } from './subscriptions';

// ---------------------------------------------------------------------------
// Capacité d'épargne et plan de placement (Pilotage)
// ---------------------------------------------------------------------------
// Sortis du composant pour que le serveur (rappel du jour de paie) calcule EXACTEMENT le
// même plan que l'écran Pilotage.

/** « Super net » réel d'une fiche de paie : net payé, sinon net avant impôt − impôt prélevé. */
export const payslipSuperNet = (e: PayslipExtractedData): number | undefined =>
  e.netPaid ?? (e.netAmount !== undefined && e.incomeTaxWithheld !== undefined
    ? e.netAmount - e.incomeTaxWithheld
    : undefined);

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

/** Comptes qui peuvent recevoir automatiquement le surplus une fois les livrets pleins. */
const SURPLUS_TYPES: readonly AccountType[] = [AccountType.ASSURANCE_VIE, AccountType.PEA];

/**
 * Plafonds légaux des versements de l'épargne logement (les intérêts peuvent les dépasser).
 * Vérifiés le 2026-10-21 : PEL 61 200 € (https://www.service-public.gouv.fr/particuliers/vosdroits/F16140),
 * CEL 15 300 € (https://www.service-public.gouv.fr/particuliers/vosdroits/F16136).
 */
export const PEL_DEPOSIT_CEILING = 61_200;
export const CEL_DEPOSIT_CEILING = 15_300;

/**
 * Épargne disponible mais imposée, remplie après les livrets réglementés et jusqu'à son
 * plafond : CEL (plafond du compte, sinon le plafond légal) et livret bancaire (plafond du
 * compte). Un livret bancaire sans plafond ne reçoit le reste que s'il n'y a ni Assurance
 * Vie ni PEA.
 */
const AVAILABLE_TAXED_TYPES: readonly AccountType[] = [AccountType.CEL, AccountType.LIVRET_BANCAIRE];

export interface PlacementStep {
  accountId?: string;     // absent pour la suggestion « Ouvrir un PEA/AV »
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
  asOfDate: Date = clockDate()
): SavingsSplit | undefined => {
  const split = (config?.savingsSplit || []).filter(s => s.pct > 0);
  if (split.length === 0) return undefined;
  if (config?.savingsSplitFrom && config.savingsSplitFrom > formatISODay(asOfDate)) return undefined;
  return split;
};

/**
 * Montants au centime : chaque part est arrondie, et l'écart d'arrondi va à la plus grosse
 * part, pour que la somme des comptes vaille exactement le total (100 € en trois tiers :
 * 33,34 + 33,33 + 33,33). Les suggestions sans argent derrière (infoOnly) ne comptent pas.
 */
const roundedSteps = (steps: PlacementStep[], total: number): PlacementStep[] => {
  const counted = steps.filter(st => !st.infoOnly).length;
  if (counted === 0 || !(total > 0)) return steps;
  const out = steps.map(st => (st.infoOnly ? st : { ...st, fillAmount: round2(st.fillAmount) }));
  const cents = (n: number) => Math.round(n * 100);
  const diff = cents(round2(total)) - out.reduce((s, st) => s + (st.infoOnly ? 0 : cents(st.fillAmount)), 0);
  // Seul un écart d'arrondi (au plus un centime par part) est corrigé.
  if (diff !== 0 && Math.abs(diff) <= counted) {
    let largest = -1;
    out.forEach((st, i) => { if (!st.infoOnly && (largest < 0 || st.fillAmount > out[largest].fillAmount)) largest = i; });
    out[largest] = { ...out[largest], fillAmount: (cents(out[largest].fillAmount) + diff) / 100 };
  }
  return out;
};

/**
 * Répartition personnalisée : chaque compte reçoit sa part (pourcentages ramenés à 100 si
 * besoin). Un livret plein ne prend que la place qui lui reste ; l'excédent va sur un
 * compte de la répartition sans plafond, sinon il suit le plan automatique.
 */
const splitPlacement = (totalToInvest: number, accounts: SavingsAccount[], fiscalConfig: FiscalConfig, split: SavingsSplit): PlacementStep[] | null => {
  // Un même compte présent sur deux lignes : parts additionnées (sinon la seconde écraserait
  // la première et le plafond serait vérifié deux fois sur le même solde).
  const merged = new Map<string, number>();
  for (const row of split) if (row.pct > 0 && accounts.some(a => a.id === row.accountId)) merged.set(row.accountId, (merged.get(row.accountId) || 0) + row.pct);
  const valid = [...merged.entries()].map(([accountId, pct]) => ({ accountId, pct }));
  const sum = valid.reduce((t, s) => t + s.pct, 0);
  if (sum <= 0) return null;
  const ceilings: Partial<Record<AccountType, number>> = {
    [AccountType.LEP]: fiscalConfig.ceilings.lep, [AccountType.LIVRET_A]: fiscalConfig.ceilings.livretA, [AccountType.LDDS]: fiscalConfig.ceilings.ldds,
    [AccountType.CEL]: CEL_DEPOSIT_CEILING,
  };
  const ceilingOf = (a: SavingsAccount) => (a.ceiling && a.ceiling > 0 ? a.ceiling : ceilings[a.type] || 0);
  const byId = new Map<string, PlacementStep>();
  let overflow = 0;
  const overflowFrom: string[] = [];
  for (const s of valid) {
    const a = accounts.find(x => x.id === s.accountId)!;
    const share = totalToInvest * s.pct / sum;
    const ceiling = ceilingOf(a);
    const room = ceiling > 0 ? Math.max(0, ceiling - a.totalAmount) : Infinity;
    const take = Math.min(share, room);
    if (share - take > 0.005) { overflow += share - take; overflowFrom.push(a.name); }
    if (take > 0.005) byId.set(a.id, { accountId: a.id, accountName: a.name, type: a.type, rate: a.interestRate, fillAmount: take, isFullAfter: take >= room, isLiquid: ceiling > 0 });
  }
  const steps = () => [...byId.values()];
  if (overflow > 0.005) {
    const target = valid.map(s => accounts.find(x => x.id === s.accountId)!).find(a => ceilingOf(a) === 0);
    if (target) {
      const cur = byId.get(target.id);
      byId.set(target.id, cur ? { ...cur, fillAmount: cur.fillAmount + overflow } : { accountId: target.id, accountName: target.name, type: target.type, rate: target.interestRate, fillAmount: overflow, isFullAfter: false, isLiquid: false });
    } else {
      const after = accounts.map(a => { const st = byId.get(a.id); return st ? { ...a, totalAmount: a.totalAmount + st.fillAmount } : a; });
      for (const st of computePlacementStrategy(overflow, after, fiscalConfig)) {
        const cur = st.accountId ? byId.get(st.accountId) : undefined;
        if (cur) byId.set(cur.accountId!, { ...cur, fillAmount: cur.fillAmount + st.fillAmount });
        else byId.set(st.accountId || st.accountName, st);
      }
    }
    const info: PlacementStep = {
      accountName: 'Répartition', type: AccountType.AUTRE, fillAmount: overflow, isFullAfter: false, isLiquid: false, alert: true, infoOnly: true,
      hint: `${overflowFrom.join(', ')} ${overflowFrom.length > 1 ? 'sont pleins' : 'est plein'} : ${formatEUR2(overflow)} de votre répartition vont ${target ? `sur ${target.name}` : 'sur les autres comptes'}.`,
    };
    return [...steps(), info];
  }
  return steps();
};

/**
 * Répartit `totalToInvest` : livrets réglementés d'abord (meilleur taux, puis LEP > Livret A
 * > LDDS) jusqu'à leur plafond, puis le CEL et les livrets bancaires plafonnés (disponibles
 * mais imposés), le reste sur l'Assurance Vie ou le PEA au meilleur taux (jamais un PEE/PER
 * bloqué ni de la crypto, sauf répartition personnalisée), sinon sur un livret bancaire sans
 * plafond, sinon il reste sur le compte courant avec la suggestion d'ouvrir un PEA/AV.
 */
export const computePlacementStrategy = (
  totalToInvest: number,
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  split?: SavingsSplit
): PlacementStep[] => {
  if (split && split.length > 0) {
    const custom = splitPlacement(totalToInvest, accounts, fiscalConfig, split);
    if (custom) return roundedSteps(custom, totalToInvest);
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
  const skipped = accounts.filter(a => !liquidTypes.includes(a.type) && !SURPLUS_TYPES.includes(a.type)
    && !AVAILABLE_TAXED_TYPES.includes(a.type) && a.type !== AccountType.COMPTE_COURANT);

  const priority: Partial<Record<AccountType, number>> = {
    [AccountType.LEP]: 3, [AccountType.LIVRET_A]: 2, [AccountType.LDDS]: 1, [AccountType.CEL]: 1,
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

  // Plafond du compte s'il est renseigné, sinon celui de la config (même règle que
  // le remplissage des livrets et les alertes du Dashboard), ou le plafond légal du CEL.
  const defaults: Partial<Record<AccountType, number>> = {
    [AccountType.LEP]: fiscalConfig.ceilings.lep,
    [AccountType.LIVRET_A]: fiscalConfig.ceilings.livretA,
    [AccountType.LDDS]: fiscalConfig.ceilings.ldds,
    [AccountType.CEL]: CEL_DEPOSIT_CEILING,
  };
  const ceilingOf = (acc: SavingsAccount) => ((acc.ceiling && acc.ceiling > 0) ? acc.ceiling : (defaults[acc.type] || 0));
  const fillUpToCeiling = (list: SavingsAccount[]) => {
    for (const acc of list) {
      if (remainingMoney <= 0) break;
      const availableSpace = Math.max(0, ceilingOf(acc) - acc.totalAmount);
      if (availableSpace > 0) {
        const amountAllocated = Math.min(remainingMoney, availableSpace);
        steps.push({ accountId: acc.id, accountName: acc.name, type: acc.type, rate: acc.interestRate, fillAmount: amountAllocated, isFullAfter: amountAllocated >= availableSpace, isLiquid: true });
        remainingMoney -= amountAllocated;
      }
    }
  };
  fillUpToCeiling(userLiquidAccounts);

  const cappedAvailable = availableAccounts.filter(a => ceilingOf(a) > a.totalAmount);
  // Le reste : Assurance Vie ou PEA, sinon un livret bancaire sans plafond.
  const lastResort: SavingsAccount | undefined = userOtherAccounts[0] ?? availableAccounts.find(a => ceilingOf(a) === 0);

  // Livrets existants pleins et pas de LDDS : en ouvrir un garderait le surplus disponible
  // à tout moment, sans impôt (12 000 €, même taux que le Livret A).
  let ldds: PlacementStep | undefined;
  if (remainingMoney > 0 && !accounts.some(a => a.type === AccountType.LDDS)) {
    const livretA = accounts.find(a => a.type === AccountType.LIVRET_A);
    const amount = Math.min(remainingMoney, fiscalConfig.ceilings.ldds);
    const hasDestination = cappedAvailable.length > 0 || lastResort !== undefined;
    ldds = {
      accountName: 'Ouvrir un LDDS', type: AccountType.LDDS, rate: livretA?.interestRate, fillAmount: amount,
      isFullAfter: false, isLiquid: true, alert: true, infoOnly: hasDestination,
      hint: `Vos livrets sont pleins : ouvrez un LDDS (même taux que le Livret A, disponible à tout moment, sans impôt) pour y placer ${formatEUR2(amount)}.`,
    };
    steps.push(ldds);
    if (!hasDestination) remainingMoney -= amount;
  }

  // Ensuite le CEL et les livrets bancaires plafonnés, jusqu'à leur plafond.
  fillUpToCeiling(cappedAvailable);

  if (remainingMoney > 0) {
    if (lastResort) {
      steps.push({ accountId: lastResort.id, accountName: lastResort.name, type: lastResort.type, rate: lastResort.interestRate, fillAmount: remainingMoney, isFullAfter: false, isLiquid: AVAILABLE_TAXED_TYPES.includes(lastResort.type) });
    } else {
      // Rien de disponible : l'argent reste sur le compte courant (suggestion sans compte
      // réel derrière, donc aucun virement à cocher).
      const why = skipped.length > 0
        ? ` ${skipped.map(a => a.name).join(', ')} ${skipped.length > 1 ? 'ne sont pas choisis' : 'n\'est pas choisi'} automatiquement (argent bloqué ou risqué) : ajoutez-${skipped.length > 1 ? 'les' : 'le'} à votre répartition si vous le souhaitez.`
        : '';
      steps.push({ accountName: 'Ouvrir un PEA/AV', type: AccountType.AUTRE, rate: 0, fillAmount: remainingMoney, isFullAfter: false, isLiquid: false, alert: true,
        hint: `${formatEUR2(remainingMoney)} de plus que vos livrets ne peuvent accueillir : en attendant, ils restent sur votre compte courant. Ouvrez un PEA ou une Assurance Vie.${why}` });
    }
  }

  // LDDS seulement conseillé : dire où va l'argent en attendant (comptes remplis après lui).
  if (ldds?.infoOnly) {
    const names = steps.slice(steps.indexOf(ldds) + 1).filter(st => st.accountId).map(st => st.accountName);
    const where = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
    ldds.hint = `Vos livrets sont pleins : un LDDS (même taux que le Livret A, disponible à tout moment, sans impôt) accueillerait ${formatEUR2(ldds.fillAmount)} sans les bloquer. En attendant, ce surplus va sur ${where}.`;
  }
  return roundedSteps(steps, totalToInvest);
};
