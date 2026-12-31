// Rythme d'épargne, mouvements récurrents, placé ce mois-ci, taux d'épargne.
// Partie de src/lib/finance.ts (qui réexporte tout) : importez depuis '../finance'.
import { clockDate } from '../clock';
import { AccountType, AccountMovement, RecurringMovement } from '../../types';
import { daysBetween, formatISODay, localMonthKey, monthsEarlier, parseISODate } from '../dates';
import { EPS, round2, signedAmount } from '../money';

/** Comptes dont les mouvements ne sont pas de l'épargne : courant, immobilier, dépôt de garantie. */
const NOT_SAVINGS = new Set<AccountType>([AccountType.COMPTE_COURANT, AccountType.IMMOBILIER, AccountType.A_RECUPERER]);

/** Compte d'épargne ou de placement. SEULE liste : « Placé », bons mois, rythme, bilans, répartition de la paie. */
export const isSavingsAccount = (type: AccountType | undefined): boolean =>
  type === undefined || !NOT_SAVINGS.has(type);

// --- RYTHME D'ÉPARGNE RÉEL OBSERVÉ ---
// Extrait du Dashboard (carte "Projection de trajectoire") pour être réutilisable ailleurs
// sans dupliquer la reconstruction ni risquer que deux écrans divergent.

/**
 * « Solde initial » : montant saisi à la création d'un compte dans l'app. C'est de
 * l'argent qui existait déjà, pas une épargne nouvelle : il ne doit compter ni dans le
 * « mis de côté », ni dans les rythmes et trajectoires (il gonflait le mois de création).
 */
export const isInitialBalance = (m: AccountMovement) =>
  m.kind !== 'parental' && (m.tag === 'initial' || (!m.tag && m.label === 'Solde initial'));

/** Solde de départ d'un compte, part des parents comprise (`isInitialBalance` ne parle que de la vôtre). */
export const isStartingBalance = (m: AccountMovement) => isInitialBalance(m) || m.tag === 'initial';

/**
 * Écart constaté en lisant le solde à la banque : « Actualisation », « Correction de solde » (fiche
 * du compte) ou variation de valeur. Reconnu à sa marque ; au libellé posé par l'app pour les
 * mouvements d'avant cette marque. Un dépôt marqué « Pas de l'épargne » n'en est pas un : il ne
 * dit rien du solde. SEULE définition : fraîcheur des soldes, intérêts de fin d'année et clôture.
 */
export const isBalanceReading = (m: Pick<AccountMovement, 'kind' | 'label' | 'tag'>): boolean =>
  m.kind !== 'parental' &&
  (m.tag === 'reading' ||
    m.tag === 'reread' ||
    m.kind === 'valuation' ||
    (!m.tag && /^(Correction de solde|Actualisation)\b/.test(m.label)));

/**
 * Lignes à lire, à changer et à supprimer ensemble : les lectures d'un solde et ce que la clôture a
 * repris dessus (`rereadOf`), jamais une autre lecture du même jour. Sinon le mouvement seul. SEULE
 * définition : bilan du mois, « Pas de l'épargne », suppression.
 */
export const readingLines = (movements: AccountMovement[], m: AccountMovement): AccountMovement[] => {
  const reprises = movements.filter(x => x.tag === 'reread' && x.rereadOf);
  if (reprises.length === 0) return [m];
  const ids = new Set([m.id]);
  // De proche en proche : une lecture, ses reprises, les autres lectures qu'elles corrigent.
  for (let size = 0; size < ids.size;) {
    size = ids.size;
    for (const r of reprises)
      if (ids.has(r.id) || r.rereadOf?.some(id => ids.has(id)))
        [r.id, ...(r.rereadOf ?? [])].forEach(id => ids.add(id));
  }
  return movements.filter(x => ids.has(x.id));
};

/** Un versement et les corrections que la clôture a posées dessus (`correctionOf`), à partir de l'un ou de l'autre. */
export const correctedDepositLines = (movements: AccountMovement[], m: AccountMovement): AccountMovement[] => {
  const root = m.correctionOf ?? m.id;
  return movements.filter(x => x.id === m.id || x.id === root || x.correctionOf === root);
};

/**
 * Mouvement qui compte comme ÉPARGNE (argent réellement mis de côté ou retiré) : ni
 * valorisation, ni part des parents, ni correction, ni solde initial, et postérieur au
 * « point de départ » du suivi s'il y en a un.
 */
export const isSavingsFlow = (m: AccountMovement, trackingStartISO?: string) =>
  !m.kind && !isInitialBalance(m) && (!trackingStartISO || m.date >= trackingStartISO);

/**
 * Côté « versements » d'un mouvement d'épargne : l'argent versé, et la correction d'un versement
 * noté en trop (clôture de l'année), qui le diminue. À additionner avec son signe. Partagé par la
 * clôture, le bilan du mois et l'aide à la déclaration (PER, assurance vie).
 */
export const isDepositFlow = (m: AccountMovement, trackingStartISO?: string): boolean =>
  isSavingsFlow(m, trackingStartISO) && (m.type === 'IN' || m.tag === 'deposit-correction');

/** Argent réellement sorti du compte (vers votre banque ou un autre de vos comptes). */
export const isWithdrawalFlow = (m: AccountMovement, trackingStartISO?: string): boolean =>
  isSavingsFlow(m, trackingStartISO) && !isDepositFlow(m, trackingStartISO);

/**
 * Virements entre deux de vos comptes d'ÉPARGNE (`linkId`) : leurs deux moitiés s'annulent, ce n'est
 * ni un versement ni un retrait. Vers le compte courant, au contraire, l'argent sort de l'épargne.
 */
export const internalTransfers = (
  accounts: readonly { type?: AccountType; movements: AccountMovement[] }[],
): ReadonlySet<string> => {
  const seen = new Set<string>(),
    both = new Set<string>();
  for (const a of accounts)
    if (isSavingsAccount(a.type))
      for (const { linkId } of a.movements) if (linkId) (seen.has(linkId) ? both : seen).add(linkId);
  return both;
};

/**
 * Mouvements d'un compte tels qu'ils se sont passés : la reprise d'un solde relu ('reread') se fond
 * dans l'écart qu'elle corrige (ou les écarts : solde relu deux fois). Solde relu à +150 € en janvier,
 * puis 150 € d'intérêts notés au 31 décembre : il ne s'est rien passé en janvier. Relu à −350 €, avec
 * ces mêmes 150 € : le retrait était de 500 €. Sans écart ce jour-là (solde confirmé tel quel), la
 * reprise est un vrai mouvement entre les deux dates. La somme ne change jamais : les soldes n'en
 * dépendent pas.
 */
export const settledMovements = (movements: AccountMovement[]): AccountMovement[] => {
  if (!movements.some(m => m.tag === 'reread')) return movements;
  const merged = new Set<AccountMovement>();
  return movements.flatMap(m => {
    if (merged.has(m)) return [];
    const lines = readingLines(movements, m);
    const reading = lines.find(l => l.tag !== 'reread');
    if (lines.length === 1 || !reading) return [m];
    lines.forEach(l => merged.add(l));
    const amount = round2(lines.reduce((s, l) => s + signedAmount(l), 0));
    if (Math.abs(amount) < EPS) return [];
    return [
      {
        ...reading,
        amount: Math.abs(amount),
        type: amount < 0 ? 'OUT' : 'IN',
        label: reading.label.replace(/\([+-]\)$/, amount < 0 ? '(-)' : '(+)'),
      },
    ];
  });
};

/**
 * Rythme d'épargne mensuel réellement observé sur les `months` mois qui finissent à
 * `asOfDate` (paramétrable : passer une date passée donne le rythme de la fenêtre
 * PRÉCÉDENTE, ce que la détection de dérive du Dashboard exploite en rappelant cette
 * fonction avec `asOfDate` décalé de trois mois).
 *
 * Même définition que « Placé » (computeMonthSavedAmount) : versements − retraits
 * (isSavingsFlow), hors compte courant et immobilier. Les intérêts, corrections, variations
 * de valeur, mouvements des parents et soldes initiaux n'y entrent pas : une baisse de la
 * bourse ne se lit plus comme « épargne ralentie », ni le crédit d'intérêts du 31/12 comme
 * un versement (avant, le rythme était une différence de soldes, qui les mélangeait).
 *
 * `null` si la fenêtre ne contient aucun versement ni retrait (compte neuf, période
 * creuse) — jamais un chiffre fondé sur du vide.
 *
 * De quantième à quantième (monthsEarlier) et non sur 90 jours : trois mois en comptent 89 à 92, et
 * qui verse 300 € par mois lisait 200 € dix-sept jours par an, avec un faux « ralenti ».
 *
 * `trackingStartISO` (« Repartir de zéro ») : ce qui le précède ne compte pas, et s'il tombe dans la
 * fenêtre, on divise par la durée suivie, un mois au moins. Un simple premier versement ne raccourcit
 * pas la fenêtre : seul en 30 jours, il annoncerait douze fois son montant par an.
 */
export const computeRecentSavingsRate = (
  accounts: { type?: AccountType; movements: AccountMovement[] }[],
  months: number = 3,
  asOfDate: Date = clockDate(),
  trackingStartISO?: string,
): number | null => {
  // Cles de jour en heure LOCALE : les mouvements sont dates en local, une cle UTC
  // decalait la fenetre d'un jour entre minuit et ~2h du matin a Paris.
  const nowStr = formatISODay(asOfDate);
  const pastStr = formatISODay(monthsEarlier(asOfDate, months));

  let flows = 0;
  let total = 0;
  for (const a of accounts) {
    if (!isSavingsAccount(a.type)) continue;
    for (const m of a.movements) {
      if (m.date <= pastStr || m.date > nowStr || !isSavingsFlow(m, trackingStartISO)) continue;
      flows += 1;
      total += signedAmount(m);
    }
  }
  if (flows === 0) return null;
  const tracked =
    trackingStartISO && trackingStartISO > pastStr
      ? Math.max(1, (daysBetween(parseISODate(trackingStartISO), asOfDate) + 1) / 30)
      : months;
  return total / Math.min(tracked, months);
};

// --- MOUVEMENTS RÉCURRENTS ---

export interface DueRecurring {
  recurring: RecurringMovement;
  dueDate: string; // 'YYYY-MM-DD' local, échéance de ce mois
}

/**
 * Échéances récurrentes arrivées à terme ce mois-ci et pas encore enregistrées.
 *
 * « Déjà enregistrée » = un mouvement existe ce mois-ci sur le même compte, de même sens
 * et de même montant, UN pour UN : deux versements de 50 € demandent deux mouvements. Celui qui
 * porte le même libellé d'abord, puis n'importe lequel : un versement saisi à la main avec un autre
 * libellé ne doit pas être proposé une seconde fois. Des intérêts, une correction, une variation de
 * valeur ou un solde de départ du même montant n'enregistrent rien.
 * `skipped` : identifiants déjà écartés par l'utilisateur pour ce mois.
 */
export const findDueRecurring = (
  recurrings: RecurringMovement[],
  accounts: { id: string; movements: AccountMovement[] }[],
  asOfDate: Date = clockDate(),
  skipped: Set<string> = new Set(),
): DueRecurring[] => {
  const y = asOfDate.getFullYear();
  const m = asOfDate.getMonth();
  const recorded = recordedRecurring(recurrings, accounts, asOfDate, skipped);
  return activeRecurring(recurrings, accounts)
    .filter(r => !skipped.has(r.id) && !recorded.has(r.id) && asOfDate.getDate() >= dayInMonth(r, asOfDate))
    .map(r => ({ recurring: r, dueDate: formatISODay(new Date(y, m, dayInMonth(r, asOfDate))) }));
};

const dayInMonth = (r: RecurringMovement, month: Date): number =>
  Math.min(Math.max(1, Math.round(r.dayOfMonth)), new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate());
/** Un compte supprimé depuis n'attend plus rien. */
const activeRecurring = (recurrings: RecurringMovement[], accounts: { id: string }[]) =>
  recurrings.filter(r => r.active && r.amount > 0 && accounts.some(a => a.id === r.accountId));

/** Échéances du mois de `month` dont le mouvement existe déjà (règle de `findDueRecurring`), avec ce mouvement. */
export const recordedRecurring = (
  recurrings: RecurringMovement[],
  accounts: { id: string; movements: AccountMovement[] }[],
  month: Date,
  skipped: Set<string> = new Set(),
): Map<string, string> => {
  const monthKey = formatISODay(month).slice(0, 7);
  const dayOf = (r: RecurringMovement) => dayInMonth(r, month);
  const active = activeRecurring(recurrings, accounts);
  const free = new Map(
    accounts.map(a => [
      a.id,
      a.movements.filter(mv => mv.date.startsWith(monthKey) && isSavingsFlow(mv) && mv.tag !== 'interest'),
    ]),
  );
  const recorded = new Map<string, string>();
  const name = (label: string) => label.trim().toLocaleLowerCase('fr');
  const match = (r: RecurringMovement, sameLabel: boolean) => {
    const left = free.get(r.accountId) ?? [];
    const at = left.findIndex(
      mv =>
        mv.type === r.type && Math.abs(mv.amount - r.amount) < EPS && (!sameLabel || name(mv.label) === name(r.label)),
    );
    const found = left[at];
    if (found) {
      recorded.set(r.id, found.id);
      left.splice(at, 1);
    }
  };
  // Le mouvement qui porte le nom d'une échéance est à elle, même écartée ou pas encore venue.
  for (const r of active) match(r, true);
  // Les autres vont aux échéances dans l'ordre du mois.
  for (const r of [...active].sort((a, b) => dayOf(a) - dayOf(b)))
    if (!recorded.has(r.id) && !skipped.has(r.id)) match(r, false);
  return recorded;
};

// ---------------------------------------------------------------------------
// Placé ce mois-ci
// ---------------------------------------------------------------------------

/**
 * Argent réellement mis de côté ce mois-ci (part propre) : versements − retraits sur les
 * comptes d'épargne. Les virements entre deux comptes d'épargne s'annulent d'eux-mêmes ;
 * les variations de valeur des placements (`kind: 'valuation'`) ne comptent pas.
 */
export const computeMonthSavedAmount = (
  accounts: { type: AccountType; movements: AccountMovement[] }[],
  asOfDate: Date = clockDate(),
  trackingStartISO?: string,
): number => {
  const monthKey = localMonthKey(asOfDate);
  const todayKey = formatISODay(asOfDate);
  let total = 0;
  for (const a of accounts) {
    if (!isSavingsAccount(a.type)) continue;
    for (const m of a.movements) {
      if (!isSavingsFlow(m, trackingStartISO) || !m.date.startsWith(monthKey) || m.date > todayKey) continue;
      total += signedAmount(m);
    }
  }
  return total;
};

// ---------------------------------------------------------------------------
// Taux d'épargne
// ---------------------------------------------------------------------------

export interface MonthSavingsRate {
  month: string; // 'YYYY-MM'
  saved: number; // versements − retraits du mois (voir computeMonthSavedAmount)
  rate: number; // part de la paie, en % (0 si paie inconnue)
}
