// Calcul témoin indépendant (lot 5.2) : écrit à part en centimes entiers, sans réutiliser les calculs de l'app.
// Relit uniquement les mouvements et métadonnées du document.
import {
  AccountType,
  type AccountMovement,
  type GlobalAppData,
  type PayRecord,
  type PayslipRecord,
  type SavingsAccount,
} from '../../types';
import { type Cents, ZERO, fromCents, plus, signedCents } from '../../lib/cents';
import {
  MS_PER_DAY,
  addDays,
  formatISODay,
  isDayShaped,
  isOldISODay,
  localMonthKey,
  parisDayOf,
  parseISODate,
  shiftMonth,
} from '../../lib/dates';
import { must } from '../../lib/must';

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const CUTOFF_DAY = 15;
const DEFAULT_WINDOW_DAYS = 30;
const PAYSLIP_MARGIN_DAYS = 7;

/** Comptes exclus des flux d'épargne (« mis de côté ») : courant, immobilier, argent à récupérer. */
export const isWitnessSavingsAccount = (type: AccountType | undefined): boolean =>
  type !== AccountType.COMPTE_COURANT && type !== AccountType.IMMOBILIER && type !== AccountType.A_RECUPERER;

/** Solde d'ouverture de votre part (CLAUDE.md § 4 : marqué initial). */
export const isWitnessInitial = (m: AccountMovement): boolean =>
  m.kind !== 'parental' && (m.tag === 'initial' || (!m.tag && m.label === 'Solde initial'));

/** Solde d'ouverture, part des parents comprise. */
export const isWitnessStarting = (m: AccountMovement): boolean => isWitnessInitial(m) || m.tag === 'initial';

/** Flux d'épargne réel (CLAUDE.md § 4 : pas de kind, hors solde d'ouverture, depuis trackingStartDate). */
export const isWitnessSavingsFlow = (m: AccountMovement, trackingStartISO?: string): boolean =>
  !m.kind && !isWitnessInitial(m) && (!trackingStartISO || m.date >= trackingStartISO);

/** Tous les comptes du document, comptes supprimés compris. */
export const witnessAllAccounts = (
  doc: Pick<GlobalAppData, 'accounts' | 'closedAccounts'>,
): readonly SavingsAccount[] => [...doc.accounts, ...(doc.closedAccounts ?? [])];

const validOpening = (a: Pick<SavingsAccount, 'openingDate'>): string | undefined =>
  a.openingDate && isOldISODay(a.openingDate) ? a.openingDate : undefined;

/** Date à partir de laquelle un mouvement compte dans un solde passé. */
const effectiveMoveDate = (a: Pick<SavingsAccount, 'openingDate' | 'movements'>, m: AccountMovement): string => {
  if (!isWitnessStarting(m)) return m.date;
  const start = validOpening(a) ?? m.date;
  return a.movements.reduce((earliest, x) => (x.date < earliest ? x.date : earliest), start);
};

/** Premier jour d'existence connu d'un compte ayant une date d'ouverture valide. */
const knownAccountStart = (a: Pick<SavingsAccount, 'openingDate' | 'movements'>): string | undefined => {
  const opened = validOpening(a);
  if (!opened) return undefined;
  return a.movements.reduce((earliest, m) => (m.date < earliest ? m.date : earliest), opened);
};

export interface WitnessBalance {
  own: Cents;
  parental: Cents;
  total: Cents;
}

/**
 * Solde d'un compte à la fin du jour `asOf`, recalculé en centimes en relisant uniquement ses mouvements.
 * `ignoreFutureOpening` : sur l'Accueil (`currentBalance`), une ouverture future erronée n'annule pas le solde.
 */
export const witnessAccountAt = (
  account: Pick<SavingsAccount, 'openingDate' | 'movements'>,
  asOf: string,
  opts: { ignoreFutureOpening?: boolean } = {},
): WitnessBalance => {
  if (!opts.ignoreFutureOpening) {
    const start = knownAccountStart(account);
    if (start && start > asOf) return { own: ZERO, parental: ZERO, total: ZERO };
  }
  let own = ZERO;
  let parental = ZERO;
  for (const m of account.movements) {
    if (effectiveMoveDate(account, m) > asOf) continue;
    const flow = signedCents(m);
    if (m.kind === 'parental') parental = plus(parental, flow);
    else own = plus(own, flow);
  }
  return { own, parental, total: plus(own, parental) };
};

export interface WitnessBalances {
  byAccount: Map<string, WitnessBalance>;
  own: Cents;
  parental: Cents;
  total: Cents;
}

/** Soldes de tous les comptes fournis à la fin du jour `asOf`, en centimes. */
export const witnessBalancesAt = (
  accounts: readonly SavingsAccount[],
  asOf: string,
  opts: { ignoreFutureOpening?: boolean } = {},
): WitnessBalances => {
  const byAccount = new Map<string, WitnessBalance>();
  let own = ZERO;
  let parental = ZERO;
  for (const a of accounts) {
    const b = witnessAccountAt(a, asOf, opts);
    byAccount.set(a.id, b);
    own = plus(own, b.own);
    parental = plus(parental, b.parental);
  }
  return { byAccount, own, parental, total: plus(own, parental) };
};

/** Variation de votre part sur `(fromExclusive, toInclusive]`, hors soldes initiaux. */
export const witnessOwnedChange = (
  accounts: readonly Pick<SavingsAccount, 'movements'>[],
  fromExclusive: string,
  toInclusive: string,
): Cents => {
  let delta = ZERO;
  for (const a of accounts) {
    for (const m of a.movements) {
      if (m.kind === 'parental' || isWitnessInitial(m)) continue;
      if (m.date > fromExclusive && m.date <= toInclusive) delta = plus(delta, signedCents(m));
    }
  }
  return delta;
};

export interface WitnessPeriodBreakdown {
  /** Épargne nette (versements − retraits sur comptes d'épargne ; virements internes s'annulent). */
  netSavings: Cents;
  /** Intérêts et corrections de solde (`kind: 'adjustment'`, hors `tag: 'kept'`). */
  adjustments: Cents;
  /** Intérêts explicitement marqués (`tag: 'interest'`). */
  recordedInterests: Cents;
  /** Variations de cours / plus-values (`kind: 'valuation'`). */
  valuations: Cents;
  /** Mouvements de la part des parents (`kind: 'parental'`, hors `tag: 'kept'`). */
  parental: Cents;
}

/** Ventilation en centimes des mouvements sur une plage civile `[fromInclusive, toInclusive]`. */
export const witnessCivilPeriod = (
  accounts: readonly Pick<SavingsAccount, 'type' | 'movements'>[],
  fromInclusive: string,
  toInclusive: string,
  trackingStartISO?: string,
): WitnessPeriodBreakdown => {
  let netSavings = ZERO;
  let adjustments = ZERO;
  let recordedInterests = ZERO;
  let valuations = ZERO;
  let parental = ZERO;
  for (const a of accounts) {
    const savingsAcc = isWitnessSavingsAccount(a.type);
    for (const m of a.movements) {
      if (m.date < fromInclusive || m.date > toInclusive) continue;
      const flow = signedCents(m);
      if (m.kind === 'parental') {
        if (m.tag !== 'kept') parental = plus(parental, flow);
      } else if (m.kind === 'adjustment') {
        if (m.tag !== 'kept') adjustments = plus(adjustments, flow);
        if (m.tag === 'interest') recordedInterests = plus(recordedInterests, flow);
      } else if (m.kind === 'valuation') {
        valuations = plus(valuations, flow);
      } else if (savingsAcc && isWitnessSavingsFlow(m, trackingStartISO)) {
        netSavings = plus(netSavings, flow);
      }
    }
  }
  return { netSavings, adjustments, recordedInterests, valuations, parental };
};

// ---------- Calendrier des mois d'épargne (écrit à part) ----------

const validPayday = (day: number | undefined): number | undefined =>
  typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 31 ? day : undefined;

const easterISO = (year: number): string => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return formatISODay(new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1));
};

const TARGET_CLOSED_MMDD = new Set(['01-01', '05-01', '12-25', '12-26']);

const isTargetOpenDay = (iso: string): boolean => {
  const d = parseISODate(iso);
  const dow = d.getDay();
  if (dow === 0 || dow === 6 || TARGET_CLOSED_MMDD.has(iso.slice(5))) return false;
  const easter = easterISO(d.getFullYear());
  return iso !== addDays(easter, -2) && iso !== addDays(easter, 1);
};

const usualPayDayISO = (paydayDay: number | undefined, payMonth: string): string => {
  const [y = 2000, m = 1] = payMonth.split('-').map(Number);
  const day = validPayday(paydayDay);
  const last = new Date(y, m, 0).getDate();
  return formatISODay(new Date(y, m - 1, day ? Math.min(day, last) : 1));
};

const expectedPayISO = (paydayDay: number | undefined, payMonth: string): string => {
  const usual = usualPayDayISO(paydayDay, payMonth);
  if (validPayday(paydayDay) === undefined) return usual;
  let cur = usual;
  while (!isTargetOpenDay(cur)) cur = addDays(cur, -1);
  return cur;
};

const ruleOf15Month = (iso: string): string => {
  const [y = 2000, m = 1, d = 1] = iso.split('-').map(Number);
  return localMonthKey(new Date(y, m - 1 + (d >= CUTOFF_DAY ? 1 : 0), 1));
};

/** Mois d'épargne d'une paie déclarée (`savingsMonth` explicite, sinon règle du 15 sur `receivedOn`). */
export const witnessPaySavingsMonth = (p: Pick<PayRecord, 'receivedOn' | 'savingsMonth'>): string =>
  typeof p.savingsMonth === 'string' && MONTH_KEY_RE.test(p.savingsMonth)
    ? p.savingsMonth
    : ruleOf15Month(p.receivedOn);

const expectedStartForMonth = (
  payMonth: string,
  paydayDay: number | undefined,
  payslips: readonly Pick<PayslipRecord, 'addedAt' | 'extracted'>[],
): { start: string; byPay: boolean } => {
  const expected = expectedPayISO(paydayDay, payMonth);
  const slipDays = payslips
    .filter(p => p.extracted?.period === payMonth && p.addedAt)
    .map(p => parisDayOf(p.addedAt))
    .filter((d): d is string => {
      if (d === undefined) return false;
      const diff = Math.round((parseISODate(d).getTime() - parseISODate(expected).getTime()) / MS_PER_DAY);
      return Math.abs(diff) <= PAYSLIP_MARGIN_DAYS;
    })
    .sort();
  const firstSlip = slipDays[0];
  if (firstSlip) return { start: firstSlip, byPay: true };
  return { start: expected, byPay: validPayday(paydayDay) !== undefined };
};

export interface WitnessSavingsWindow {
  key: string;
  payMonth: string;
  start: string;
  end: string;
  declared: boolean;
  byPay: boolean;
  tracked: boolean;
  saved: Cents;
}

/**
 * Les `count` dernières fenêtres de mois d'épargne ouvertes à `today`, avec leur montant épargné en centimes.
 * Un mouvement portant un `payId` connu dans `pays` va dans le `savingsMonth` de cette paie ; les autres vont
 * dans la fenêtre `[start, end)` contenant `m.date` (toujours plafonné à `m.date <= today`).
 */
export const witnessSavingsWindows = (
  opts: {
    accounts: readonly Pick<SavingsAccount, 'type' | 'movements'>[];
    today: string;
    paydayDay?: number;
    payslips?: readonly Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
    pays?: readonly Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth' | 'kind'>[];
    trackingStartISO?: string;
  },
  count = 12,
): WitnessSavingsWindow[] => {
  const t = parseISODate(opts.today);
  const slips = opts.payslips ?? [];
  const pays = opts.pays ?? [];

  type Anchor = { key: string; payMonth: string; start: string; declared: boolean; byPay: boolean };
  const anchors = new Map<string, Anchor>();
  for (let k = count + 1; k >= -1; k--) {
    const payMonth = localMonthKey(new Date(t.getFullYear(), t.getMonth() - k, 1));
    const key = ruleOf15Month(usualPayDayISO(opts.paydayDay, payMonth));
    const { start, byPay } = expectedStartForMonth(payMonth, opts.paydayDay, slips);
    anchors.set(key, { key, payMonth, start, declared: false, byPay });
  }

  const declaredPays = pays
    .filter(p => p.kind !== 'extra' && isDayShaped(p.receivedOn))
    .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.id.localeCompare(b.id));
  for (const p of declaredPays) {
    const key = witnessPaySavingsMonth(p);
    const prev = anchors.get(key);
    if (prev?.declared) continue;
    anchors.set(key, {
      key,
      payMonth: prev?.payMonth ?? p.receivedOn.slice(0, 7),
      start: p.receivedOn,
      declared: true,
      byPay: true,
    });
  }

  const all = [...anchors.values()].sort((a, b) => a.key.localeCompare(b.key));
  const opened = all.filter(a => a.start <= opts.today);

  const payMonthsById = new Map<string, string>();
  for (const p of pays) {
    if (typeof p.id === 'string' && isDayShaped(p.receivedOn)) payMonthsById.set(p.id, witnessPaySavingsMonth(p));
  }

  const savingsAccounts = opts.accounts.filter(a => isWitnessSavingsAccount(a.type));
  const flowDates = savingsAccounts
    .flatMap(a => a.movements.filter(m => isWitnessSavingsFlow(m, opts.trackingStartISO)).map(m => m.date))
    .sort();
  const firstFlow = flowDates[0];
  const trackedFrom = [firstFlow, opts.trackingStartISO]
    .filter((d): d is string => !!d)
    .sort()
    .pop();
  const firstPayKey = savingsAccounts
    .flatMap(a =>
      a.movements.flatMap(m => {
        if (!m.payId || !isWitnessSavingsFlow(m, opts.trackingStartISO)) return [];
        const k = payMonthsById.get(m.payId);
        return k ? [k] : [];
      }),
    )
    .sort()[0];

  const hasAttribution = pays.length > 0;
  const built = opened
    .map((a, i): Omit<WitnessSavingsWindow, 'saved'> => {
      const next = opened[i + 1] ?? all.find(x => x.key > a.key && x.start > a.start);
      const end = next ? (next.start > a.start ? next.start : a.start) : addDays(a.start, DEFAULT_WINDOW_DAYS);
      const tracked =
        (trackedFrom !== undefined && end > trackedFrom) || (firstPayKey !== undefined && a.key >= firstPayKey);
      return { ...a, end, tracked };
    })
    .slice(-count);

  const sums = built.map(() => ZERO);
  const indexByKey = new Map<string, number>();
  let monotonic = true;
  built.forEach((w, idx) => {
    indexByKey.set(w.key, idx);
    if (idx > 0 && w.start < must(built[idx - 1], 'fenêtre précédente').end) monotonic = false;
  });

  const findByDate = (iso: string): number => {
    let lo = 0;
    let hi = built.length - 1;
    let candidate = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (must(built[mid], 'fenêtre').start <= iso) {
        candidate = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return candidate >= 0 && iso < must(built[candidate], 'fenêtre').end ? candidate : -1;
  };

  for (const acc of savingsAccounts) {
    for (const m of acc.movements) {
      if (!isWitnessSavingsFlow(m, opts.trackingStartISO) || m.date > opts.today) continue;
      const flow = signedCents(m);
      const attributed = hasAttribution && m.payId ? payMonthsById.get(m.payId) : undefined;
      if (attributed !== undefined) {
        const idx = indexByKey.get(attributed);
        if (idx !== undefined) sums[idx] = plus(must(sums[idx], 'somme'), flow);
      } else if (monotonic) {
        const idx = findByDate(m.date);
        if (idx >= 0) sums[idx] = plus(must(sums[idx], 'somme'), flow);
      } else {
        built.forEach((w, idx) => {
          if (m.date >= w.start && m.date < w.end) sums[idx] = plus(must(sums[idx], 'somme'), flow);
        });
      }
    }
  }

  return built.map((w, idx) => ({ ...w, saved: must(sums[idx], 'somme fenêtre') }));
};

/** Fenêtres suivies d'une plage `[fromKey, toKey]` ('AAAA-MM' inclus) ouvertes à `today`. */
export const witnessSavingsByMonthRange = (opts: {
  accounts: readonly Pick<SavingsAccount, 'type' | 'movements'>[];
  today: string;
  paydayDay?: number;
  payslips?: readonly Pick<PayslipRecord, 'addedAt' | 'extracted'>[];
  pays?: readonly Pick<PayRecord, 'id' | 'receivedOn' | 'savingsMonth' | 'kind'>[];
  trackingStartISO?: string;
  fromKey: string;
  toKey: string;
}): WitnessSavingsWindow[] => {
  const [fy = 2000, fm = 1] = opts.fromKey.split('-').map(Number);
  const [ty = 2000, tm = 1] = opts.today.split('-').map(Number);
  const count = Math.min(600, Math.max(1, (ty - fy) * 12 + (tm - fm) + 2));
  return witnessSavingsWindows(opts, count).filter(w => w.key >= opts.fromKey && w.key <= opts.toKey && w.tracked);
};

/** Épargne nette et détail mensuel d'une année `year` arrêtée à `today`, par mois d'épargne. */
export const witnessYearSavings = (
  doc: GlobalAppData,
  year: number,
  today: string,
): {
  complete: boolean;
  saved: Cents;
  months: { key: string; month: number; saved: Cents }[];
  best: { month: number; saved: Cents } | undefined;
  netStart: Cents;
  netEnd: Cents;
  civil: WitnessPeriodBreakdown;
} => {
  const allAccounts = witnessAllAccounts(doc);
  const complete = today >= `${year + 1}-01-01`;
  const windows = witnessSavingsByMonthRange({
    accounts: allAccounts,
    today,
    paydayDay: doc.config.paydayDay,
    payslips: doc.payslips,
    pays: doc.pays,
    trackingStartISO: doc.config.trackingStartDate,
    fromKey: `${year}-01`,
    toKey: `${year}-12`,
  });
  let saved = ZERO;
  const months = windows.map(w => {
    saved = plus(saved, w.saved);
    return { key: w.key, month: Number(w.key.slice(5, 7)) - 1, saved: w.saved };
  });
  const sorted = [...months].sort((a, b) => (b.saved > a.saved ? 1 : b.saved < a.saved ? -1 : 0));
  const endISO = complete ? `${year}-12-31` : today;
  const netStart = witnessBalancesAt(allAccounts, `${year - 1}-12-31`).own;
  const netEnd = witnessBalancesAt(allAccounts, endISO).own;
  const civil = witnessCivilPeriod(allAccounts, `${year}-01-01`, endISO, doc.config.trackingStartDate);
  return {
    complete,
    saved,
    months,
    best: months.length > 0 ? must(sorted[0], 'meilleur mois') : undefined,
    netStart,
    netEnd,
    civil,
  };
};

/** Taux en vigueur un jour : une ligne d'historique garde l'ANCIEN taux, valable jusqu'à sa date (exclue). */
const witnessRateOn = (a: Pick<SavingsAccount, 'interestRate' | 'rateHistory'>, iso: string): number => {
  const next = [...(a.rateHistory ?? [])].sort((x, y) => x.date.localeCompare(y.date)).find(h => h.date > iso);
  return next ? next.rate : (a.interestRate ?? 0);
};

/**
 * Intérêts bruts acquis du 1er janvier `year` à la veille de `asOf`, en euros, non arrondis.
 * Quinzaines (`byFortnight`) : un versement rapporte à partir du 1er ou du 16 qui le suit, un retrait cesse de
 * rapporter au début de sa quinzaine ; seules les quinzaines finies comptent, chacune pour 1/24 du taux annuel.
 * Sinon, jour par jour : solde de fin de journée × taux du jour / 365.
 */
export const witnessAccruedInterest = (
  account: Pick<SavingsAccount, 'movements' | 'interestRate' | 'rateHistory'>,
  year: number,
  asOf: string,
  byFortnight: boolean,
): number => {
  const nextYear = `${year + 1}-01-01`;
  const limit = asOf < nextYear ? asOf : nextYear;
  const steps: { iso: string; end: string }[] = [];
  if (byFortnight) {
    const starts = Array.from({ length: 24 }, (_, i) =>
      formatISODay(new Date(year, Math.floor(i / 2), i % 2 === 0 ? 1 : 16)),
    );
    starts.forEach((iso, i) => steps.push({ iso, end: starts[i + 1] ?? nextYear }));
  } else for (let d = `${year}-01-01`; d < nextYear; d = addDays(d, 1)) steps.push({ iso: d, end: addDays(d, 1) });

  const countsOn = (m: AccountMovement): string => {
    if (!byFortnight) return m.date;
    const secondHalf = m.date.slice(8) >= '16';
    const month = m.date.slice(0, 7);
    if (m.type === 'OUT') return `${month}-${secondHalf ? '16' : '01'}`;
    return secondHalf ? `${shiftMonth(month, 1)}-01` : `${month}-16`;
  };
  const changes = account.movements
    .map(m => ({ on: countsOn(m), flow: signedCents(m) }))
    .sort((a, b) => a.on.localeCompare(b.on));
  let balance = ZERO;
  let next = 0;
  let interest = 0;
  for (const { iso, end } of steps) {
    for (let c = changes[next]; c && c.on <= iso; c = changes[++next]) balance = plus(balance, c.flow);
    if (end > limit) break;
    if (balance > ZERO) interest += (fromCents(balance) * witnessRateOn(account, iso)) / 100 / (byFortnight ? 24 : 365);
  }
  return interest;
};
