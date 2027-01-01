// Rituel « Clôture de l'année » (phase 8, rituel 4) : la liste de lib/yearClosing dans une
// seule feuille où l'on saisit sur place, au lieu de renvoyer vers Actualiser ou Mes comptes :
//  - intérêts crédités par livret : calculés par Pécule (la proposition d'« Actualiser ») et
//    crédités par la banque, avec l'écart en euros ;
//  - relevés annuels des placements : valeur au 31 décembre, versements de l'année, taux servi
//    du fonds euros ;
//  - soldes au 31 décembre des autres comptes ;
//  - restitution : le capital des parents compte par compte et les intérêts qui vous restent ;
//  - objectif de l'année qui commence, prérempli avec le rythme prévu par le plan de l'app (même
//    source que « Cap sur » de « Votre année »), sinon avec ce qui a été mis de côté.
// Un champ prérempli n'est qu'une proposition : rien ne part sans une saisie, ou une case qui la
// confirme (« Inchangé », « C'est juste »). Un champ vidé n'est pas une saisie ; un texte illisible
// en est une, refusée à l'enregistrement. Un solde relu en banque depuis le 31 décembre ne bouge pas.
// Une seule lecture de la saisie, compte par compte (`planOf`) : ce qui est affiché, ce qui compte
// comme « fait » et ce qui part à l'enregistrement en viennent tous.
// Tout part en une seule commande (commands/yearClosing : updateBalances, applyRateChange,
// « Taux inchangé ») : un seul « Annuler ». Fonctions pures, testées ; chargé avec la feuille.
import { clockDate } from './clock';
import { AccountType, type AccountMovement, type GlobalAppData, type SavingsAccount } from '../types';
import {
  buildYearClosing,
  closingBalance,
  closingInterestRows,
  closingInterestText,
  closingScope,
  yearInterest,
  CLOSING_CHECKS,
  type ClosingBalance,
  type YearClosing,
} from './yearClosing';
import { computeYearReview } from './agenda';
import { must } from './must';
import { plannedYearSaving } from './yearGoal';
import {
  isBalanceReading,
  isDepositFlow,
  isInitialBalance,
  isSavingsFlow,
  currentBalance,
  tracksDeposits,
} from './finance';
import {
  couldBeInterest,
  coversInterest,
  interestMargin,
  isInterestMovement,
  likelyInterest,
  rateOn,
  resemblesInterest,
  sumMovements,
} from './finance/interest';
import { applyMovement } from './accountOps';
import { formatISODay, parseISODate } from './dates';
import { formatEUR, formatSignedEUR, frenchDay, listFr, withClearAmounts } from './format';
import { parseFrenchNumber } from './numbers';
import { EPS, round2, signedAmount } from './money';
import { isUnlikelyBalance, oddAmountsQuestion, type OddAmount } from './unlikelyAmount';
import type { BalanceUpdate, YearClosingInput } from './commands';

/** Au-delà de cet écart (en euros), la ligne dit d'où il peut venir. Choix d'affichage. */
const INTEREST_GAP_LIMIT = 5;
export const INTEREST_GAP_CAUSES =
  "Causes possibles : un retrait en milieu de quinzaine, ou un taux changé en cours d'année.";
/** Compte imposé chaque année : la banque ne retient pas l'impôt si vous en avez été dispensé. */
export const TAXED_INTEREST_GAP_CAUSES =
  "Causes possibles : une dispense d'acompte d'impôt, un retrait dans l'année, ou un taux changé en cours d'année.";

/** Écart entre les intérêts crédités par la banque et ceux calculés par Pécule (`taxed` : après impôt). */
export const interestGap = (
  computed: number,
  credited: number,
  taxed = false,
): { amount: number; text: string | null; causes: string | null } => {
  const amount = round2(credited - computed);
  if (Math.abs(amount) < 0.005) return { amount: 0, text: null, causes: null };
  return {
    amount,
    text: `${formatEUR(Math.abs(amount), 2)} de ${amount < 0 ? 'moins' : 'plus'} que prévu`,
    causes: Math.abs(amount) > INTEREST_GAP_LIMIT ? (taxed ? TAXED_INTEREST_GAP_CAUSES : INTEREST_GAP_CAUSES) : null,
  };
};

export interface ClosingInterestLine {
  accountId: string;
  name: string;
  /** Calculé par Pécule : ce qui reste à enregistrer (ou l'attendu, déjà enregistré). */
  computed: number;
  /** Réglés (enregistrés, « Déjà enregistrés », 0 € crédité) : plus de champ. */
  done: boolean;
  /** Réglés seulement par la coche générale « Déjà enregistrés » : aucun intérêt n'est noté sous ce nom. */
  byHand: boolean;
  /** La banque n'a rien crédité, d'après une saisie : la ligne peut être rouverte. */
  none: boolean;
  /** Intérêts enregistrés (le montant saisi, quel qu'il soit), sinon 0. */
  recorded: number;
  /** Où en est la ligne, en quelques mots (la même phrase que dans la liste). */
  status: string;
  /** « après impôt et prélèvements sociaux » pour un compte imposé chaque année, sinon `null`. */
  taxNote: string | null;
  /** La banque retient un impôt sur le revenu (et pas seulement des prélèvements sociaux). */
  taxed: boolean;
  /** Calcul sur l'année entière, faute de date d'ouverture : à dire à côté du chiffre. */
  estimated?: boolean;
  /** Entrées notées depuis le 31 décembre sous un autre nom : l'une d'elles est peut-être ces intérêts. */
  candidates: AccountMovement[];
}

/** Soldes (part des parents comprise) au 31 décembre d'après Pécule : voir closingBalance. */
export interface ClosingValueLine extends ClosingBalance {
  accountId: string;
  name: string;
  /**
   * Mouvements notés après le 31 décembre, du plus ancien au plus récent, ceux des parents compris
   * (restitution) ; ni les intérêts, ni les lectures du solde. Le solde tapé les contient peut-être déjà.
   */
  later: AccountMovement[];
  /** Solde total d'aujourd'hui d'après Pécule. */
  today: number;
  /** Vérifié depuis le 31 décembre (ligne de la liste « faite »). */
  done: boolean;
  /** Placements qui suivent leurs versements : versements de l'année d'après Pécule, sans déduire les retraits. */
  depositsOfYear?: number;
  /** Compte plus ancien, ajouté à Pécule dans l'année, à cette date : les versements d'avant ne sont pas connus. */
  depositsSince?: string;
  /** Dans ces versements, ce qui vient du solde initial (compte ouvert dans l'année) : jamais compté comme épargne. */
  openingDeposit?: number;
  /** Pécule ne sait pas reconstituer les versements de l'année : à lire sur le relevé, rien à corriger ici. */
  depositsUnknown?: boolean;
  /** Retraits de l'année, affichés à part (le relevé ne les déduit pas des versements). */
  withdrawalsOfYear?: number;
  /** Assurance vie : taux servi actuel, et s'il a déjà été vérifié cette année. */
  rate?: { current: number; done: boolean };
}

export interface ClosingRestitutionSummary {
  accounts: { name: string; amount: number }[];
  total: number;
  /** Intérêts de l'année produits par le capital des parents (offerts). */
  parentalInterest: number;
}

export interface ClosingSheetModel {
  year: number;
  closing: YearClosing;
  interest: ClosingInterestLine[];
  balances: ClosingValueLine[];
  statements: ClosingValueLine[];
  /** Restitution encore à faire (même condition que l'étape) ; `null` sinon. */
  restitution: ClosingRestitutionSummary | null;
  /**
   * Objectif de l'année qui commence : enregistré (`current`), sinon proposé (`suggested`) : le
   * rythme prévu par le plan × 12 quand il existe (`monthly`), sinon le mis de côté de l'année
   * clôturée. `saved` : ce qui a été mis de côté l'année clôturée, en repère sous le champ.
   */
  goal: {
    year: number;
    current?: number;
    suggested: number;
    saved: number;
    monthly?: number;
    /** Mensualités du prêt déduites. */ loan?: number;
  };
}

/**
 * Versements et retraits de l'année : mouvements d'épargne, hors intérêts, valorisations et part
 * des parents. Les deux sont séparés, comme sur le relevé de l'assureur : le total des versements
 * n'y est pas diminué des retraits. Compte ouvert dans l'année : le versement d'ouverture, noté
 * « Solde initial » dans l'app, en fait partie. Ses versements cumulés sont alors ceux de l'année,
 * justes même quand la valeur avait déjà bougé à l'ajout du compte. Un retrait les a réduits au
 * prorata des gains : on rejoue les mouvements pour savoir si le solde initial était bien le
 * versement d'ouverture ; sinon le total est inconnu, et aucune correction n'en est tirée.
 */
const flowsOf = (
  a: SavingsAccount,
  year: number,
): Pick<
  ClosingValueLine,
  'depositsOfYear' | 'depositsSince' | 'openingDeposit' | 'depositsUnknown' | 'withdrawalsOfYear'
> => {
  const yearEnd = `${year}-12-31`;
  const flows = a.movements.filter(m => m.date >= `${year}-01-01` && isSavingsFlow(m));
  const ofYear = flows.filter(m => m.date <= yearEnd);
  const withdrawalsOfYear = Math.abs(sumMovements(ofYear.filter(m => !isDepositFlow(m))));
  const noted = sumMovements(ofYear.filter(m => isDepositFlow(m)));
  const opened = !!a.openingDate && a.openingDate >= `${year}-01-01` && a.openingDate <= yearEnd;
  // Solde initial, et ses corrections par une clôture précédente.
  const opening = a.movements.filter(isInitialBalance);
  if (!opened) {
    const added = opening[0]?.date;
    return {
      depositsOfYear: Math.max(0, noted),
      withdrawalsOfYear,
      ...(added && added >= `${year}-01-01` && added <= yearEnd ? { depositsSince: added } : {}),
    };
  }
  const deposits = (n: number) => {
    const ofTheYear = Math.max(0, round2(n));
    return {
      depositsOfYear: ofTheYear,
      openingDeposit: Math.max(0, round2(ofTheYear - Math.max(0, noted))),
      withdrawalsOfYear,
    };
  };
  const withStart = deposits(noted + sumMovements(opening));
  if (a.totalDeposits === undefined) return withStart;
  if (flows.every(m => isDepositFlow(m)))
    return deposits(a.totalDeposits - sumMovements(flows.filter(m => m.date > yearEnd)));
  // Versement ou retrait marqué « Pas de l'épargne » : dans les versements cumulés, mais pas dans `noted`.
  if (a.movements.some(m => m.kind === 'adjustment' && m.depositsDelta !== undefined))
    return { depositsUnknown: true, withdrawalsOfYear };
  const empty: SavingsAccount = {
    ...a,
    ownedAmount: 0,
    parentalCapital: 0,
    totalAmount: 0,
    totalDeposits: opening.find(m => m.type === 'IN')?.amount ?? 0,
    movements: [],
  };
  const replayed = [...a.movements]
    .sort((x, y) => x.date.localeCompare(y.date))
    .reduce((acc, m) => applyMovement(acc, m, 1, { trackDeposits: true }), empty);
  return Math.abs((replayed.totalDeposits ?? 0) - a.totalDeposits) < 0.05
    ? withStart
    : { depositsUnknown: true, withdrawalsOfYear };
};

export const buildClosingSheet = (data: GlobalAppData, year: number, now: Date = clockDate()): ClosingSheetModel => {
  const closing = buildYearClosing(data, year, now);
  const itemDone = (stepId: string, key: string) =>
    closing.steps.find(s => s.id === stepId)?.items.find(i => i.key === key)?.done ?? false;
  const { balanceAccounts, placements } = closingScope(data, year);

  const byHand = !!data.config?.yearClosings?.[String(year)]?.checked?.includes(CLOSING_CHECKS.interest);
  const rows = closingInterestRows(data, year, now);
  const interest = rows.map(row => ({
    accountId: row.account.id,
    name: row.account.name,
    computed: round2(row.pending ? row.pending.amount : row.expected),
    done: !row.pending || byHand,
    byHand: byHand && !!row.pending,
    none: row.none,
    recorded: row.recorded,
    status: closingInterestText(row, byHand),
    taxNote: row.taxNote,
    taxed: row.taxed,
    ...(row.estimated ? { estimated: true } : {}),
    candidates: row.candidates,
  }));
  const todayISO = formatISODay(now);
  const balanceOf = (a: SavingsAccount) => {
    const balance = closingBalance(a, year, now, rows.find(r => r.account.id === a.id)?.expected);
    const later = a.movements
      .filter(
        m =>
          m.date > `${year}-12-31` &&
          m.date <= todayISO &&
          !isBalanceReading(m) &&
          !isInitialBalance(m) &&
          m.tag !== 'kept' &&
          !balance.lateInterest.includes(m),
      )
      .sort((x, y) => x.date.localeCompare(y.date));
    return { ...balance, later, today: currentBalance(a, todayISO, 'total') };
  };
  const balances = balanceAccounts.map(a => ({
    accountId: a.id,
    name: a.name,
    ...balanceOf(a),
    done: itemDone('balances', a.id),
  }));
  const statements = placements.map(a => ({
    accountId: a.id,
    name: a.name,
    ...balanceOf(a),
    done: itemDone('statements', a.id),
    ...(tracksDeposits(a.type) ? flowsOf(a, year) : {}),
    ...(a.type === AccountType.ASSURANCE_VIE
      ? { rate: { current: rateOn(a, now), done: itemDone('statements', `rate:${a.id}`) } }
      : {}),
  }));

  const step = closing.steps.find(s => s.id === 'restitution');
  const withParents = (data.accounts || []).filter(a => a.parentalCapital > 0.005);
  const restitution =
    step && !step.done && withParents.length > 0
      ? {
          accounts: withParents.map(a => ({ name: a.name, amount: a.parentalCapital })),
          total: round2(withParents.reduce((s, a) => s + a.parentalCapital, 0)),
          parentalInterest: yearInterest(data, year, now).parental,
        }
      : null;

  const saved = Math.max(0, Math.round(computeYearReview(data, year, now).saved));
  const current = data.config?.yearGoals?.[String(year + 1)];
  const { monthly, loan, total: planned } = plannedYearSaving(data, year + 1);
  return {
    year,
    closing,
    interest,
    balances,
    statements,
    restitution,
    goal: {
      year: year + 1,
      ...(current !== undefined ? { current } : {}),
      suggested: monthly > 0 ? Math.round(planned) : saved,
      saved,
      ...(monthly > 0 ? { monthly, ...(loan > 0 ? { loan } : {}) } : {}),
    },
  };
};

/** Saisies de la feuille (textes tels que tapés). Seuls les champs touchés sont présents ; vide = pas de saisie. */
export interface ClosingDrafts {
  /** Crédité par la banque, par compte. */
  credited: Record<string, string>;
  /** Solde ou valeur au 31 décembre, part des parents comprise. */
  values: Record<string, string>;
  /** Versements de l'année (placements). */
  deposits: Record<string, string>;
  /** Soldes confirmés tels que proposés, intérêts compris (« Inchangé »). */
  unchanged: string[];
  /** « Ce sont ces intérêts » : par compte, le mouvement déjà noté sous un autre nom. */
  claims: Record<string, string>;
  /** Taux servi de l'assurance vie (vide : rien ne change). */
  rates: Record<string, string>;
}

const read = (text: string | undefined): number | null | undefined => {
  if (text === undefined || text.trim() === '') return undefined;
  const v = parseFrenchNumber(text.replace(/[€%]/g, ''));
  return v !== null && Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Saisie gardée (feuille fermée puis rouverte), reprise sur les comptes d'aujourd'hui : un montant
 * tapé reste, un champ qui n'existe plus s'en va (intérêts enregistrés ailleurs, solde ou taux vérifié), et
 * une confirmation ne vaut que pour le montant confirmé (`amounts`). `changed` : les comptes dont
 * « Inchangé » est à recocher.
 */
export const restoreDrafts = (
  model: ClosingSheetModel,
  stored: ClosingDrafts,
  amounts: Record<string, number>,
): { drafts: ClosingDrafts; changed: ClosingValueLine[] } => {
  const lines = [...model.balances, ...model.statements];
  const keep = (texts: Record<string, string>, ids: string[]) =>
    Object.fromEntries(Object.entries(texts).filter(([id]) => ids.includes(id)));
  const ids = (list: { accountId: string }[]) => list.map(l => l.accountId);
  const drafts: ClosingDrafts = {
    credited: keep(stored.credited, ids(model.interest.filter(l => !l.done || l.byHand))),
    values: keep(stored.values, ids(lines)),
    deposits: keep(stored.deposits, ids(lines.filter(l => l.depositsOfYear !== undefined))),
    rates: keep(stored.rates, ids(lines.filter(l => l.rate && !l.rate.done))),
    claims: Object.fromEntries(
      Object.entries(stored.claims).filter(([id, movementId]) =>
        model.interest.some(l => l.accountId === id && l.candidates.some(m => m.id === movementId)),
      ),
    ),
    unchanged: stored.unchanged.filter(id => ids(lines.filter(l => !l.done)).includes(id)),
  };
  const now = confirmedAmounts(model, drafts);
  const changed = drafts.unchanged.filter(
    id => amounts[id] === undefined || Math.abs(must(now[id], 'le montant proposé') - amounts[id]) >= EPS,
  );
  return {
    drafts: { ...drafts, unchanged: drafts.unchanged.filter(id => !changed.includes(id)) },
    changed: lines.filter(l => changed.includes(l.accountId)),
  };
};

/** Parmi ces comptes, ceux dont « Inchangé » reste à recocher : ni coché de nouveau, ni solde tapé, ni vérifié depuis. */
export const stillToTick = (
  model: ClosingSheetModel,
  changed: ClosingValueLine[],
  drafts: ClosingDrafts,
): ClosingValueLine[] =>
  changed.filter(
    ({ accountId: id }) =>
      valueLineOf(model, id)?.done === false && !drafts.unchanged.includes(id) && drafts.values[id] === undefined,
  );

/** Montants que « Inchangé » confirme à l'écran, gardés avec la saisie. */
export const confirmedAmounts = (model: ClosingSheetModel, drafts: ClosingDrafts): Record<string, number> =>
  Object.fromEntries(drafts.unchanged.map(id => [id, planOf(model, id, drafts).proposed]));

/** Taux servi : entre 0 et 20 %. */
const readRate = (text: string | undefined): number | null | undefined => {
  const r = read(text);
  return typeof r === 'number' && r > 20 ? null : r;
};

const valueLineOf = (model: ClosingSheetModel, id: string) =>
  model.balances.find(l => l.accountId === id) ?? model.statements.find(l => l.accountId === id);

/**
 * « Inchangé » coché sur une ligne encore à faire. Une coche gardée d'une saisie précédente ne vaut
 * plus rien si le solde a été vérifié entre-temps : la case n'est plus à l'écran.
 */
const isUnchanged = (line: ClosingValueLine | undefined, drafts: ClosingDrafts): boolean =>
  !!line && !line.done && drafts.unchanged.includes(line.accountId);

/** Montant tapé que la coche générale « Déjà enregistrés » met de côté : la feuille le dit, il ne part pas. */
export const setAsideCredited = (line: ClosingInterestLine, drafts: ClosingDrafts): string | undefined =>
  line.byHand ? drafts.credited[line.accountId] : undefined;

/**
 * Mouvement déjà noté qui pourrait être les intérêts de cette ligne : proposé avec la case « Ce sont
 * ces intérêts », jamais compté d'office. Celui qui ressemble au montant crédité tapé ; sinon, dans
 * l'ordre : celui du 31 décembre qui ressemble au calcul, celui que la hausse du solde tapé désigne
 * au centime, s'il reste plausible (couldBeInterest), celui qui ressemble au calcul. Solde relu en
 * janvier : si son écart peut contenir les intérêts, seul un mouvement noté AVANT compte. L'écart
 * lui-même n'est jamais proposé.
 */
export const likelyNoted = (
  model: ClosingSheetModel,
  line: ClosingInterestLine,
  { credited = {}, values = {} }: Partial<ClosingDrafts>,
): AccountMovement | null => {
  const typed = read(credited[line.accountId]);
  if (typed === 0) return null;
  const yearEnd = `${model.year}-12-31`;
  const balance = valueLineOf(model, line.accountId);
  const before = balance?.reread && coversInterest(balance.reread.gap, line.computed) ? balance.reread.date : null;
  const candidates = line.candidates.filter(
    m => m.date === yearEnd || (!isBalanceReading(m) && (!before || m.date < before)),
  );
  const likely = likelyInterest(candidates, model.year, typeof typed === 'number' ? typed : line.computed);
  const value = read(values[line.accountId]);
  if (typeof typed === 'number' || likely?.date === yearEnd || !balance || typeof value !== 'number') return likely;
  return (
    candidates.find(
      m =>
        m.date > yearEnd &&
        couldBeInterest(m.amount, line.computed) &&
        Math.abs(m.amount - (value - balance.atYearEnd)) < EPS,
    ) ?? likely
  );
};

/** Un écart déjà noté au 31 décembre (« Actualisation ») porte les intérêts de cette ligne : rien d'autre à chercher. */
const carriedAtYearEnd = (model: ClosingSheetModel, line: ClosingInterestLine): boolean =>
  line.candidates.some(
    m => m.date === `${model.year}-12-31` && isBalanceReading(m) && resemblesInterest(m.amount, line.computed),
  );

/** « Virement banque », 150,00 €, … noté le 4 janvier. */
const quoted = (m: AccountMovement) => `« ${m.label} », ${formatEUR(m.amount, 2)}`;
const dayOf = (m: AccountMovement) => frenchDay(parseISODate(m.date));

/** Ce que la saisie d'un compte veut dire : affichage, étapes complètes et enregistrement. */
interface AccountPlan {
  /** Intérêts affichés dans le champ ; `null` : illisibles. */
  interest: number | null;
  /** Saisis ou confirmés : un montant tapé, « Inchangé », ou un solde tapé qui les comprend. */
  entered: boolean;
  /** Mouvement déjà noté qui est ces intérêts (« Ce sont ces intérêts », ou la coche générale). */
  noted: AccountMovement | null;
  /** Solde du 31 décembre avant la saisie, mouvement reconnu compris ; et l'écart avec le solde tapé, s'il l'est. */
  start: number;
  gap?: number;
  /** Solde au 31 décembre proposé, intérêts et versement oublié compris. */
  proposed: number;
  /** Versements de l'année corrigés de ce montant. */
  flow: number;
  /** Le solde du 31 décembre est tapé, ou confirmé. */
  confirm: boolean;
  /** Écart au 31 décembre, et ce qu'un solde relu depuis en comprenait déjà. */
  delta: number;
  absorbed: number;
  /** Les intérêts, saisis ou déjà notés (`known`), ne tiennent pas dans le solde tapé : un retrait n'était pas noté. */
  missing: number;
  known: number;
  /** Pourquoi l'enregistrement sera refusé. */
  error: string | null;
}

/**
 * SEULE lecture de la saisie d'un compte. Règles :
 * - un solde tapé comprend les intérêts calculés si sa hausse peut les contenir (coversInterest,
 *   comme « Actualiser »). Sinon, rien n'est deviné : la feuille demande ce que la banque a crédité ;
 * - intérêts (tapés, ou déjà notés) qui ne tiennent pas dans le solde tapé : un retrait manque, ou le
 *   relevé date d'avant leur versement (question) ;
 * - le solde du 31 décembre ne descend jamais sous la part des parents ;
 * - versement corrigé seul : la valeur suit, sauf si celle du 31 décembre a été vérifiée ou confirmée ;
 * - solde relu depuis : l'écart est noté au 31 décembre et repris sur la relecture.
 */
const planOf = (model: ClosingSheetModel, id: string, drafts: ClosingDrafts): AccountPlan => {
  const line = valueLineOf(model, id);
  const interestLine = model.interest.find(l => l.accountId === id);
  const open = !!interestLine && !interestLine.done;
  const value = line ? read(drafts.values[id]) : undefined;
  const credited = open ? read(drafts.credited[id]) : undefined;
  const deposits = line?.depositsOfYear !== undefined ? read(drafts.deposits[id]) : undefined;
  const flow =
    typeof deposits === 'number' && line?.depositsOfYear !== undefined ? round2(deposits - line.depositsOfYear) : 0;
  const unchanged = isUnchanged(line, drafts);

  const yearEnd = `${model.year}-12-31`;
  let noted: AccountMovement | null = null;
  if (interestLine && (open || interestLine.byHand))
    noted = interestLine.candidates.find(m => m.id === drafts.claims[id]) ?? null;
  // « Déjà enregistrés » : le mouvement qui ressemble aux intérêts. Jamais une ligne d'écart (« Actualisation ») :
  // la clôture en pose elle-même, une seconde saisie en ferait des intérêts ; et s'il y en a une, elle les porte.
  if (!noted && interestLine?.byHand && !carriedAtYearEnd(model, interestLine))
    noted = likelyNoted(
      model,
      { ...interestLine, candidates: interestLine.candidates.filter(m => !isBalanceReading(m)) },
      { values: drafts.values },
    );
  const start = round2((line?.atYearEnd ?? 0) + (noted && noted.date > yearEnd ? noted.amount : 0));
  const gap = typeof value === 'number' ? round2(value - start) : undefined;

  let interest: number | null = 0;
  let entered = false;
  let refusal: string | null = null;
  if (interestLine && open && !noted) {
    interest = interestLine.computed;
    if (credited !== undefined) {
      interest = credited === null ? null : round2(credited);
      entered = credited !== null;
    } else if (unchanged) entered = true;
    else if (gap !== undefined) {
      if (coversInterest(gap, interest)) {
        interest = Math.min(interest, gap);
        entered = true;
      } else {
        const likely = likelyNoted(model, interestLine, drafts);
        refusal = `le solde saisi (${formatEUR(value ?? 0, 2)}) ne comprend pas les ${formatEUR(interest, 2)} d'intérêts calculés. ${
          likely
            ? `Si ${quoted(likely)}, noté le ${dayOf(likely)}, est ces intérêts, cochez « Ce sont ces intérêts » à l'étape des intérêts. Sinon, tapez-y`
            : "À l'étape des intérêts, tapez"
        } ce que la banque a crédité (0 si elle n'a rien versé), ou corrigez ce solde.`;
      }
    }
  }
  const added = entered ? (interest ?? 0) : 0;
  const confirm = value !== undefined || unchanged;
  const moved = unchanged || line?.checked ? 0 : flow;
  const delta = gap ?? round2(added + moved);
  const proposed = round2(start + (interest ?? interestLine?.computed ?? 0) + moved);
  // Intérêts que le solde du 31 décembre doit contenir : saisis, sinon déjà notés.
  const known =
    added >= EPS
      ? added
      : (noted?.amount ?? (interestLine ? interestLine.recorded : sumMovements(line?.lateInterest ?? [])));
  const missing =
    gap === undefined ? 0 : added >= EPS ? added - gap : known >= EPS && coversInterest(-gap, known) ? -gap : 0;
  // Un solde seulement confirmé n'est pas jugé : c'est celui de Pécule, pas une saisie.
  const after = typeof value === 'number' ? value : !unchanged && Math.abs(moved) >= EPS ? proposed : undefined;
  if (line && after !== undefined && after < line.parental - EPS) {
    refusal = `votre part ne peut pas être négative${line.parental >= EPS ? ` : au 31 décembre, ${formatEUR(line.parental, 2)} de ce compte sont à vos parents` : ''}.`;
  }
  // Solde seulement confirmé en janvier : si l'écart appris peut être ce que la banque a crédité ensuite,
  // il s'ajoute au solde du jour, comme les intérêts. Sinon, il y était déjà.
  const rereadOn = line?.reread?.date;
  const late = rereadOn
    ? sumMovements([...(line?.lateInterest ?? []), ...(noted ? [noted] : [])].filter(m => m.date > rereadOn))
    : 0;
  const bankCredit =
    credited === undefined && !!interestLine && couldBeInterest(round2(delta + late), interestLine.computed);
  const name = line?.name ?? interestLine?.name ?? '';
  const error =
    credited === null
      ? 'intérêts non reconnus (exemple : 168,40).'
      : value === null
        ? 'montant non reconnu (exemple : 4 200,25).'
        : deposits === null
          ? 'versements non reconnus (exemple : 1 200).'
          : refusal;
  return {
    interest,
    entered,
    noted,
    flow,
    confirm,
    delta,
    start,
    gap,
    proposed,
    known,
    absorbed: !line?.reread ? 0 : line.reread.withInterest ? delta : bankCredit ? 0 : round2(delta - added),
    missing: missing > EPS ? round2(missing) : 0,
    error: error && `${name} : ${error}`,
  };
};

/**
 * Intérêts d'une ligne : `amount` est affiché dans le champ (`null` : saisie illisible) ; `entered`
 * dit s'ils sont saisis ou confirmés ; `noted` : un mouvement déjà noté en tient lieu.
 */
export const interestEntry = (
  model: ClosingSheetModel,
  line: ClosingInterestLine,
  drafts: ClosingDrafts,
): { amount: number | null; entered: boolean; noted: AccountMovement | null } => {
  const { interest, entered, noted } = planOf(model, line.accountId, drafts);
  return { amount: interest, entered, noted };
};

/** Solde ou valeur au 31 décembre proposé : il suit les intérêts et le versement oublié tant qu'il n'est ni tapé ni confirmé. */
export const proposedValue = (model: ClosingSheetModel, line: ClosingValueLine, drafts: ClosingDrafts): number =>
  planOf(model, line.accountId, drafts).proposed;

/**
 * Ce qui, dans `flow`, corrige des versements déjà notés. En moins : la correction prend la date et la
 * paie du dernier versement de l'année où il reste ce montant (sinon le 31 décembre), pour se déduire
 * dans le même mois d'épargne ; ce qui dépasse les versements notés corrige le solde initial, à sa date.
 * En plus : ce que des clôtures précédentes ont retiré est d'abord rendu, la dernière correction la
 * première, là où elle avait été prise ; seul le reste est un vrai versement.
 */
const depositCorrections = (
  a: SavingsAccount,
  year: number,
  flow: number,
  line: ClosingValueLine | undefined,
): NonNullable<BalanceUpdate['depositCorrections']> => {
  const yearEnd = `${year}-12-31`;
  const start = a.movements.find(m => isInitialBalance(m) && m.type === 'IN');
  const past = a.movements.filter(
    m => m.date.startsWith(`${year}-`) && (m.tag === 'deposit-correction' || (isInitialBalance(m) && m.correctionOf)),
  );
  /** Retiré à ce versement par des corrections, et pas encore rendu. */
  const lowered = (of: string | undefined) => round2(-sumMovements(past.filter(m => m.correctionOf === of)));
  if (flow < 0) {
    const openingDeposit = line?.openingDeposit ?? 0;
    const opening = round2(
      Math.min(openingDeposit, Math.max(0, -flow - ((line?.depositsOfYear ?? 0) - openingDeposit))),
    );
    const amount = round2(-flow - opening);
    const of = a.movements
      .filter(
        m =>
          m.type === 'IN' &&
          (!m.tag || m.tag === 'deposit') &&
          isSavingsFlow(m) &&
          m.date.startsWith(`${year}-`) &&
          m.amount - lowered(m.id) >= amount - EPS,
      )
      .sort((x, y) => x.date.localeCompare(y.date))
      .pop();
    return [
      {
        amount: -amount,
        date: of?.date ?? yearEnd,
        ...(of ? { of: of.id } : {}),
        ...(of?.payId ? { payId: of.payId } : {}),
      },
      { amount: -opening, date: start?.date ?? yearEnd, ...(start ? { of: start.id } : {}), opening: true },
    ].filter(c => c.amount <= -EPS);
  }
  // La dernière correction de chaque versement, de la plus récente à la plus ancienne.
  const last = new Map<string | undefined, AccountMovement>();
  for (const m of past.filter(p => p.type === 'OUT')) {
    last.delete(m.correctionOf);
    last.set(m.correctionOf, m);
  }
  let left = flow;
  const given: NonNullable<BalanceUpdate['depositCorrections']> = [];
  for (const [of, m] of [...last].reverse()) {
    const amount = round2(Math.min(left, lowered(of)));
    if (amount < EPS) continue;
    left = round2(left - amount);
    given.push({
      amount,
      date: m.date,
      ...(of ? { of } : {}),
      ...(m.payId ? { payId: m.payId } : {}),
      ...(m.tag === 'initial' ? { opening: true } : {}),
    });
  }
  return given;
};

/**
 * Saisies → demande de la commande groupée. Tout est daté du 31 décembre (le relevé de la
 * banque), les intérêts aussi (hors épargne, comme dans « Actualiser »). Un compte présent à
 * plusieurs étapes (livret : solde et intérêts) donne une seule mise à jour : le solde au
 * 31 décembre comprend les intérêts crédités ce jour-là. « Inchangé » vaut le solde affiché, tapé.
 * Solde confirmé : les intérêts notés en janvier reprennent la date du 31 décembre, pour que
 * l'archive et « Votre année » disent ce solde-là, et ceux notés comme un versement sortent de
 * l'épargne. Un compte sans saisie n'est pas dans la demande. Refus lisible au premier champ illisible.
 */
export const closingSheetInput = (
  model: ClosingSheetModel,
  accounts: SavingsAccount[],
  drafts: ClosingDrafts,
  todayISO: string,
): { input: YearClosingInput } | { error: string } => {
  const yearEnd = `${model.year}-12-31`;
  const updates: BalanceUpdate[] = [];
  const noInterest: string[] = [];
  for (const a of accounts) {
    const line = valueLineOf(model, a.id);
    const interestLine = model.interest.find(l => l.accountId === a.id);
    if (!line && !interestLine) continue;
    const plan = withClearAmounts(() => planOf(model, a.id, drafts));
    if (plan.error) return { error: plan.error };
    const { flow, confirm, delta, absorbed, noted, missing } = plan;
    const interest = plan.entered ? (plan.interest ?? 0) : 0;
    const claimed = !!noted && !!interestLine && !interestLine.done;
    // 0 € tapé : une réponse, gardée (sinon la ligne reviendrait).
    if (plan.entered && interest === 0) noInterest.push(a.id);
    if (!confirm && !claimed && interest < EPS && Math.abs(flow) < EPS) continue;
    const redate = [
      ...(noted && (claimed || confirm) ? [{ id: noted.id, asInterest: true }] : []),
      ...(confirm && line ? line.interestToFile.map(m => ({ id: m.id, ...(m.kind ? {} : { asInterest: true }) })) : []),
    ];
    const reading = line?.reread;
    const corrections = Math.abs(flow) >= EPS ? depositCorrections(a, model.year, flow, line) : [];
    updates.push({
      accountId: a.id,
      date: yearEnd,
      owned: round2(a.ownedAmount + delta - absorbed),
      parental: a.parentalCapital,
      ...(reading && absorbed !== 0
        ? {
            reread: {
              amount: absorbed,
              date: reading.date,
              label: reading.label,
              ...(reading.kind ? { kind: reading.kind } : {}),
            },
          }
        : {}),
      // Versement noté en trop : les versements cumulés baissent d'autant (ce n'est pas un retrait).
      ...(tracksDeposits(a.type)
        ? {
            deposits:
              flow < 0 && a.totalDeposits !== undefined ? round2(Math.max(0, a.totalDeposits + flow)) : a.totalDeposits,
            cashFlow: flow,
            ...(corrections.length > 0 ? { depositCorrections: corrections } : {}),
          }
        : {}),
      ...(interest >= EPS ? { interest, interestLabel: `Intérêts ${model.year}`, interestDate: yearEnd } : {}),
      ...(missing > 0 && interest >= EPS ? { missingWithdrawal: true } : {}),
      ...(redate.length > 0 ? { redate } : {}),
      ...(confirm ? { confirm: true } : { unverified: true }),
    });
  }

  // Taux servi : changé (daté d'aujourd'hui, comme la fiche du compte) ou confirmé tel quel.
  const rates: YearClosingInput['rates'] = [];
  for (const line of model.statements) {
    // Taux vérifié entre-temps (fiche du compte, Accueil) : le champ n'est plus à l'écran.
    if (!line.rate || line.rate.done) continue;
    const r = readRate(drafts.rates[line.accountId]);
    if (r === null) return { error: `${line.name} : taux non reconnu (exemple : 2,5).` };
    if (r !== undefined) rates.push({ accountId: line.accountId, rate: r });
  }
  return {
    input: {
      updates,
      rates,
      date: todayISO,
      ...(noInterest.length > 0 ? { noInterest: { year: model.year, accountIds: noInterest } } : {}),
    },
  };
};

/**
 * Montants saisis invraisemblables face à ceux de Pécule (soldes et valeurs, versements,
 * intérêts) : un chiffre en trop, une virgule oubliée, un compte ramené à zéro. La feuille pose
 * la même question qu'« Actualiser » avant d'enregistrer. 0 € d'intérêts est une réponse normale.
 */
export const closingOddAmounts = (
  model: ClosingSheetModel,
  accounts: SavingsAccount[],
  drafts: ClosingDrafts,
): OddAmount[] =>
  accounts.flatMap(a => {
    const line = valueLineOf(model, a.id);
    const interestLine = model.interest.find(l => l.accountId === a.id && !l.done);
    const check = (
      name: string,
      text: string | undefined,
      before: number | undefined,
      known: (n: number) => string,
      resulting?: (n: number) => [before: number, after: number],
    ): OddAmount[] => {
      const amount = read(text);
      if (typeof amount !== 'number' || before === undefined) return [];
      return isUnlikelyBalance(a.type, before, amount) || (resulting && isUnlikelyBalance(a.type, ...resulting(amount)))
        ? [{ name, amount, known: known(before) }]
        : [];
    };
    return [
      ...check(
        `${a.name}, au 31 décembre`,
        drafts.values[a.id],
        line?.atYearEnd,
        n => `Pécule en est à ${formatEUR(n)}.`,
      ),
      // Aucun versement noté (0 €) : c'est le compte ainsi obtenu qui dit si le montant est plausible.
      ...check(
        `${a.name}, versements ${model.year}`,
        drafts.deposits[a.id],
        line?.depositsOfYear,
        n => `Pécule en compte ${formatEUR(n)}.`,
        n => [line?.atYearEnd ?? 0, (line?.atYearEnd ?? 0) + Math.max(0, n - (line?.depositsOfYear ?? 0))],
      ),
      ...check(
        `${a.name}, intérêts ${model.year}`,
        read(drafts.credited[a.id]) === 0 ? undefined : drafts.credited[a.id],
        interestLine?.computed,
        n => `Pécule en calcule ${formatEUR(n)}.`,
      ),
    ];
  });

/** Montants que ces mouvements peuvent expliquer : chacun d'eux, et leur cumul au fil des jours. */
const explainable = (moves: AccountMovement[]): number[] => {
  let total = 0;
  return moves.flatMap(m => {
    total = round2(total + signedAmount(m));
    return [signedAmount(m), total];
  });
};

/** « Virement » (+300,00 €, le 2 janvier) et « Prime » (+200,00 €, le 3 janvier) sont déjà notés : trois au plus, puis le nombre des autres. */
const alreadyNoted = (moves: AccountMovement[]): string => {
  const others = moves.length - 3;
  const texts = moves.slice(0, 3).map(m => `« ${m.label} » (${formatSignedEUR(signedAmount(m), 2)}, le ${dayOf(m)})`);
  if (others > 0) texts.push(others > 1 ? `${others} autres mouvements` : '1 autre mouvement');
  return `${listFr(texts)} ${moves.length > 1 ? 'sont déjà notés' : 'est déjà noté'}`;
};

interface Doubt {
  title: string;
  text: string;
}

/**
 * Ce qui mérite une question avant d'enregistrer un compte, en plus des montants invraisemblables. Chaque
 * doute est indépendant : aucun n'en cache un autre.
 * - Intérêts comptés comme de l'argent mis de côté (« Déjà enregistrés » ou « 0 € crédité », et une hausse
 *   qui peut les contenir), ou mouvement que la coche générale fait passer en intérêts.
 * - Intérêts saisis, alors qu'un mouvement déjà noté leur ressemble.
 * - Retrait (baisse, pour un placement) que la saisie suppose sans le dire : les intérêts ne tiennent
 *   pas dans le solde tapé.
 * - Mouvements notés depuis le 31 décembre, que le solde tapé contient peut-être déjà. Pécule ne devine
 *   pas lesquels : il dit le solde d'aujourd'hui qui en résulte, que l'utilisateur compare à celui de sa
 *   banque. Un écart dans la marge du calcul des intérêts ne compte que si ces mouvements sont aussi petits.
 * - Versements du relevé plus élevés, sur un compte ajouté à Pécule en cours d'année.
 */
const accountDoubts = (model: ClosingSheetModel, a: SavingsAccount, drafts: ClosingDrafts): Doubt[] => {
  const line = valueLineOf(model, a.id);
  const plan = planOf(model, a.id, drafts);
  if (!line || plan.error) return [];
  const interestLine = model.interest.find(l => l.accountId === a.id);
  const { delta, missing, noted, flow, confirm, gap, start, known } = plan;
  const { year } = model;
  const tracked = tracksDeposits(a.type);
  const added = plan.entered ? (plan.interest ?? 0) : 0;
  const doubts: Doubt[] = [];
  const add = (title: string, text: string) => {
    doubts.push({ title, text: `${a.name} : ${text}` });
  };
  /** Mouvement cité comme étant peut-être ces intérêts : il n'est pas compté une seconde fois plus bas. */
  let cited: AccountMovement | null = null;

  if (
    interestLine &&
    !noted &&
    added < EPS &&
    (interestLine.none || (interestLine.byHand && !carriedAtYearEnd(model, interestLine))) &&
    coversInterest(gap ?? 0, interestLine.computed)
  ) {
    const near = (m: AccountMovement) => Math.abs(m.amount - interestLine.computed);
    cited =
      interestLine.candidates
        .filter(m => !isBalanceReading(m) && couldBeInterest(m.amount, interestLine.computed))
        .sort((x, y) => near(x) - near(y))[0] ?? null;
    const rise = `La hausse de ${formatEUR(gap ?? 0, 2)} sera comptée comme de l'argent mis de côté.`;
    if (interestLine.none)
      add(
        'Des intérêts crédités ?',
        `vous avez répondu que la banque n'a rien crédité. ${rise} Si elle comprend des intérêts, touchez « Corriger » à l'étape des intérêts, puis tapez ce que la banque a crédité.`,
      );
    else
      add(
        'Intérêts déjà enregistrés ?',
        `« Déjà enregistrés » est coché, mais Pécule ne reconnaît ces intérêts dans aucun mouvement. ${rise} ${
          cited
            ? `Si ${quoted(cited)}, noté le ${dayOf(cited)}, est ces intérêts, décochez « Déjà enregistrés », tapez ce montant dans « Crédité », puis cochez « Ce sont ces intérêts ».`
            : 'Si elle comprend les intérêts, décochez « Déjà enregistrés », puis tapez ce que la banque a crédité.'
        }`,
      );
  }
  if (noted && interestLine?.byHand && confirm && drafts.claims[a.id] !== noted.id) {
    add(
      'Ce sont les intérêts ?',
      `${quoted(noted)}, noté le ${dayOf(noted)}, sera rangé dans les intérêts ${year}, parce que « Déjà enregistrés » est coché. Si c'est un versement, décochez « Déjà enregistrés », puis tapez ce que la banque a crédité.`,
    );
  }
  if (interestLine && !noted && added >= EPS) {
    cited = likelyNoted(model, interestLine, drafts);
    if (cited)
      add(
        'Déjà noté ?',
        `${quoted(cited)}, est déjà noté le ${dayOf(cited)}. Si c'est ce que la banque a crédité, cochez « Ce sont ces intérêts » à l'étape des intérêts : sans cela, le même argent compte deux fois.`,
      );
  }

  const since = line.later.filter(m => m.id !== noted?.id && m.id !== cited?.id);
  // Solde relu depuis : ce qui a été noté après cette lecture n'y était pas.
  const before = line.reread ? since.filter(m => m.date <= (line.reread?.date ?? '')) : since;
  // Intérêts déjà dans le solde du 31 décembre, sous le nom cité : ils ne manquent pas.
  const inBalance = cited?.date === `${year}-12-31` ? cited.amount : 0;
  const margin = known >= EPS ? interestMargin(known) : EPS;
  const short = round2(missing - inBalance);
  // Un retrait déjà noté depuis explique l'écart : il est cité plus bas.
  const explained = explainable(before).some(n => Math.abs(n + short) <= margin);
  if (short >= (inBalance ? margin : EPS) && !explained) {
    add(
      `${tracked ? 'Une baisse' : 'Un retrait'} de ${formatEUR(short, 2)} ?`,
      `avec ${formatEUR(known, 2)} d'intérêts, Pécule attendait ${formatEUR(round2(start + (gap ?? 0) + short), 2)} au 31 décembre. L'écart de ${formatEUR(short, 2)} sera noté comme ${tracked ? 'une baisse de valeur' : 'un retrait'}. ${
        added >= EPS && gap !== undefined && gap >= EPS
          ? `Si la banque a crédité ${formatEUR(gap, 2)}, corrigez plutôt le montant des intérêts.`
          : 'Si votre relevé ne comprend pas encore les intérêts, ajoutez-les au solde saisi.'
      }`,
    );
  }

  // Intérêts seulement calculés : c'est au calcul que la hausse se compare, pas à ce qu'on en a retenu.
  const guessed = !!interestLine && added >= EPS && gap !== undefined && read(drafts.credited[a.id]) === undefined;
  const other = round2((guessed ? delta - interestLine.computed : delta - added) + inBalance);
  const slack = gap === undefined ? EPS : margin;
  // Tapé, un solde plus proche de celui d'aujourd'hui que de celui du 31 décembre contient aussi ce qui a
  // été noté après la relecture.
  const asToday = gap !== undefined && Math.abs(start + gap - line.today) < Math.abs(gap);
  const seen = asToday ? since : before;
  const repeats =
    seen.length > 0 &&
    Math.abs(other) >= EPS &&
    (Math.abs(other) > slack ||
      explainable(seen).some(n => Math.abs(n) >= EPS && Math.abs(n) <= Math.abs(other) + slack));
  const inDeposits =
    flow >= EPS ? since.filter(m => m.type === 'IN' && isDepositFlow(m) && m.amount <= flow + EPS) : [];
  if (repeats || inDeposits.length > 0) {
    const moves = repeats ? seen : inDeposits;
    const those = moves.length > 1 ? 'ces mouvements' : 'ce mouvement';
    const value = tracked ? 'valeur' : 'solde';
    const after = round2(line.today + delta);
    const said = [`${alreadyNoted(moves)}.`];
    if (repeats && line.reread) {
      said.push(
        `${tracked ? 'La valeur saisie est-elle' : 'Le solde saisi est-il'} bien ${tracked ? 'celle' : 'celui'} du 31 décembre, avant ${those} ? Sinon, ${formatEUR(Math.abs(other), 2)} seront comptés à tort en ${year}.`,
      );
    } else if (repeats) {
      said.push(
        `Avec votre saisie, le compte ${Math.abs(delta) < EPS ? `restera à ${formatEUR(after, 2)}` : `passera de ${formatEUR(line.today, 2)} à ${formatEUR(after, 2)}`}. ${
          tracked ? "Est-ce à peu près sa valeur d'aujourd'hui" : "Est-ce le solde que votre banque affiche aujourd'hui"
        } ? Sinon, le même argent compte deux fois : ${
          gap === undefined
            ? 'corrigez les versements saisis'
            : `tapez ${tracked ? 'la valeur' : 'le solde'} d'avant ${those}`
        }.`,
      );
    }
    if (inDeposits.length > 0)
      said.push(
        `Cet enregistrement ajoute encore ${formatEUR(flow, 2)} à vos versements : si c'est le même argent, retirez-le des versements saisis.`,
      );
    add(
      !repeats
        ? 'Déjà noté ?'
        : line.reread
          ? `${value === 'valeur' ? 'Valeur' : 'Solde'} du 31 décembre ?`
          : `${formatEUR(after, 2)} aujourd'hui ?`,
      said.join(' '),
    );
  }

  // Marqués « Pas de l'épargne », ils ne sont pas dans le champ, mais déjà dans les versements cumulés.
  const aside =
    flow < EPS
      ? []
      : a.movements.filter(
          m =>
            m.kind === 'adjustment' &&
            (!m.tag || m.tag === 'deposit') &&
            m.date.startsWith(`${year}-`) &&
            !isBalanceReading(m) &&
            !isInitialBalance(m) &&
            !isInterestMovement(m) &&
            m.amount <= flow + EPS,
        );
  if (aside.length > 0) {
    add(
      'Déjà noté ?',
      `${alreadyNoted(aside)}, hors épargne. Cet enregistrement ajoute encore ${formatEUR(flow, 2)} à vos versements : si c'est le même argent, laissez ${formatEUR(line.depositsOfYear ?? 0, 2)}.`,
    );
  }
  if (flow >= EPS && line.depositsSince) {
    add(
      "Versés avant l'ajout du compte ?",
      `Pécule ne connaît que les versements notés depuis l'ajout du compte, le ${frenchDay(parseISODate(line.depositsSince))}. Cet enregistrement en ajoute ${formatEUR(flow, 2)}, comptés comme de l'argent mis de côté. S'ils étaient déjà dans le solde de départ, laissez ${formatEUR(line.depositsOfYear ?? 0, 2)}.`,
    );
  }
  return doubts;
};

/** La question à poser avant d'enregistrer (titre, texte, réponses), ou `null`. */
export const closingQuestion = (
  model: ClosingSheetModel,
  accounts: SavingsAccount[],
  drafts: ClosingDrafts,
): ReturnType<typeof oddAmountsQuestion> | null =>
  withClearAmounts(() => {
    const odd = closingOddAmounts(model, accounts, drafts);
    const doubts = accounts.flatMap(a => accountDoubts(model, a, drafts));
    if (odd.length === 0 && doubts.length === 0) return null;
    const question = oddAmountsQuestion(odd);
    if (doubts.length === 0) return question;
    return {
      ...question,
      title:
        doubts.length === 1 && odd.length === 0
          ? must(doubts[0], 'le doute à afficher').title
          : "À vérifier avant d'enregistrer",
      message: [...doubts.map(d => d.text), ...(odd.length > 0 ? [question.message] : [])].join('\n\n'),
    };
  });

/** Montant prérempli dans un champ (« 168,4 » → « 168,40 »). */
export const creditedText = (n: number): string => n.toFixed(2).replace('.', ',');

/** Objectif saisi : montant arrondi à l'euro, `null` (effacé) si vide ou nul, `undefined` si illisible. */
export const readGoal = (text: string): number | null | undefined => {
  const v = read(text);
  if (v === undefined) return null;
  if (v === null) return undefined;
  return v >= 1 ? Math.round(v) : null;
};

/**
 * Étape saisie dans la feuille et complète à l'écran, avant même « Enregistrer » : chaque ligne
 * est déjà faite (enregistrée) ou a reçu une saisie que l'enregistrement accepte (un montant tapé,
 * « Inchangé », les intérêts crédités, le taux servi). Sert au compteur d'étapes de la feuille ;
 * l'étape n'est « faite » pour de bon (repliée, dans la liste de l'Accueil) qu'une fois enregistrée.
 */
export const stepFilledOnScreen = (model: ClosingSheetModel, stepId: string, drafts: ClosingDrafts): boolean => {
  const valueOk = (l: ClosingValueLine) => {
    const p = planOf(model, l.accountId, drafts);
    return !p.error && (l.done || p.confirm);
  };
  switch (stepId) {
    case 'balances':
      return model.balances.every(valueOk);
    case 'interest':
      return model.interest.every(l => {
        if (l.done) return true;
        const p = planOf(model, l.accountId, drafts);
        return !p.error && (p.entered || !!p.noted);
      });
    case 'statements':
      return model.statements.every(
        l => valueOk(l) && (!l.rate || l.rate.done || typeof readRate(drafts.rates[l.accountId]) === 'number'),
      );
    default:
      return false;
  }
};

/**
 * L'étape contient une saisie pas encore enregistrée : elle reste ouverte, même déjà faite. Rien
 * d'invisible ne doit partir à l'enregistrement, ni le bloquer.
 */
export const stepHasDraft = (model: ClosingSheetModel, stepId: string, drafts: ClosingDrafts): boolean => {
  const has = (texts: Record<string, string>, lines: { accountId: string }[]) =>
    lines.some(l => texts[l.accountId] !== undefined);
  const confirmed = (lines: ClosingValueLine[]) => lines.some(l => isUnchanged(l, drafts));
  switch (stepId) {
    case 'balances':
      return confirmed(model.balances) || has(drafts.values, model.balances);
    case 'interest':
      return (
        has(
          drafts.credited,
          model.interest.filter(l => !l.done || l.byHand),
        ) ||
        has(
          drafts.claims,
          model.interest.filter(l => !l.done),
        )
      );
    case 'statements':
      return (
        confirmed(model.statements) ||
        has(drafts.values, model.statements) ||
        has(drafts.deposits, model.statements) ||
        has(
          drafts.rates,
          model.statements.filter(l => l.rate && !l.rate.done),
        )
      );
    default:
      return false;
  }
};
