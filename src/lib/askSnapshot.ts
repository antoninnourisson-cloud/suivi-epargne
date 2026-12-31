// ================================================
// FILE: src/lib/askSnapshot.ts
// « Demander à Pécule » : résumé compact des données, envoyé à Gemini avec chaque question.
// Construit à partir de ce que l'app calcule déjà (soldes, épargne du mois, intérêts, agenda,
// impôt estimé), par liste blanche : seuls les champs nommés ici partent. Jamais d'e-mail,
// d'identifiant de fichier Drive, de clé API, d'information d'appareil ou de session, de code
// de secours, ni de texte libre (notes, libellés des mouvements et des virements programmés, journal).
//
// Déterministe (même document et même date → même texte), montants arrondis au centime, et
// taille plafonnée : au-delà, les listes les plus longues sont raccourcies.
// ================================================
import type { GlobalAppData } from '../types';
import { withClosedAccounts } from './closedAccounts';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { accountCeiling } from './finance/ceilings';
import { loanStatus, reservableOf } from './loan';
import { round2, sumEuros } from './money';
import { formatISODay, localMonthKey, shiftMonth } from './dates';
import {
  computeCreditedInterest,
  computeCreditedParentalInterest,
  computeMaturityCountdown,
  currentBalance,
  computeMonthlyPay,
  depositRoom,
  isSubscriptionRunning,
  remainingPayments,
  subscriptionMonthlyCost,
  subscriptionShare,
  type SalaryTaxEstimate,
  nextRateChange,
  rateOn,
} from './finance';
import { buildAgenda } from './agenda';
import { savingsByMonth } from './motivation';
import { payslipMonths } from './payslipChecks';
import { currentSavingsMonth } from './payCalendar';
import { must } from './must';

/** Taille maximale du résumé (caractères JSON) : environ 10 000 jetons au plus. */
export const ASK_SNAPSHOT_MAX_CHARS = 40_000;

export interface AskSnapshotExtras {
  /** Impôt sur le revenu estimé de l'année (useDerivedData). */
  taxEstimate?: SalaryTaxEstimate;
  /** Épargne prévue chaque mois (rappel de paie, sinon capacité du Pilotage). */
  monthPlan?: number;
}

export interface AskSnapshotResult {
  json: string;
  /** Date de la photographie, 'AAAA-MM-JJ'. */
  asOf: string;
  /** Des listes ont été raccourcies pour tenir dans la taille maximale. */
  truncated: boolean;
}

const eur = (n: number | undefined): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) ? round2(n) : undefined;
const monthKey = localMonthKey;
const sum = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));

// Listes raccourcies, dans cet ordre, tant que le résumé dépasse la taille maximale.
type Snapshot = Record<string, unknown> & {
  comptes: unknown[];
  epargneParMois: unknown[];
  soldesParMois: unknown[];
  aVenir60Jours: unknown[];
  virementsRecurrents: unknown[];
  abonnements: unknown[];
  paieNetteParMois: unknown[];
};
const SHRINK_STEPS: ((s: Snapshot) => void)[] = [
  s => {
    s.soldesParMois = s.soldesParMois.slice(-12);
  },
  s => {
    s.epargneParMois = s.epargneParMois.slice(-12);
  },
  s => {
    s.aVenir60Jours = s.aVenir60Jours.slice(0, 20);
  },
  s => {
    s.abonnements = s.abonnements.slice(0, 20);
    s.virementsRecurrents = s.virementsRecurrents.slice(0, 20);
  },
  s => {
    s.paieNetteParMois = s.paieNetteParMois.slice(-6);
    s.soldesParMois = s.soldesParMois.slice(-6);
  },
  s => {
    s.comptes = s.comptes.slice(0, 25);
  },
  s => {
    s.aVenir60Jours = [];
    s.abonnements = [];
    s.virementsRecurrents = [];
    s.soldesParMois = [];
  },
  s => {
    s.comptes = s.comptes.slice(0, 10);
    s.epargneParMois = s.epargneParMois.slice(-6);
  },
];

/**
 * Résumé des données pour « Demander à Pécule », au jour `today`. `maxChars` : taille
 * maximale du JSON (par défaut ASK_SNAPSHOT_MAX_CHARS).
 */
export const buildAskSnapshot = (
  data: GlobalAppData,
  today: Date,
  extras: AskSnapshotExtras = {},
  maxChars = ASK_SNAPSHOT_MAX_CHARS,
): AskSnapshotResult => {
  const fiscal = data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG;
  const accounts = data.accounts ?? [];
  const asOf = formatISODay(today);
  const year = today.getFullYear();
  const trackingStart = data.config?.trackingStartDate;

  // Soldes du jour, comme sur l'Accueil : un mouvement daté de plus tard n'y est pas encore.
  const balances = accounts.map(a => ({
    a,
    total: currentBalance(a, asOf, 'total'),
    own: currentBalance(a, asOf),
    parental: currentBalance(a, asOf, 'parental'),
  }));
  // Comptes : le plus gros solde d'abord (ordre stable : puis le nom).
  const sorted = [...balances].sort((x, y) => y.total - x.total || x.a.name.localeCompare(y.a.name, 'fr'));
  const comptes = sorted.map(({ a, total, own, parental }) => {
    // Sans plafond : rien d'écrit, jamais « 0 € ».
    const ceiling = accountCeiling(a, fiscal) || undefined;
    const maturity = computeMaturityCountdown(a, fiscal, today);
    const announced = nextRateChange(a, today);
    return {
      nom: a.name,
      type: a.type,
      etablissement: a.institution || undefined,
      solde: eur(total),
      partPropre: eur(own),
      capitalParental: parental > 0 ? eur(parental) : undefined,
      tauxPct: typeof a.interestRate === 'number' ? rateOn(a, today) : undefined,
      tauxAnnonce: announced ? { tauxPct: announced.rate, aPartirDu: announced.from } : undefined,
      plafond: eur(ceiling),
      resteSousPlafond: ceiling ? eur(depositRoom(a, fiscal)) : undefined,
      ouverture: a.openingDate || undefined,
      finDeContrat: a.contractEndDate || undefined,
      maturiteFiscale: maturity ? { date: maturity.maturityDate, moisRestants: maturity.monthsRemaining } : undefined,
      bloque: a.blocked || undefined,
      soldeVerifieLe: a.balanceCheckedAt || undefined,
      interetsAcquisCetteAnnee: eur(Math.max(0, computeCreditedInterest(a, year, fiscal, today).amount)),
    };
  });

  // Épargne mise de côté (versements − retraits hors valorisation), par MOIS D'ÉPARGNE sur 24
  // mois (lib/payCalendar : la paie du 27 octobre ouvre l'épargne de novembre ; mois civils sans
  // jour de paie ni paie déclarée).
  const months = savingsByMonth({
    accounts: withClosedAccounts(data),
    today: asOf,
    paydayDay: data.config?.paydayDay,
    payslips: data.payslips,
    pays: data.pays,
    trackingStartISO: trackingStart,
    fromKey: shiftMonth(monthKey(today), -24),
    toKey: '9999-12',
  }).slice(-24);
  const epargneParMois = months.map(m => ({ moisEpargne: m.key, depuisLe: m.start, epargne: round2(m.saved) }));
  // Mois d'épargne en cours, même sans rien de suivi (il peut porter la clé du mois civil suivant).
  const savingsMonth = currentSavingsMonth(
    { paydayDay: data.config?.paydayDay, payslips: data.payslips, pays: data.pays },
    asOf,
  ).key;
  const savedFrom = (from: string, before = '9999-12') =>
    sum(epargneParMois.filter(m => m.moisEpargne >= from && m.moisEpargne < before).map(m => m.epargne));
  // Année et trimestre du calendrier, comme « Votre année » : la paie du 24 décembre ouvre l'épargne
  // de janvier, déjà placée pour la suite, et donnée à part.
  const quarter = Math.floor(today.getMonth() / 3) * 3;
  const quarterMonth = (k: number) => monthKey(new Date(year, quarter + k, 1));
  const quarterStart = quarterMonth(0),
    nextQuarter = quarterMonth(3);
  const nextYear = `${year + 1}-01`;
  const thisMonth = monthKey(today);

  // Soldes de fin de mois (relevés mensuels de l'historique), le dernier relevé de chaque mois.
  const byMonth = new Map<string, { mois: string; total: number; partPropre: number }>();
  for (const s of [...(data.history ?? [])].sort((a, b) => a.date.localeCompare(b.date))) {
    byMonth.set(s.date.slice(0, 7), {
      mois: s.date.slice(0, 7),
      total: round2(s.totalAmount),
      partPropre: round2(s.ownedAmount),
    });
  }
  const soldesParMois = [...byMonth.values()].slice(-24);

  // Prochains 60 jours : paies, prélèvements, échéances, révisions de taux (agenda de l'app).
  const horizon = formatISODay(new Date(year, today.getMonth(), today.getDate() + 60));
  const aVenir60Jours = buildAgenda(data, today)
    .events.filter(e => e.date >= asOf && e.date <= horizon)
    // Le libellé d'un virement programmé est un texte libre : remplacé par son compte.
    .map(e => ({
      date: e.date,
      type: e.kind,
      titre: e.kind === 'recurring' ? `Virement programmé${e.detail ? ` (${e.detail})` : ''}` : e.title,
      montant: eur(e.amount),
    }));

  const accountName = new Map(accounts.map(a => [a.id, a.name]));
  const virementsRecurrents = (data.recurringMovements ?? [])
    .filter(r => r.active)
    .map(r => ({
      compte: accountName.get(r.accountId) ?? 'compte supprimé',
      sens: r.type === 'IN' ? 'versement' : 'retrait',
      montant: eur(r.amount),
      jourDuMois: r.dayOfMonth,
    }))
    .sort((a, b) => a.jourDuMois - b.jourDuMois || a.compte.localeCompare(b.compte, 'fr'));

  const loan = data.loan && loanStatus(data.loan, formatISODay(today), reservableOf(data.accounts ?? []));
  const activeSubs = (data.subscriptions ?? []).filter(s => isSubscriptionRunning(s, today));
  const abonnements = activeSubs
    .map(s => ({
      nom: s.name,
      montant: eur(s.amount),
      maPart: subscriptionShare(s) < s.amount ? eur(subscriptionShare(s)) : undefined,
      prelevementsRestants: s.payments ? remainingPayments(s, today) : undefined,
      frequence: s.frequency,
      coutMensuel: eur(subscriptionMonthlyCost(s)),
      compteDebite: s.debitAccount || undefined,
    }))
    .sort((a, b) => (b.coutMensuel ?? 0) - (a.coutMensuel ?? 0) || a.nom.localeCompare(b.nom, 'fr'));

  // Paie nette des 12 derniers mois, d'après les fiches de paie (une par mois, la plus récente).
  const firstPayMonth = monthKey(new Date(year, today.getMonth() - 11, 1));
  const paieNetteParMois = payslipMonths(data.payslips ?? [])
    .filter(m => m.period >= firstPayMonth && m.period <= thisMonth)
    .map(m => ({
      mois: m.period,
      netVerse: eur(m.sum(e => e.netPaid)),
      netAvantImpot: eur(m.sum(e => e.netAmount)),
      brut: eur(m.sum(e => e.grossAmount)),
      impotPreleve: eur(m.sum(e => e.incomeTaxWithheld)),
      ...(m.slips.length > 1 ? { fichesAdditionnees: m.slips.length } : {}),
    }));

  const interestToDate = computeCreditedParentalInterest(withClosedAccounts(data), year, fiscal, today);
  const interestOfYear = computeCreditedParentalInterest(withClosedAccounts(data), year, fiscal);
  const restitution = data.parentalRestitution;
  const parentalCapital = sumEuros(balances.map(b => Math.max(0, b.parental)));
  const tax = extras.taxEstimate;
  const rfr = data.config?.rfrByYear ?? {};

  const snapshot: Snapshot = {
    date: asOf,
    totaux: {
      solde: sumEuros(balances.map(b => b.total)),
      partPropre: sumEuros(balances.map(b => b.own)),
      capitalParental: parentalCapital,
      nombreDeComptes: accounts.length,
    },
    epargne: {
      note: "Comptée par mois d'épargne : une paie reçue à partir du 15 finance le mois suivant (paie du 27 octobre = épargne de novembre). Un mois d'avant le premier versement noté n'est pas dans la liste : rien n'était suivi.",
      moisEpargneEnCours: savingsMonth,
      ceMois: savedFrom(savingsMonth),
      ceTrimestre: savedFrom(quarterStart, nextQuarter),
      dejaPlacePourLeTrimestreSuivant: savingsMonth >= nextQuarter ? savedFrom(nextQuarter) : undefined,
      depuisLe1erJanvier: savedFrom(`${year}-01`, nextYear),
      dejaPlacePourLAnneeSuivante: savingsMonth >= nextYear ? savedFrom(nextYear) : undefined,
      sur12DerniersMois: sum(epargneParMois.slice(-12).map(m => m.epargne)),
      prevueChaqueMois: eur(extras.monthPlan),
      suiviDepuis: trackingStart || undefined,
    },
    interets: {
      annee: year,
      acquisADate: eur(interestToDate.total),
      estimationAnneeComplete: eur(interestOfYear.total),
      dontCapitalParentalADate: eur(interestToDate.parental),
      dontCapitalParentalAnneeComplete: eur(interestOfYear.parental),
      note: "Livrets réglementés : intérêts versés au 31 décembre (règle des quinzaines). Montants après l'impôt et les prélèvements sociaux que la banque retient sur les comptes imposés chaque année ; une assurance vie dont la part en fonds euros n'est pas notée reste avant prélèvements sociaux. Un compte supprimé en cours d'année compte dans ces totaux, sans figurer dans la liste des comptes.",
    },
    paieMensuelleEstimee: eur(computeMonthlyPay(data)) || undefined,
    impot: tax
      ? { annee: year, impotEstime: eur(tax.taxDue), revenuImposableSalaires: eur(tax.taxableIncome) }
      : undefined,
    revenuFiscalDeReference:
      Object.keys(rfr).length > 0
        ? Object.keys(rfr)
            .sort()
            .map(y => ({ anneeDesRevenus: Number(y), rfr: eur(rfr[y]) }))
        : undefined,
    restitutionParentale: restitution?.done?.kept
      ? {
          faite: false,
          gardeParUtilisateur: true,
          date: restitution.done.date,
          montantGarde: sum(restitution.done.accounts.map(a => a.amount)),
        }
      : restitution?.done
        ? { faite: true, date: restitution.done.date, montantRendu: sum(restitution.done.accounts.map(a => a.amount)) }
        : restitution?.plannedDate
          ? { faite: false, datePrevue: restitution.plannedDate, capitalParentalARendre: parentalCapital }
          : parentalCapital > 0
            ? { faite: false, capitalParentalARendre: parentalCapital }
            : undefined,
    pretEtudiant:
      loan && loan.ahead.length > 0
        ? {
            resteAPrelever: loan.toPay,
            mensualite: loan.monthly,
            mensualitesRestantes: loan.ahead.length,
            dontPayeesParLesParents: loan.parentsLeft,
            prochainPrelevement: must(loan.ahead[0], 'prochain prélèvement du prêt').date,
            dernierPrelevement: loan.endsOn,
            reserveSurMonEpargne: loan.reserved || undefined,
          }
        : undefined,
    comptes,
    epargneParMois,
    soldesParMois,
    aVenir60Jours,
    virementsRecurrents,
    abonnements,
    totalAbonnementsMensuel: activeSubs.length ? sum(activeSubs.map(subscriptionMonthlyCost)) : undefined,
    paieNetteParMois,
  };

  let json = JSON.stringify(snapshot);
  let truncated = false;
  for (const step of SHRINK_STEPS) {
    if (json.length <= maxChars) break;
    step(snapshot);
    snapshot.tronque = true;
    truncated = true;
    json = JSON.stringify(snapshot);
  }
  return { json, asOf, truncated };
};
