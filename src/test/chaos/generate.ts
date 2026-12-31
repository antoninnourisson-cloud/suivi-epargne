// Générateur de données extrêmes (lot 5.1) : un document de plus de huit ans, piégé, entièrement inventé.
// Fonction pure, hasard à graine : même graine, même document. Jamais importé hors des tests.
import {
  AccountType,
  type AccountMovement,
  type GlobalAppData,
  type PayRecord,
  type PortfolioSnapshot,
  type SavingsAccount,
} from '../../types';
import { type Cents, ZERO, fromCents, minus, plus, smallest, toCents } from '../../lib/cents';
import { addDays, formatISODay, parseISODate, shiftMonth } from '../../lib/dates';
import { expectedPayDate, savingsMonthOfPay } from '../../lib/payCalendar';
import { APP_SCHEMA_VERSION } from '../../lib/schema';
import { must } from '../../lib/must';

export const CHAOS_START = '2019-01-01';
export const CHAOS_END = '2028-02-29';
export const CHAOS_PAYDAY = 27;
/** Périodes sans aucun mouvement (bornes comprises). */
export const CHAOS_GAPS: readonly (readonly [string, string])[] = [
  ['2020-04-01', '2020-08-31'],
  ['2025-05-01', '2025-08-31'],
];
export const MAX_AMOUNT = 9_999_999.99;

// Adresses interdites : Google (Drive, connexion) et production.
const FORBIDDEN_HOSTS = ['googleapis.com', 'accounts.google.com', 'drive.google.com', 'pecule-app.com'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

/** Refuse un environnement qui pourrait atteindre de vraies données. */
export const assertIsolated = (env: Record<string, string | undefined>): void => {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const lower = value.toLowerCase();
    const host = FORBIDDEN_HOSTS.find(h => lower.includes(h));
    if (host) throw new Error(`Générateur refusé : ${key} contient une adresse interdite (${host}).`);
  }
  const backend = env.VITE_BACKEND_URL;
  if (backend === undefined || backend === '') return;
  let hostname: string;
  try {
    hostname = new URL(backend).hostname.toLowerCase();
  } catch (e) {
    throw new Error(`Générateur refusé : VITE_BACKEND_URL illisible (${backend}).`, { cause: e });
  }
  if (!LOCAL_HOSTS.includes(hostname))
    throw new Error(`Générateur refusé : VITE_BACKEND_URL doit désigner la machine locale, pas ${hostname}.`);
};

/** Hasard à graine (mulberry32). */
const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const LONG_BASE =
  "Régularisation trimestrielle des intérêts créditeurs après révision du taux réglementaire, conformément à l'avis reçu";
/** Libellés piégés, repris en boucle sur les dates piégées et parfois au hasard. */
export const TRAP_LABELS: readonly string[] = [
  `${LONG_BASE} — ${LONG_BASE}`,
  '🎉 Cadeau d’anniversaire 🎂💶',
  'تحويل إلى حساب التوفير',
  'העברה לחיסכון חודשי',
  'Virement « vacances » "été" \'2024\'',
  'Ligne 1\nLigne 2\r\nLigne 3',
  '=SOMME(A1:A9)',
  '+33 6 00 00 00 00',
  '-100 € remboursement',
  '@cmd|/C calc',
  'Épargne été : àéèùçœ ÂÊÎÔÛ',
];

interface AccountSpec {
  id: string;
  name: string;
  type: AccountType;
  parental: boolean;
  market: boolean;
}
const SPECS: readonly AccountSpec[] = [
  { id: 'c-courant', name: 'Compte courant', type: AccountType.COMPTE_COURANT, parental: false, market: false },
  { id: 'c-livret-a', name: 'Livret A', type: AccountType.LIVRET_A, parental: true, market: false },
  { id: 'c-ldds', name: 'LDDS', type: AccountType.LDDS, parental: false, market: false },
  { id: 'c-lep', name: 'LEP', type: AccountType.LEP, parental: false, market: false },
  { id: 'c-livret-banque', name: 'Livret bancaire', type: AccountType.LIVRET_BANCAIRE, parental: false, market: false },
  { id: 'c-cel', name: 'CEL', type: AccountType.CEL, parental: true, market: false },
  { id: 'c-pel', name: 'PEL', type: AccountType.PEL, parental: false, market: false },
  { id: 'c-terme', name: 'Compte à terme', type: AccountType.COMPTE_A_TERME, parental: false, market: false },
  { id: 'c-pea', name: 'PEA', type: AccountType.PEA, parental: true, market: true },
  { id: 'c-cto', name: 'Compte-titres', type: AccountType.CTO, parental: false, market: true },
  { id: 'c-av', name: 'Assurance vie', type: AccountType.ASSURANCE_VIE, parental: true, market: true },
  { id: 'c-crypto', name: 'Crypto', type: AccountType.CRYPTO, parental: false, market: true },
  { id: 'c-immo', name: 'Immobilier', type: AccountType.IMMOBILIER, parental: false, market: true },
  { id: 'c-autre', name: 'Autre', type: AccountType.AUTRE, parental: false, market: false },
];

interface Ledger {
  spec: AccountSpec;
  own: Cents;
  parental: Cents;
  deposits: Cents;
  movements: AccountMovement[];
}

/** Jour dans une période sans mouvement. */
export const inChaosGap = (iso: string): boolean => CHAOS_GAPS.some(([from, to]) => iso >= from && iso <= to);

/** Dernier dimanche d'un mois (changement d'heure : mars et octobre). */
export const lastSunday = (year: number, month: number): string => {
  const last = formatISODay(new Date(year, month, 0));
  let day = last;
  while (parseISODate(day).getDay() !== 0) day = addDays(day, -1);
  return day;
};

type ForcedEvent = { date: string; run: () => void };

export interface ChaosOptions {
  seed: number;
  movements?: number;
  env?: Record<string, string | undefined>;
}

export const generateChaos = ({ seed, movements = 25_000, env = {} }: ChaosOptions): GlobalAppData => {
  assertIsolated(env);
  const rng = mulberry32(seed);
  const int = (n: number): number => Math.floor(rng() * n);
  const pick = <T>(list: readonly T[]): T => must(list[int(list.length)], 'élément tiré au hasard');
  /** Montant au hasard, en centimes : souvent petit, parfois gros. */
  const randomCents = (): Cents => {
    const r = rng();
    const max = r < 0.7 ? 50_000 : r < 0.95 ? 500_000 : 5_000_000;
    return toCents((1 + int(max)) / 100);
  };
  const label = (plain: string): string => (rng() < 0.05 ? pick(TRAP_LABELS) : plain);

  const ledgers: Ledger[] = SPECS.map(spec => ({ spec, own: ZERO, parental: ZERO, deposits: ZERO, movements: [] }));
  const ledger = (id: string): Ledger =>
    must(
      ledgers.find(l => l.spec.id === id),
      `compte ${id}`,
    );
  const withParents = ledgers.filter(l => l.spec.parental);
  const markets = ledgers.filter(l => l.spec.market);
  const monthOwn = new Map<string, Cents>();
  const monthTotal = new Map<string, Cents>();
  let count = 0;
  let nextId = 0;
  const newId = (prefix: string): string => `${prefix}-${String(++nextId).padStart(6, '0')}`;

  const record = (
    l: Ledger,
    date: string,
    type: 'IN' | 'OUT',
    cents: Cents,
    text: string,
    extra: Partial<AccountMovement> = {},
  ): void => {
    const parentalPart = extra.kind === 'parental';
    const signed = type === 'IN' ? cents : minus(ZERO, cents);
    const month = date.slice(0, 7);
    monthTotal.set(month, plus(monthTotal.get(month) ?? ZERO, signed));
    if (parentalPart) l.parental = plus(l.parental, signed);
    else {
      l.own = plus(l.own, signed);
      monthOwn.set(month, plus(monthOwn.get(month) ?? ZERO, signed));
      if (type === 'IN' && !extra.kind) l.deposits = plus(l.deposits, cents);
    }
    l.movements.push({ id: newId('m'), date, amount: fromCents(cents), label: text, type, ...extra });
    count++;
  };
  /** Sortie limitée au solde de la part ; sans solde, une entrée à la place. */
  const takeOrGive = (l: Ledger, date: string, wanted: Cents, text: string, extra: Partial<AccountMovement> = {}) => {
    const balance = extra.kind === 'parental' ? l.parental : l.own;
    const amount = smallest(wanted, balance);
    if (amount > ZERO) record(l, date, 'OUT', amount, text, extra);
    else record(l, date, 'IN', wanted, text, extra);
  };
  const transfer = (from: Ledger, to: Ledger, date: string, wanted: Cents): boolean => {
    const amount = smallest(wanted, from.own);
    if (!(amount > ZERO)) return false;
    const linkId = newId('l');
    record(from, date, 'OUT', amount, label(`Virement vers ${to.spec.name}`), { linkId });
    record(to, date, 'IN', amount, label(`Virement de ${from.spec.name}`), { linkId });
    return true;
  };

  // Événements imposés (pièges, paies), joués dans l'ordre des dates avec le flux au hasard.
  const forced: ForcedEvent[] = [];
  const at = (date: string, run: () => void) => {
    if (!inChaosGap(date)) forced.push({ date, run });
  };
  // Départ : chaque compte reçoit de quoi bouger, la part des parents aussi.
  at(CHAOS_START, () => {
    for (const l of ledgers) {
      record(l, CHAOS_START, 'IN', toCents(1_000 + int(9_000) + 0.01), 'Solde de départ');
      if (l.spec.parental) record(l, CHAOS_START, 'IN', toCents(5_000.37), 'Part des parents', { kind: 'parental' });
    }
  });
  // Dates piégées : 29 février, 31 décembre, 1er janvier, changements d'heure.
  const trapDays: string[] = ['2020-02-29', '2024-02-29', '2028-02-29'];
  for (let y = 2019; y <= 2028; y++) {
    trapDays.push(`${y}-01-01`);
    if (y <= 2027) trapDays.push(`${y}-12-31`, lastSunday(y, 3), lastSunday(y, 10));
  }
  trapDays.forEach((day, i) => {
    at(day, () => {
      const text = must(TRAP_LABELS[i % TRAP_LABELS.length], 'libellé piégé');
      record(pick(ledgers), day, 'IN', toCents(12.35 + i), text);
      record(pick(ledgers), day, 'IN', toCents(0.03 + i), must(TRAP_LABELS[(i + 3) % TRAP_LABELS.length], 'libellé'));
    });
  });
  // Montants extrêmes : 0,01 € et 9 999 999,99 €.
  for (const day of ['2019-03-04', '2021-06-15', '2023-11-02', '2027-07-19'])
    at(day, () => record(pick(ledgers), day, 'IN', toCents(0.01), 'Arrondi'));
  for (const day of ['2019-05-06', '2022-09-12', '2026-01-20'])
    at(day, () => {
      const immo = ledger('c-immo');
      record(immo, day, 'IN', toCents(MAX_AMOUNT), 'Estimation du bien');
      record(immo, day, 'OUT', toCents(MAX_AMOUNT), 'Estimation annulée');
    });
  // Virements croisés : aller et retour entre les mêmes comptes, le même jour.
  for (const day of ['2019-02-11', '2020-11-23', '2022-03-08', '2024-06-17', '2027-10-05'])
    at(day, () => {
      const a = ledger('c-courant');
      const b = ledger('c-ldds');
      record(a, day, 'IN', toCents(800.01), 'Avance sur frais');
      transfer(a, b, day, toCents(300.33));
      transfer(b, a, day, toCents(120.07));
    });
  // Paies : le 27, avancée au dernier jour ouvré d'avant ; frais remboursés une fois sur quatre ;
  // un versement en plus le 10, certains mois.
  const pays: PayRecord[] = [];
  let payMonths = 0;
  for (let month = '2019-01'; month <= '2028-02'; month = shiftMonth(month, 1)) {
    const receivedOn = expectedPayDate(CHAOS_PAYDAY, month);
    const index = payMonths++;
    at(receivedOn, () => {
      const id = `paie-${month}`;
      const amount = toCents((180_000 + int(80_000)) / 100);
      const reimbursed = index % 4 === 1 ? toCents((1_001 + int(20_000)) / 100) : ZERO;
      const pay: PayRecord = {
        id,
        receivedOn,
        savingsMonth: savingsMonthOfPay({ receivedOn, savingsMonth: '' }),
        amount: fromCents(amount),
        lines: [],
        done: {},
      };
      if (reimbursed > ZERO) pay.reimbursed = fromCents(reimbursed);
      pays.push(pay);
      record(ledger('c-courant'), receivedOn, 'IN', plus(amount, reimbursed), label('Paie'));
      record(
        ledger('c-livret-a'),
        receivedOn,
        'IN',
        toCents((10_000 + int(50_000)) / 100),
        label('Épargne de la paie'),
        {
          payId: id,
        },
      );
    });
    if (index % 7 === 3) {
      const extraOn = `${month}-10`;
      at(extraOn, () => {
        const id = `paie-${month}-plus`;
        const amount = toCents((5_000 + int(100_000)) / 100);
        pays.push({
          id,
          receivedOn: extraOn,
          savingsMonth: savingsMonthOfPay({ receivedOn: extraOn, savingsMonth: '' }),
          amount: fromCents(amount),
          kind: 'extra',
          nature: 'gift',
          lines: [],
          done: {},
        });
        record(ledger('c-courant'), extraOn, 'IN', amount, label('Prime'), { payId: id });
      });
    }
  }
  forced.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // Jours ouverts au flux au hasard (hors périodes vides).
  const days: string[] = [];
  for (let d = CHAOS_START; d <= CHAOS_END; d = addDays(d, 1)) if (!inChaosGap(d)) days.push(d);

  let next = 0;
  const flushUntil = (date: string) => {
    while (next < forced.length && must(forced[next], 'événement').date <= date) {
      must(forced[next], 'événement').run();
      next++;
    }
  };
  const randomOp = (date: string) => {
    const r = rng();
    const l = pick(ledgers);
    if (r < 0.4) record(l, date, 'IN', randomCents(), label('Versement'));
    else if (r < 0.6) {
      if (l.spec.id === 'c-cto') record(l, date, 'IN', randomCents(), label('Versement'));
      else takeOrGive(l, date, randomCents(), label('Retrait'));
    } else if (r < 0.78) {
      const to = pick(ledgers.filter(o => o !== l));
      if (l.spec.id === 'c-cto' || !transfer(l, to, date, randomCents()))
        record(l, date, 'IN', randomCents(), label('Versement'));
    } else if (r < 0.9) {
      const p = pick(withParents);
      if (rng() < 0.6) record(p, date, 'IN', randomCents(), label('Ajout des parents'), { kind: 'parental' });
      else takeOrGive(p, date, randomCents(), label('Correction parents'), { kind: 'parental' });
    } else {
      const m = pick(markets);
      if (m.spec.id === 'c-cto' || rng() < 0.6)
        record(m, date, 'IN', randomCents(), label('Plus-value'), { kind: 'valuation' });
      else takeOrGive(m, date, randomCents(), label('Moins-value'), { kind: 'valuation' });
    }
  };
  while (count < movements) {
    const date = must(days[Math.min(days.length - 1, Math.floor((count * days.length) / movements))], 'jour');
    flushUntil(date);
    randomOp(date);
  }
  flushUntil(CHAOS_END);
  // Le dernier jour porte toujours un mouvement.
  if (!ledgers.some(l => l.movements.some(m => m.date === CHAOS_END)))
    record(ledger('c-courant'), CHAOS_END, 'IN', toCents(1), 'Dernier jour');

  const accounts: SavingsAccount[] = ledgers.map(l => ({
    id: l.spec.id,
    name: l.spec.name,
    type: l.spec.type,
    institution: 'Banque inventée',
    interestRate: 0,
    ownedAmount: fromCents(l.own),
    parentalCapital: fromCents(l.parental),
    totalAmount: fromCents(plus(l.own, l.parental)),
    ...(l.spec.id === 'c-cto' ? { totalDeposits: fromCents(l.deposits) } : {}),
    movements: l.movements,
  }));
  const history: PortfolioSnapshot[] = [];
  let runningOwn = ZERO;
  let runningTotal = ZERO;
  for (let month = '2019-01'; month <= '2028-02'; month = shiftMonth(month, 1)) {
    runningOwn = plus(runningOwn, monthOwn.get(month) ?? ZERO);
    runningTotal = plus(runningTotal, monthTotal.get(month) ?? ZERO);
    const [y = 2019, m = 1] = month.split('-').map(Number);
    history.push({
      date: formatISODay(new Date(y, m, 0)),
      totalAmount: fromCents(runningTotal),
      ownedAmount: fromCents(runningOwn),
    });
  }
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    accounts,
    expenses: [],
    history,
    config: {
      grossAnnual: 36_000,
      leisureBudget: 300,
      projectSavings: 0,
      taxRateManual: 0,
      extraMonthlyIncome: 0,
      paydayDay: CHAOS_PAYDAY,
    },
    pays,
  };
};

// ---------- Comptage des pièges, en relisant le document ----------

const allMovements = (doc: GlobalAppData): { accountId: string; m: AccountMovement }[] =>
  doc.accounts.flatMap(a => a.movements.map(m => ({ accountId: a.id, m })));

const isDstDay = (iso: string): boolean => {
  const y = Number(iso.slice(0, 4));
  return iso === lastSunday(y, 3) || iso === lastSunday(y, 10);
};

const dayGap = (a: string, b: string): number =>
  Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);

/** Combien de fois chaque piège est présent, relu dans le document. */
export const countTraps = (doc: GlobalAppData): Record<string, number> => {
  const moves = allMovements(doc);
  const pays = doc.pays ?? [];
  const labels = moves.map(({ m }) => m.label);
  const countLabels = (test: (s: string) => boolean): number => labels.filter(test).length;
  const countDates = (test: (d: string) => boolean): number => moves.filter(({ m }) => test(m.date)).length;

  // Virements croisés : un jour, une paire de comptes, les deux sens.
  const legs = new Map<string, { accountId: string; m: AccountMovement }[]>();
  for (const x of moves) if (x.m.linkId) legs.set(x.m.linkId, [...(legs.get(x.m.linkId) ?? []), x]);
  const directions = new Map<string, Set<string>>();
  for (const pair of legs.values()) {
    const out = pair.find(x => x.m.type === 'OUT');
    const inn = pair.find(x => x.m.type === 'IN');
    if (!out || !inn) continue;
    const key = `${out.m.date}|${[out.accountId, inn.accountId].sort().join('|')}`;
    directions.set(key, (directions.get(key) ?? new Set()).add(`${out.accountId}>${inn.accountId}`));
  }
  const crossed = [...directions.values()].filter(s => s.size >= 2).length;

  const payday = doc.config.paydayDay ?? 0;
  const advanced = pays.filter(p => {
    const d = parseISODate(p.receivedOn);
    return p.kind !== 'extra' && d.getDay() === 5 && d.getDate() < payday;
  }).length;
  const perMonth = new Map<string, number>();
  for (const p of pays) perMonth.set(p.receivedOn.slice(0, 7), (perMonth.get(p.receivedOn.slice(0, 7)) ?? 0) + 1);

  const dates = [...new Set(moves.map(({ m }) => m.date))].sort();
  let holes = 0;
  for (let i = 1; i < dates.length; i++) if (dayGap(must(dates[i - 1], 'jour'), must(dates[i], 'jour')) > 60) holes++;

  const cents = moves.map(({ m }) => toCents(m.amount));
  return {
    centimesImpairs: moves.filter(({ m }) => /[13579]$/.test(m.amount.toFixed(2))).length,
    virementsCroises: crossed,
    paiesRemboursees: pays.filter(p => (p.reimbursed ?? 0) > 0).length,
    jours29Fevrier: countDates(d => d.endsWith('-02-29')),
    jours31Decembre: countDates(d => d.endsWith('-12-31')),
    jours1erJanvier: countDates(d => d.endsWith('-01-01')),
    joursChangementHeure: countDates(isDstDay),
    paiesAvanceesVendredi: advanced,
    moisDeuxPaies: [...perMonth.values()].filter(n => n >= 2).length,
    trousPlusieursMois: holes,
    montantUnCentime: cents.filter(c => c === toCents(0.01)).length,
    montantMaximal: cents.filter(c => c === toCents(MAX_AMOUNT)).length,
    libellesLongs: countLabels(s => s.length > 150),
    libellesAccents: countLabels(s => /[À-ÖØ-öø-ÿŒœ]/.test(s)),
    libellesEmojis: countLabels(s => /\p{Extended_Pictographic}/u.test(s)),
    libellesDroiteGauche: countLabels(s => /[\u0590-\u08FF]/.test(s)),
    libellesGuillemets: countLabels(s => /["«»“”]/.test(s)),
    libellesRetourLigne: countLabels(s => /[\r\n]/.test(s)),
    libellesFormule: countLabels(s => /^[=+\-@]/.test(s)),
  };
};
