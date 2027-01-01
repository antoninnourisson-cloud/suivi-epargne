// Calendrier fiscal (Impôts › Calendrier fiscal, ex-« Horloge fiscale » du Pilotage) : quand
// chaque PEA, PEE ou assurance-vie devient disponible sans surcoût d'impôt.
import { AccountType, type FiscalConfig, type SavingsAccount } from '../types';
import { typeBesideName } from './accountTypeNames';
import { computeMaturityCountdown, computePeeAvailability, describeMaturity } from './finance';
import { parseISODate, formatISODay } from './dates';
import { formatEUR, longDay } from './format';

export interface FiscalClockItem {
  id: string;
  name: string;
  /** Type du compte, absent quand son nom le dit déjà. */
  type?: string;
  /** Jour de l'échéance (AAAA-MM-JJ), absent s'il est passé ou inconnu. */
  date?: string;
  /** Temps restant, en toutes lettres : « 5 ans et 6 mois ». */
  timeLeft?: string;
  /**
   * `free` : sans surcoût d'impôt. `tax` : retirable aujourd'hui, avec plus d'impôt (PEA, assurance vie).
   * `locked` : ne peut pas sortir (PEE). « Bloqué » ne se dit que de ce dernier, comme sur l'Accueil.
   */
  status: 'free' | 'tax' | 'locked';
  /** Ce qui devient libre à l'échéance (votre part) : le compte, ou les versements du PEE de ce jour-là. */
  amount: number;
  /** Précision en une phrase (ex. PEE : ce qui se débloque à l'échéance). */
  note?: string;
}

export const FISCAL_STATUS_LABEL: Record<FiscalClockItem['status'], string> = {
  free: 'Sans surcoût',
  tax: 'Retirable avec impôt',
  locked: 'Bloqué',
};

/** « 5 ans et 6 mois », « 1 an », « 4 mois », « moins d'un mois ». */
const inYearsAndMonths = (months: number): string => {
  const [y, m] = [Math.floor(months / 12), months % 12];
  if (y === 0 && m === 0) return "moins d'un mois";
  return [y > 0 && `${y} an${y > 1 ? 's' : ''}`, m > 0 && `${m} mois`].filter(Boolean).join(' et ');
};

export const computeFiscalClock = (accounts: SavingsAccount[], fiscalConfig: FiscalConfig): FiscalClockItem[] =>
  accounts
    .filter(a => [AccountType.PEE, AccountType.PEA, AccountType.ASSURANCE_VIE].includes(a.type))
    .map((acc): FiscalClockItem | null => {
      const base = { id: acc.id, name: acc.name, type: typeBesideName(acc), amount: acc.ownedAmount };
      // PEE : chaque versement est bloqué 5 ans (date de fin de contrat passée : tout est
      // libre). On annonce le prochain déblocage, calculé versement par versement.
      if (acc.type === AccountType.PEE) {
        const pee = computePeeAvailability(acc, fiscalConfig);
        const release = pee.nextRelease;
        if (pee.blocked < 0.5) return { ...base, status: 'free' };
        const free = pee.available >= 1 ? `${formatEUR(pee.available, 0)} déjà disponibles. ` : '';
        // Solde initial d'un plan plus ancien, ou solde sans mouvements : dates de versement
        // inconnues, compté bloqué par prudence (jamais une date de déblocage inventée).
        const unknown = pee.undated
          ? "Une partie de votre solde n'a pas de date de versement connue (par exemple ce qui était déjà sur le plan quand vous l'avez ajouté) : elle est comptée bloquée par prudence. Votre relevé d'épargne salariale donne les dates exactes."
          : '';
        if (!release) return { ...base, status: 'locked', note: `${free}${unknown}` };
        return {
          ...base,
          status: 'locked',
          amount: release.amount,
          date: release.date,
          timeLeft: inYearsAndMonths(release.monthsRemaining),
          note: `${free}${release.last ? 'Tout le reste se débloque' : `${formatEUR(release.amount, 0)} se débloquent`} à cette date : chaque versement reste bloqué ${fiscalConfig.legalMaturity.pee} ans.${unknown ? ` ${unknown}` : ''}`,
        };
      }
      // PEA / assurance vie : MÊME calcul que le badge de "Mes comptes"
      // (computeMaturityCountdown) et le même texte (describeMaturity).
      if (!acc.openingDate) return null;
      const countdown = computeMaturityCountdown(acc, fiscalConfig);
      if (!countdown) {
        // computeMaturityCountdown renvoie null pour "déjà mature" : ici c'est une info
        // à afficher, pas à masquer.
        return { ...base, status: 'free' };
      }
      return {
        ...base,
        status: 'tax',
        date: countdown.maturityDate,
        timeLeft: inYearsAndMonths(countdown.monthsRemaining),
        note: `Retirable avant, avec plus d'impôt${acc.type === AccountType.PEA ? ' (et le plan est clôturé)' : ''}. À l'échéance : ${describeMaturity(acc, countdown, fiscalConfig).detail}.`,
      };
    })
    .filter((item): item is FiscalClockItem => item !== null);

/** La réponse en une phrase : ce qui devient libre ensuite, combien et quand. */
export const fiscalClockSummary = (items: readonly FiscalClockItem[]): string => {
  const waiting = items.filter(i => i.status !== 'free');
  if (waiting.length === 0) return 'Tout peut être retiré sans surcoût.';
  const dated = waiting.flatMap(i => (i.date ? [{ ...i, date: i.date }] : []));
  const next = dated.sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return 'Une partie de votre argent est bloquée, à une date que Pécule ne connaît pas.';
  const what = next.status === 'locked' ? 'débloqués' : 'libres de surcoût';
  return next.amount >= 0.01
    ? `${formatEUR(next.amount)} seront ${what} le ${longDay(next.date)} (${next.name}).`
    : `${next.name} sera libre de surcoût le ${longDay(next.date)}.`;
};

// ---------------------------------------------------------------------------
// Anniversaire fiscal : le jour où un PEA atteint son 5e anniversaire ou une assurance vie son 8e
// ---------------------------------------------------------------------------

export interface FiscalAnniversary {
  accountId: string;
  name: string;
  type: AccountType.PEA | AccountType.ASSURANCE_VIE;
  /** Âge atteint (la durée légale du type de compte dans les paramètres fiscaux). */
  years: number;
  /** Jour de l'anniversaire (ISO). */
  date: string;
  /** Jours écoulés depuis l'anniversaire (0 = aujourd'hui). */
  daysSince: number;
  /** Ce que ça change, en une phrase : le MÊME texte que le badge de maturité (describeMaturity). */
  detail: string;
}

/** Fenêtre pendant laquelle la tâche de l'Accueil reste affichée après l'anniversaire. */
const FISCAL_ANNIVERSARY_DAYS = 30;

/**
 * Comptes PEA / assurance vie (avec un solde et une date d'ouverture) dont l'anniversaire fiscal
 * est tombé aujourd'hui ou dans les `windowDays - 1` jours qui précèdent. Même date que
 * computeMaturityCountdown (ouverture + durée légale, jour pour jour).
 */
export const findFiscalAnniversaries = (
  accounts: SavingsAccount[],
  fiscalConfig: FiscalConfig,
  now: Date,
  windowDays: number = FISCAL_ANNIVERSARY_DAYS,
): FiscalAnniversary[] => {
  const out: FiscalAnniversary[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const acc of accounts) {
    if (acc.type !== AccountType.PEA && acc.type !== AccountType.ASSURANCE_VIE) continue;
    if (!acc.openingDate || !(acc.totalAmount > 0)) continue;
    const years =
      acc.type === AccountType.PEA ? fiscalConfig.legalMaturity.pea : fiscalConfig.legalMaturity.assuranceVie;
    const opening = parseISODate(acc.openingDate);
    const anniversary = new Date(opening.getFullYear() + years, opening.getMonth(), opening.getDate());
    const daysSince = Math.round((today.getTime() - anniversary.getTime()) / 86_400_000);
    if (daysSince < 0 || daysSince >= windowDays) continue;
    // La veille, le compte n'est pas encore mature : le calcul du badge donne ce qui change.
    const eve = new Date(anniversary.getFullYear(), anniversary.getMonth(), anniversary.getDate() - 1);
    const countdown = computeMaturityCountdown(acc, fiscalConfig, eve);
    if (!countdown) continue;
    out.push({
      accountId: acc.id,
      name: acc.name,
      type: acc.type,
      years,
      daysSince,
      date: formatISODay(anniversary),
      detail: `${describeMaturity(acc, countdown, fiscalConfig).detail}.`,
    });
  }
  return out;
};

/** Annonce commune à la tâche de l'Accueil et au rappel : « Anniversaire fiscal : PEA Bourse a 5 ans aujourd'hui. » */
export const describeFiscalAnniversary = (a: FiscalAnniversary): { title: string; detail: string } => ({
  title: `Anniversaire fiscal : ${a.name} a ${a.years} ans${a.daysSince === 0 ? " aujourd'hui" : ''}.`,
  detail: `Ce que ça change : ${a.detail}`,
});
