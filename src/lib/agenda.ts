// ================================================
// FILE: src/lib/agenda.ts
// Agenda financier et bilan annuel : rassemble des dates et des chiffres déjà connus de
// l'app (paies, prélèvements, révisions de taux, restitution, échéances fiscales…).
// Fonctions pures, testées.
// ================================================
import { clockDate } from './clock';
import { GlobalAppData, AccountType } from '../types';
import { formatISODay, localMonthKey, parseISODate } from './dates';
import {
  nextSubscriptionDate, isMonthlyCharge, isSubscriptionRunning, lastPaymentDate, computeMaturityCountdown, describeMaturity, computePeeAvailability, tracksDeposits,
  computeMonthlySavingsCapacity, computeAccruedInterest, isInitialBalance,
  computeAccountBalanceAtDate, computeMonthlyPay, computeDonationSummary,
  computeAccruedParentalInterest, subscriptionMonthlyCost,
} from './finance';
import { currentSavingsMonth, expectedPayDate, expectedSavingsMonth, savingsMonthOfPay, shiftMonth } from './payCalendar';
import { elideDe, formatMonth } from './format';
import { computeMonthTarget } from './payAdjustment';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { loanChargeOf, loanHandover, loanStatus } from './loan';
import { round2, signedAmount, sumEuros } from './money';
import { lepTimelineFromData } from './lep';
import { buildTaxReturnChecklist, taxReturnTopics } from './taxReturn';
import { closingApplies, isYearClosed } from './yearClosing';
import { savingsByMonth } from './motivation';

export type AgendaKind = 'payday' | 'subscription' | 'recurring' | 'rates' | 'restitution' | 'fiscal' | 'statement' | 'donations' | 'review' | 'maturity' | 'lep' | 'loan';

export interface AgendaEvent {
  date: string;      // 'YYYY-MM-DD'
  kind: AgendaKind;
  title: string;
  detail?: string;
  amount?: number;
  view?: string;     // écran à ouvrir
}

const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate());

/**
 * Événements des `months` prochains mois, du plus proche au plus lointain. Les
 * prélèvements mensuels et échéances récurrentes ne sont listés que sur deux mois pour ne
 * pas noyer le reste ; les annuels, sur tout l'horizon. Les maturités fiscales lointaines
 * sont renvoyées à part (`later`).
 */
export const buildAgenda = (data: GlobalAppData, asOfDate: Date = clockDate(), months = 12): { events: AgendaEvent[]; later: AgendaEvent[] } => {
  const today = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());
  const horizon = addMonths(today, months);
  const shortHorizon = addMonths(today, 2);
  const accounts = data.accounts || [];
  const events: AgendaEvent[] = [];
  const push = (d: Date, e: Omit<AgendaEvent, 'date'>) => { if (d >= today && d <= horizon) events.push({ ...e, date: formatISODay(d) }); };

  // Dépôt de garantie, caution : le jour où les réclamer.
  for (const a of accounts) {
    if (a.type !== AccountType.A_RECUPERER || !a.contractEndDate || a.ownedAmount <= 0) continue;
    push(parseISODate(a.contractEndDate), { kind: 'maturity', title: `À récupérer : ${a.name}`, detail: a.institution || undefined, amount: a.ownedAmount, view: 'accounts' });
  }

  // Paies attendues (les trois prochaines), nommées par le mois d'épargne qu'elles ouvrent
  // (« Paie attendue · épargne de décembre », règle du 15 de lib/payCalendar). Une paie déjà
  // déclarée dans le rituel « J'ai reçu ma paie » n'est plus attendue. Celle du mois d'épargne
  // en cours (paie du jour pas encore déclarée) reprend l'objectif du mois (comme la jauge de
  // l'Accueil) ; les suivantes, le montant habituel (rappel de paie ou capacité calculée).
  const payday = data.config?.paydayDay;
  if (payday) {
    const recurring = data.config.paydayAmount ?? computeMonthlySavingsCapacity(data);
    const calendar = { paydayDay: payday, payslips: data.payslips, pays: data.pays };
    const current = currentSavingsMonth(calendar, formatISODay(asOfDate)).key;
    const declared = new Set((data.pays ?? []).filter(p => p.kind !== 'extra').map(savingsMonthOfPay));
    for (let k = 0, found = 0; found < 3 && k < 4; k++) {
      const payMonth = shiftMonth(localMonthKey(today), k);
      const d = parseISODate(expectedPayDate(payday, payMonth));
      if (d < today) continue;
      const savingsMonth = expectedSavingsMonth(payday, payMonth);
      if (declared.has(savingsMonth)) continue;
      const loan = data.config.paydayAmount === undefined ? loanChargeOf(data.loan, savingsMonth, calendar) : 0;
      const amount = savingsMonth === current ? computeMonthTarget(data, asOfDate).total : Math.max(0, round2(recurring - loan));
      // Le montant est ce qu'il faut PLACER, pas la paie reçue : le détail le dit (un seul nom
      // par montant, comme « l'objectif » du Pilotage et de l'Accueil).
      push(d, {
        kind: 'payday', title: `Paie attendue · épargne ${elideDe(formatMonth(savingsMonth))}`,
        detail: amount > 0 ? "Montant à placer : à répartir avec « J'ai reçu ma paie » dans le Pilotage" : undefined,
        amount: amount > 0 ? amount : undefined, view: 'pilot',
      });
      found++;
    }
  }

  // Abonnements.
  for (const s of data.subscriptions || []) {
    if (!s.anchorDate || !isSubscriptionRunning(s, today)) continue;
    const last = lastPaymentDate(s);
    const reach = isMonthlyCharge(s) ? shortHorizon : horizon;
    const limit = last && last < reach ? last : reach;
    let d = nextSubscriptionDate(s, today);
    for (let guard = 0; d <= limit && guard < 60; guard++) {
      push(d, { kind: 'subscription', title: s.name, detail: s.debitAccount || undefined, amount: s.amount, view: 'subscriptions' });
      d = nextSubscriptionDate(s, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    }
  }

  // Prêt étudiant : les deux prochains mois, puis le relais avec vos parents et la dernière mensualité.
  if (data.loan) {
    const ahead = loanStatus(data.loan, formatISODay(today)).ahead;
    const relay = loanHandover(data.loan, formatISODay(today));
    ahead.forEach((p, i) => {
      const last = i === ahead.length - 1;
      const handover = p.date === relay?.date;
      if (parseISODate(p.date) > shortHorizon && !last && !handover) return;
      push(parseISODate(p.date), {
        kind: 'loan', title: last ? 'Prêt étudiant : dernière mensualité' : handover ? 'Prêt étudiant : vous prenez le relais' : 'Prêt étudiant',
        detail: p.by === 'parents' ? 'Payé par vos parents' : p.by === 'reserve' ? 'Avec la réserve : à virer sur le compte courant avant' : 'Avec votre paie', amount: p.amount, view: 'pilot',
      });
    });
  }

  // Échéances récurrentes (versements/retraits mensuels).
  for (const r of data.recurringMovements || []) {
    if (!r.active) continue;
    const account = accounts.find(a => a.id === r.accountId);
    if (!account) continue; // compte supprimé depuis
    for (let k = 0; k < 3; k++) {
      const y = today.getFullYear(), m = today.getMonth() + k;
      const d = new Date(y, m, Math.min(Math.max(1, Math.round(r.dayOfMonth)), new Date(y, m + 1, 0).getDate()));
      if (d >= today && d <= shortHorizon) push(d, { kind: 'recurring', title: r.label, detail: account?.name, amount: signedAmount(r), view: 'dashboard' });
    }
  }

  // Révisions des taux réglementés (1er février, 1er août).
  for (let y = today.getFullYear(); y <= horizon.getFullYear(); y++) {
    push(new Date(y, 1, 1), { kind: 'rates', title: 'Révision des taux réglementés', detail: 'Livret A, LDDS, LEP : reportez les nouveaux taux', view: 'accounts' });
    push(new Date(y, 7, 1), { kind: 'rates', title: 'Révision des taux réglementés', detail: 'Livret A, LDDS, LEP : reportez les nouveaux taux', view: 'accounts' });
  }

  // Fermeture probable du LEP (revenus au-dessus du plafond deux années de suite).
  const lep = lepTimelineFromData(data, asOfDate);
  if (lep?.closeBy && (lep.status === 'closing' || lep.status === 'one-over')) {
    push(parseISODate(lep.closeBy), {
      kind: 'lep', title: lep.status === 'closing' ? 'Fermeture probable de votre LEP' : 'Fermeture possible de votre LEP',
      detail: lep.status === 'closing' ? 'Revenus au-dessus du plafond deux années de suite' : `Si vos revenus ${lep.overYear! + 1} dépassent aussi le plafond`,
      view: 'accounts',
    });
  }

  // Restitution du capital parental.
  const restitution = data.parentalRestitution;
  if (restitution?.plannedDate && !restitution.done) {
    const total = accounts.reduce((s, a) => s + a.parentalCapital, 0);
    push(parseISODate(restitution.plannedDate), { kind: 'restitution', title: 'Restitution du capital de vos parents', amount: total > 0 ? total : undefined, view: 'parental' });
  }

  // Rendez-vous annuels.
  // Clôture de l'année écoulée (lib/yearClosing) : un seul rendez-vous au lieu du bilan, des
  // relevés annuels et des paramètres fiscaux séparés. Une fois l'année clôturée (ou sans année
  // à clôturer : tout premier usage), les paramètres fiscaux reviennent seuls le 20 janvier,
  // s'ils restent à vérifier.
  const hasTracked = accounts.some(a => tracksDeposits(a.type) && a.totalAmount > 0);
  for (let y = today.getFullYear(); y <= horizon.getFullYear(); y++) {
    if (!isYearClosed(data.config, y - 1) && closingApplies(data, y - 1)) push(new Date(y, 0, 1), {
      kind: 'review', title: `Clôture de l'année ${y - 1}`,
      detail: `Soldes au 31 décembre, intérêts${hasTracked ? `, relevés des placements${accounts.some(a => a.type === AccountType.ASSURANCE_VIE) ? ' et taux servi' : ''}` : ''}, paramètres fiscaux, bilan et archive, dans Analyses › Évolution`,
      view: 'history',
    });
    else if ((data.fiscalConfig?.paramsReviewedYear ?? 0) < y) push(new Date(y, 0, 20), { kind: 'fiscal', title: 'Paramètres fiscaux de l\'année', detail: 'Barème de l\'impôt, plafond LEP, abattement', view: 'settings' });
    // Déclaration de revenus, pour tout le monde : l'ouverture en ligne tombe en avril (le
    // 9 avril en 2026) ; le calendrier exact n'est publié qu'au printemps (voir lib/taxReturn).
    const topics = taxReturnTopics(buildTaxReturnChecklist(data, y - 1));
    push(new Date(y, 3, 10), {
      kind: 'fiscal', title: `Déclaration des revenus ${y - 1}`,
      detail: `${topics.length > 0 ? `${topics.length} point${topics.length > 1 ? 's' : ''} à vérifier · ` : ''}ouverture en ligne en avril, date limite fin mai ou début juin selon le département`,
      view: 'donations',
    });
  }

  // Maturités fiscales (PEA, Assurance Vie…).
  const later: AgendaEvent[] = [];
  for (const a of accounts) {
    const fiscal = data.fiscalConfig || DEFAULT_FISCAL_CONFIG;
    let e: AgendaEvent | undefined;
    if (a.type === AccountType.PEE) {
      // PEE : pas de maturité fiscale (toujours sans impôt sur le revenu), mais chaque
      // versement se débloque 5 ans après sa date.
      const r = computePeeAvailability(a, fiscal, asOfDate).nextRelease;
      if (r) e = { date: r.date, kind: 'maturity', title: `${a.name} : versements débloqués`, detail: r.last ? 'Tout votre plan devient disponible' : 'Une partie de votre plan devient disponible', amount: Math.round(r.amount), view: 'accounts' };
    } else {
      const m = computeMaturityCountdown(a, fiscal, asOfDate);
      if (m) e = { date: m.maturityDate, kind: 'maturity', title: `${a.name} : maturité fiscale`, detail: describeMaturity(a, m, fiscal).detail, view: 'yield' };
    }
    if (!e) continue;
    if (parseISODate(e.date) <= horizon) events.push(e); else later.push(e);
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  later.sort((a, b) => a.date.localeCompare(b.date));
  return { events, later };
};

// ---------------------------------------------------------------------------
// Bilan annuel
// ---------------------------------------------------------------------------

export interface YearReview {
  year: number;
  complete: boolean;               // false : année en cours, chiffres partiels
  // Versements − retraits sur l'épargne (hors valorisation), sur les mois d'épargne de l'année :
  // la paie du 27 décembre ouvre l'épargne de janvier de l'année suivante (lib/payCalendar).
  saved: number;
  monthly: { month: number; saved: number }[];  // mois d'épargne (0 = janvier)
  best?: { month: number; saved: number };
  worst?: { month: number; saved: number };
  savingsRate: number | null;      // part de la paie actuelle × 12 (approximation)
  interest: number;                // intérêts de l'année (attendus si année en cours)
  parentalInterest: number;        // dont produits par le capital parental
  netStart: number;                // épargne nette (part propre) en début d'année
  netStartDate?: string;           // date du relevé mensuel utilisé comme point de départ
  netEnd: number;                  // … au 31/12 (ou aujourd'hui)
  // Écart entre l'évolution réelle de l'épargne (relevés mensuels) et la somme des
  // mouvements : des soldes ont été modifiés sans mouvement (ancienne version, part des
  // parents corrigée…). Valeur absolue ≥ 100 € seulement.
  unexplainedGap?: number;
  donations: number;
  subscriptionsYearly: number;     // coût annuel des abonnements actifs (aujourd'hui)
  /** Fin de la part des parents dans l'année : rendue, ou gardée (`kept`). */
  restitution?: { date: string; amount: number; kept?: true };
}

export const computeYearReview = (data: GlobalAppData, year: number, asOfDate: Date = clockDate()): YearReview => {
  const accounts = data.accounts || [];
  const complete = asOfDate >= new Date(year + 1, 0, 1);
  // Mois d'épargne de l'année déjà ouverts (mois civils sans jour de paie ni paie déclarée).
  const monthly = savingsByMonth({
    accounts, today: formatISODay(asOfDate), paydayDay: data.config?.paydayDay, payslips: data.payslips, pays: data.pays,
    trackingStartISO: data.config?.trackingStartDate, fromKey: `${year}-01`, toKey: `${year}-12`,
  }).map(w => ({ month: Number(w.key.slice(5, 7)) - 1, saved: w.saved }));
  const saved = monthly.reduce((s, x) => s + x.saved, 0);
  const sorted = [...monthly].sort((a, b) => b.saved - a.saved);
  const pay = computeMonthlyPay(data, year);
  const interest = accounts.reduce((s, a) => s + computeAccruedInterest(a, year, new Date(year + 1, 0, 1)), 0);
  const done = data.parentalRestitution?.done;
  const offered = done?.interestsOffered.find(i => i.year === year)?.amount;
  const parentalInterest = offered ?? computeAccruedParentalInterest(accounts, year, new Date(year + 1, 0, 1)).totalAnnualParental;
  const endISO = complete ? `${year}-12-31` : formatISODay(asOfDate);
  // Point de départ : le relevé mensuel le plus proche du 1er janvier (dernier de l'année
  // précédente, sinon premier de l'année). Plus fiable que la reconstitution par les
  // mouvements, qui peut être incomplète.
  const snaps = [...(data.history || [])].sort((a, b) => a.date.localeCompare(b.date));
  const startSnap = snaps.filter(x => x.date < `${year}-01-01`).pop() ?? snaps.find(x => x.date.startsWith(`${year}-`));
  const netStart = startSnap ? startSnap.ownedAmount : computeAccountBalanceAtDate(accounts, `${year - 1}-12-31`);
  const netEnd = computeAccountBalanceAtDate(accounts, endISO);
  // Un relevé mensuel garde la date de son premier enregistrement mais les soldes de FIN de
  // mois : les mouvements comptent donc à partir du dernier jour de ce mois-là.
  const flowsFrom = startSnap
    ? formatISODay(new Date(Number(startSnap.date.slice(0, 4)), Number(startSnap.date.slice(5, 7)), 0))
    : `${year - 1}-12-31`;
  const flowsSinceStart = accounts.reduce((sum, a) => sum + a.movements
    .filter(m => m.kind !== 'valuation' && m.kind !== 'parental' && (m.kind !== 'adjustment' || m.tag === 'kept') && !isInitialBalance(m) && m.date > flowsFrom && m.date <= endISO)
    .reduce((t, m) => t + (signedAmount(m)), 0), 0);
  const gap = (netEnd - netStart) - flowsSinceStart;
  const restitutionThisYear = done && (done.date.startsWith(`${year}-`) || done.date === `${year + 1}-01-01`)
    ? { date: done.date, amount: sumEuros(done.accounts.map(a => a.amount)), ...(done.kept ? { kept: done.kept } : {}) } : undefined;
  return {
    year, complete, saved, monthly,
    best: sorted[0], worst: sorted[sorted.length - 1],
    savingsRate: pay > 0 && monthly.length > 0 ? (saved / (pay * monthly.length)) * 100 : null,
    interest, parentalInterest,
    netStart, netStartDate: startSnap?.date, netEnd,
    unexplainedGap: Math.abs(gap) >= 100 ? gap : undefined,
    donations: computeDonationSummary(data.donations || [], year).total,
    subscriptionsYearly: (data.subscriptions || []).filter(s => s.active).reduce((s, x) => s + subscriptionMonthlyCost(x) * 12, 0),
    restitution: restitutionThisYear,
  };
};
