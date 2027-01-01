// ================================================
// FILE: src/lib/yearReview.ts
// « Votre année Pécule » : le bilan annuel raconté comme une courte histoire, page par
// page (un grand chiffre, une phrase). Fonction pure, testée.
//
// Les chiffres viennent des calculs existants : `computeYearReview` (mis de côté, taux,
// épargne nette, intérêts, meilleur mois, dons, restitution) et `motivation.ts` (bons
// mois, séries, joker, jalons). L'épargne se compte par mois d'épargne (lib/payCalendar) :
// la paie du 27 décembre ouvre janvier, et compte dans l'année suivante ; le fiscal (intérêts,
// dons, restitution) reste à la date réelle. Garde-fous : pas de classement, pas de pression, rien qui
// récompense un comportement risqué ; avec `config.gamification === false`, seules les
// pages de chiffres restent (ni bons mois ni jalons).
// ================================================
import { withClosedAccounts } from './closedAccounts';
import { clockDate } from './clock';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import type { GlobalAppData } from '../types';
import { computeYearReview, yearMonths, yearRestitution, type YearReview } from './agenda';
import {
  computeGoodMonths,
  computeMilestones,
  motivationSettings,
  type GoodMonthsSummary,
  type MonthResult,
} from './motivation';
import { isSavingsAccount, isSavingsFlow } from './finance';
import { plannedYearSaving } from './yearGoal';
import { formatEUR, formatSignedEUR, longDay, monthName, capitalize } from './format';
import { formatISODay } from './dates';
import { loanProgress } from './loan';
import { round2 } from './money';

export type YearPageId =
  | 'saved'
  | 'rate'
  | 'net'
  | 'interest'
  | 'good-months'
  | 'best-month'
  | 'milestones'
  | 'restitution'
  | 'donations'
  | 'next-year';

export interface YearPage {
  id: YearPageId;
  /** Intitulé court de la page. */
  label: string;
  /** Le grand chiffre. */
  value: string;
  /** Une phrase. */
  text: string;
  /** Page liée à la motivation (bons mois, jalons) : absente si elle est désactivée. */
  game?: boolean;
  /** Détail en liste (titres des jalons). */
  items?: string[];
}

export interface YearInReview {
  year: number;
  /** false : année en cours, chiffres arrêtés à aujourd'hui. */
  complete: boolean;
  gamification: boolean;
  /** Rien à raconter (aucun mouvement d'épargne, aucun intérêt, pas de restitution). */
  empty: boolean;
  /** Page d'ouverture (toujours la première de `pages` quand l'année n'est pas vide). */
  headline: YearPage;
  pages: YearPage[];
  /** Faits sans montant, pour l'image à partager (lib/yearShare). */
  facts?: {
    good?: number;
    counted: number;
    bestStreak?: number;
    bestMonth?: number;
    rate?: number;
    milestones?: string[];
  };
  /** Mise en garde éventuelle (mouvements qui n'expliquent pas l'évolution de l'épargne). */
  note?: string;
  review: YearReview;
}

const eur = (n: number) => formatEUR(n, 0);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

/** Années pour lesquelles un récapitulatif a du sens (mouvements ou relevés), la plus récente d'abord. */
export const yearsWithData = (data: GlobalAppData, today: Date = clockDate()): number[] => {
  const current = today.getFullYear();
  const set = new Set<number>([current]);
  for (const a of withClosedAccounts(data)) for (const m of a.movements) set.add(Number(m.date.slice(0, 4)));
  for (const s of data.history || []) set.add(Number(s.date.slice(0, 4)));
  const onFile = yearsOnFile(data);
  return [...set]
    .filter(y => y > 2000 && y <= current)
    .filter(y => y === current || !isEmptyYear(data, y, today, onFile))
    .sort((a, b) => b - a);
};

/** Année proposée par défaut : l'année écoulée jusqu'à fin mars, sinon l'année en cours. */
export const defaultReviewYear = (years: number[], today: Date = clockDate()): number => {
  const y = today.getFullYear();
  return today.getMonth() <= 2 && years.includes(y - 1) ? y - 1 : y;
};

/** Années qui ont un mouvement d'épargne ou un relevé mensuel : une seule lecture, pour toutes. */
const yearsOnFile = (data: GlobalAppData): ReadonlySet<number> => {
  const trackingStart = data.config?.trackingStartDate;
  const years = new Set((data.history || []).map(s => Number(s.date.slice(0, 4))));
  for (const a of withClosedAccounts(data))
    if (isSavingsAccount(a.type))
      for (const m of a.movements) if (isSavingsFlow(m, trackingStart)) years.add(Number(m.date.slice(0, 4)));
  return years;
};

/**
 * Rien à raconter : aucun mouvement d'épargne ni relevé mensuel dans l'année (ni épargne sur
 * ses mois d'épargne : la paie du 27 décembre ouvre janvier), pas de restitution. (Les
 * intérêts d'une année sans aucune donnée seraient une reconstitution à partir des soldes
 * d'aujourd'hui : ils ne suffisent pas à la raconter.) Surtout pas le bilan entier de chaque année pour
 * le savoir : la liste des années figeait Évolution plus d'une demi-seconde.
 */
const isEmptyYear = (data: GlobalAppData, year: number, today: Date, onFile = yearsOnFile(data)) =>
  !onFile.has(year) && !yearRestitution(data, year) && !yearMonths(data, year, today).some(m => m.saved !== 0);

interface StreakStats {
  good: number;
  best: number;
}

/**
 * Bons mois et meilleure série atteinte avant le mois d'épargne `beforeKey` ('YYYY-MM'), en
 * relisant les résultats de `computeGoodMonths` (joker compris).
 */
const streakStats = (months: MonthResult[], beforeKey: string): StreakStats => {
  let run = 0,
    best = 0,
    good = 0;
  for (const m of months) {
    if (m.key >= beforeKey) break;
    if (m.good) {
      good++;
      run++;
      best = Math.max(best, run);
      continue;
    }
    if (m.inProgress || m.joker || m.respite) continue;
    run = 0;
  }
  return { good, best };
};

export const buildYearInReview = (data: GlobalAppData, year: number, today: Date = clockDate()): YearInReview => {
  const review = computeYearReview(data, year, today);
  const accounts = data.accounts || [];
  const past = withClosedAccounts(data);
  const config = data.config || ({} as GlobalAppData['config']);
  const motivation = motivationSettings(config);
  const complete = review.complete;
  const Y = String(year);
  const trackingStart = config.trackingStartDate;

  const empty = isEmptyYear(data, year, today);
  // Suivi commencé dans l'année : les moyennes portent sur les mois suivis, et le texte le dit.
  const firstMonth = review.monthly[0]?.month ?? 0;
  const since = firstMonth > 0 ? monthName(firstMonth) : undefined;

  // 1. Mis de côté (le chiffre d'ouverture).
  const headline: YearPage = {
    id: 'saved',
    label: `Mis de côté en ${year}`,
    value: review.saved >= 0 ? eur(review.saved) : formatSignedEUR(review.saved, 0),
    text:
      review.saved > 0
        ? complete
          ? `Versements moins retraits sur vos comptes d'épargne, ${since ? `depuis ${since}` : 'de janvier à décembre'}.`
          : `Versements moins retraits sur vos comptes d'épargne depuis ${since ?? 'janvier'}. L'année n'est pas finie.`
        : "Cette année, vous avez surtout puisé dans votre épargne : c'est aussi à ça qu'elle sert.",
  };
  if (empty) return { year, complete, gamification: motivation.enabled, empty, headline, pages: [], review };

  const pages: YearPage[] = [headline];
  const facts: NonNullable<YearInReview['facts']> = { counted: 0 };

  // 2. Taux d'épargne.
  if (review.savingsRate !== null && review.saved > 0) {
    const rate = Math.round(review.savingsRate);
    facts.rate = rate;
    pages.push({
      id: 'rate',
      label: "Taux d'épargne",
      value: `${rate} %`,
      text: `En moyenne, ${rate} % de votre paie a rejoint votre épargne${since ? ` depuis ${since}, début de votre suivi` : complete ? '' : ' depuis janvier'} (rapporté à votre paie actuelle).`,
    });
  }

  // 3. Épargne nette : début et fin d'année.
  const { netStart, addedInYear: added } = review;
  const delta = round2(review.netEnd - netStart);
  const keptInYear =
    review.restitution?.kept && review.restitution.date <= `${year}-12-31` ? review.restitution.amount : 0;
  // Un compte ajouté n'est pas une hausse : pas de pourcentage, et l'argent ajouté est dit.
  const pct = netStart > 0 && Math.abs(added) < 1 ? Math.round((delta / netStart) * 100) : null;
  const end = `${eur(review.netEnd)} ${complete ? 'au 31 décembre' : "aujourd'hui"}`;
  const kept = keptInYear > 0 ? `, dont ${eur(keptInYear)} de vos parents, que vous gardez` : '';
  pages.push({
    id: 'net',
    label: 'Votre épargne',
    value: eur(review.netEnd),
    text:
      netStart < 1 && added >= 1
        ? `Suivi commencé dans l'année : ${eur(added)} sur les comptes ajoutés à Pécule, ${end}${kept}.`
        : `${eur(netStart)} en début d'année, ${end} : ${formatSignedEUR(delta, 0)}${pct !== null ? ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct)} %)` : ''}${kept}.${added >= 1 ? ` Les comptes ajoutés à Pécule dans l'année en apportent ${eur(added)}.` : ''}`,
  });

  // 4. Intérêts.
  if (review.interest >= 1) {
    pages.push({
      id: 'interest',
      label: complete ? 'Intérêts gagnés' : "Intérêts attendus sur l'année",
      value: eur(review.interest),
      text: `${complete ? 'Ce que vos livrets et placements vous ont rapporté' : "Ce que vos livrets et placements devraient rapporter d'ici le 31 décembre"}${review.parentalInterest >= 1 ? `, dont ${eur(review.parentalInterest)} offerts par vos parents` : ''}.`,
    });
  }

  // 5. Bons mois, série et joker (mois d'épargne de l'année, rattachés par leur clé).
  let goodMonths: GoodMonthsSummary | undefined;
  if (motivation.enabled) {
    // Tous les mois suivis : les séries de l'année peuvent avoir commencé avant elle.
    goodMonths = computeGoodMonths({
      accounts: past,
      today: formatISODay(today),
      paydayDay: config.paydayDay,
      payslips: data.payslips,
      pays: data.pays,
      threshold: motivation.threshold,
      trackingStartISO: trackingStart,
      respite: config.respiteMonths,
      loan: data.loan,
      count: Infinity,
    });
    const inYear = goodMonths.months.filter(m => m.key.startsWith(`${Y}-`));
    const counted = inYear.filter(m => !m.inProgress || m.good);
    if (counted.length > 0) {
      const good = counted.filter(m => m.good).length;
      const { best } = streakStats(goodMonths.months, `${year + 1}-01`);
      const joker = goodMonths.jokersUsed.includes(Y);
      const respites = counted.filter(m => m.respite).length;
      Object.assign(facts, { good, counted: counted.length, bestStreak: best });
      const parts = [`Mois d'épargne où vous avez mis au moins ${eur(goodMonths.threshold)} de côté.`];
      if (counted.some(m => m.good && m.loan)) parts.push('Le prêt étudiant remboursé compte aussi.');
      if (best >= 2) parts.push(`Plus belle série : ${best} bons mois d'affilée.`);
      if (joker) parts.push("Le joker de l'année a couvert un mois plus serré.");
      if (respites > 0) parts.push(`${plural(respites, 'mois')} de répit.`);
      pages.push({
        id: 'good-months',
        label: 'Bons mois',
        value: `${good} sur ${counted.length}`,
        text: parts.join(' '),
        game: true,
      });
    }
  }

  // 6. Meilleur mois (mois d'épargne).
  if (review.best && review.best.saved > 0 && review.monthly.length > 1) {
    facts.bestMonth = review.best.month;
    pages.push({
      id: 'best-month',
      label: 'Meilleur mois',
      value: capitalize(monthName(review.best.month)),
      text: `${eur(review.best.saved)} mis de côté : votre plus beau mois de l'année.`,
    });
  }

  // 7. Jalons franchis dans l'année : ceux dont on sait reconstituer l'état au 1er janvier
  // (montant d'épargne, bons mois, séries, prêt étudiant) ; les autres dépendent de l'état actuel.
  if (goodMonths) {
    const at = (beforeKey: string, mySavings: number) => {
      const s = streakStats(goodMonths!.months, beforeKey);
      const summary: GoodMonthsSummary = {
        ...goodMonths!,
        months: goodMonths!.months.filter(m => m.key < beforeKey),
        goodCount: s.good,
        bestStreak: s.best,
        streak: 0,
        current: undefined,
        lastGood: undefined,
      };
      // Prêt étudiant : son échéancier donne l'avancement au 1er du mois, ou aujourd'hui s'il est à venir.
      const monthStart = `${beforeKey}-01`,
        now = formatISODay(today);
      const on = monthStart < now ? monthStart : now;
      return computeMilestones({
        accounts,
        fiscalConfig: data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG,
        mySavings,
        monthlySpending: 0,
        goodMonths: summary,
        loan: data.loan && loanProgress(data.loan, on),
      }).filter(m => m.achieved && /^(savings-|streak-|good-month-|loan-)/.test(m.id));
    };
    const before = new Set(at(`${Y}-01`, round2(netStart + added)).map(m => m.id));
    const reached = at(`${year + 1}-01`, review.netEnd).filter(m => !before.has(m.id));
    if (reached.length > 0) {
      facts.milestones = reached.map(m => m.id);
      pages.push({
        id: 'milestones',
        label: 'Jalons atteints',
        value: String(reached.length),
        text: `${plural(reached.length, 'jalon')} franchi${reached.length > 1 ? 's' : ''} ${complete ? 'en' : 'depuis le début de'} ${year}.`,
        items: reached.map(m => m.title),
        game: true,
      });
    }
  }

  // 8. Restitution du capital des parents.
  if (review.restitution?.kept) {
    pages.push({
      id: 'restitution',
      label: 'Argent gardé',
      value: eur(review.restitution.amount),
      text: `Vos parents vous ont laissé leur capital le ${longDay(review.restitution.date)}. La suite s'écrit en solo.`,
    });
  } else if (review.restitution) {
    pages.push({
      id: 'restitution',
      label: 'Restitution',
      value: eur(review.restitution.amount),
      text: `Vous avez rendu ${eur(review.restitution.amount)} à vos parents le ${longDay(review.restitution.date)}. La suite s'écrit en solo.`,
    });
  }

  // 9. Dons.
  if (review.donations > 0) {
    pages.push({
      id: 'donations',
      label: 'Dons',
      value: eur(review.donations),
      text: "Donnés à des associations dans l'année.",
    });
  }

  // 10. Un mot pour l'année suivante (seulement si elle n'est pas déjà passée).
  if (year + 1 >= today.getFullYear()) {
    const next = year + 1;
    const { monthly: plan, loan, total } = plannedYearSaving(data, next);
    const planned = data.parentalRestitution?.plannedDate;
    const soloNext = !data.parentalRestitution?.done && planned?.startsWith(`${next}-`);
    if (plan > 0) {
      pages.push({
        id: 'next-year',
        label: `Cap sur ${next}`,
        value: `${eur(plan)} par mois`,
        text: `Au rythme prévu dans votre pilotage, ${next} pourrait ajouter environ ${eur(total)} à votre épargne${loan > 0 ? `, une fois ${eur(loan)} retirés pour votre prêt étudiant` : ''}.${
          soloNext
            ? (planned as string) < formatISODay(today)
              ? // Date passée, restitution pas encore enregistrée : au passé, jamais « le 1er janvier » au futur.
                ` Le capital de vos parents devait leur revenir le ${longDay(planned as string)} : une fois rendu et enregistré, vous continuerez en solo.`
              : ` Le ${longDay(planned as string)}, le capital de vos parents leur revient : vous continuerez en solo.`
            : ''
        }`,
      });
    }
  }

  const note =
    review.unexplainedGap !== undefined
      ? `Vos mouvements de l'année n'expliquent pas toute l'évolution de votre épargne (écart de ${formatSignedEUR(-review.unexplainedGap, 0)}) : « mis de côté » et le meilleur mois peuvent être faussés.`
      : undefined;

  return { year, complete, gamification: motivation.enabled, empty, headline, pages, facts, note, review };
};
