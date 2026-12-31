// Listes simples du fichier (charges, abonnements, versements automatiques, dons, fiches de paie)
// remises d'aplomb par migrate(). Une entrée n'est jamais jetée tant qu'elle est lisible en partie :
// le champ illisible est neutralisé (montant 0, date vide), l'entrée est mise en pause, et elle reste
// dans sa liste pour être corrigée. `report` nomme ce qui a été neutralisé : l'import le dit
// (unreadableEntries). Ajouter une valeur connue (une fréquence, un taux de don) oblige à augmenter
// APP_SCHEMA_VERSION : une ancienne version la neutraliserait.
import type {
  Donation,
  Expense,
  PayslipExtractedData,
  PayslipRecord,
  RecurringMovement,
  Subscription,
  SubscriptionFrequency,
} from '../types';
import { parseFrenchNumber } from './numbers';
import { isISODay, isOldISODay } from './statementDates';

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Nombre fini, y compris écrit en texte ; sinon `undefined`. */
export const finite = (v: unknown): number | undefined => {
  if (typeof v === 'string') {
    const n = v.trim() === '' ? Number.NaN : Number(v);
    return Number.isFinite(n) ? n : (parseFrenchNumber(v) ?? undefined); // « 12,50 », dans un fichier retouché
  }
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
};

type Report = (problem: string) => void;
const quiet: Report = () => undefined;
const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const idOf = (v: unknown, prefix: string, i: number): string =>
  typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : `${prefix}-${i + 1}`;
const named = (kind: string, name: unknown): string =>
  typeof name === 'string' && name.trim() ? `${kind} « ${name.trim().slice(0, 40)} »` : kind;

/** Retire les champs facultatifs présents mais illisibles. */
const dropUnless = (out: Record<string, unknown>, checks: Record<string, (v: unknown) => boolean>): void => {
  for (const [k, ok] of Object.entries(checks)) if (out[k] !== undefined && !ok(out[k])) delete out[k];
};
/** Objets d'une liste ; ce qui n'en est pas un (null, texte) ferait planter les écrans : écarté et signalé. */
const entries = (v: unknown, kind: string, report: Report): Record<string, unknown>[] =>
  (Array.isArray(v) ? v : []).filter((e: unknown): e is Record<string, unknown> => {
    const ok = isObj(e);
    if (!ok) report(`${kind} illisible`);
    return ok;
  });

export const sanitizeExpenses = (v: unknown, report: Report = quiet): Expense[] =>
  entries(v, 'Charge', report).map((e, i) => {
    const amount = finite(e.amount);
    if (amount === undefined) report(`${named('Charge', e.name)} : montant`);
    return { ...e, id: idOf(e.id, 'charge', i), name: text(e.name, 'Charge'), amount: amount ?? 0 };
  });

const FREQUENCIES: Record<SubscriptionFrequency, true> = {
  weekly: true,
  monthly: true,
  quarterly: true,
  semiannual: true,
  yearly: true,
};
const isFrequency = (v: unknown): v is SubscriptionFrequency => typeof v === 'string' && Object.hasOwn(FREQUENCIES, v);
/** Paiement en plusieurs fois : au-delà, chaque écran énumérerait des milliers de dates. */
const MAX_PAYMENTS = 600;
const wholeUpTo =
  (max: number) =>
  (v: unknown): boolean =>
    typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max;

export const sanitizeSubscriptions = (v: unknown, report: Report = quiet): Subscription[] =>
  entries(v, 'Abonnement', report).map((s, i) => {
    const who = named('Abonnement', s.name);
    const amount = finite(s.amount);
    const readable = amount !== undefined && amount >= 0;
    if (!readable) report(`${who} : montant`);
    if (!isFrequency(s.frequency)) report(`${who} : fréquence`);
    if (!isOldISODay(s.anchorDate)) report(`${who} : date`);
    const out: Record<string, unknown> = { ...s };
    dropUnless(out, {
      share: x => finite(x) !== undefined,
      reviewedAt: isISODay,
      noticeDays: wholeUpTo(3650),
      payments: wholeUpTo(MAX_PAYMENTS),
      priceHistory: Array.isArray,
    });
    if (out.share !== undefined) out.share = finite(out.share);
    if (Array.isArray(out.priceHistory)) {
      out.priceHistory = out.priceHistory.flatMap((p: unknown) => {
        const old = isObj(p) && isISODay(p.date) ? finite(p.amount) : undefined;
        return isObj(p) && old !== undefined ? [{ ...p, amount: old }] : [];
      });
    }
    return {
      ...out,
      id: idOf(s.id, 'abonnement', i),
      name: text(s.name, 'Abonnement'),
      debitAccount: text(s.debitAccount),
      amount: readable ? amount : 0,
      // Fréquence illisible : en pause, pour ne rien annoncer ni compter d'inventé.
      frequency: isFrequency(s.frequency) ? s.frequency : 'monthly',
      active: s.active === true && readable && isFrequency(s.frequency),
      // Date vide : l'abonnement compte dans le budget, sans rappel ni échéance (nextSubscriptionDate).
      anchorDate: isOldISODay(s.anchorDate) ? s.anchorDate : '',
    };
  });

export const sanitizeRecurring = (v: unknown, report: Report = quiet): RecurringMovement[] =>
  entries(v, 'Versement automatique', report).map((r, i) => {
    const who = named('Versement automatique', r.label);
    const amount = finite(r.amount),
      day = finite(r.dayOfMonth);
    const problems = [
      amount === undefined || amount < 0 ? 'montant' : '',
      day === undefined ? 'jour' : '',
      r.type !== 'IN' && r.type !== 'OUT' ? 'sens' : '',
      typeof r.accountId === 'string' && r.accountId ? '' : 'compte',
    ].filter(Boolean);
    if (problems.length > 0) report(`${who} : ${problems.join(', ')}`);
    return {
      ...r,
      id: idOf(r.id, 'versement', i),
      accountId: text(r.accountId),
      label: text(r.label),
      amount: amount !== undefined && amount >= 0 ? amount : 0,
      type: r.type === 'OUT' ? 'OUT' : 'IN',
      dayOfMonth: Math.min(31, Math.max(1, Math.round(day ?? 1))),
      active: r.active === true && problems.length === 0,
    };
  });

/** Don à la date illisible : rangé sous l'année « 0000 », où l'écran Dons le montre et le laisse corriger. */
export const UNREADABLE_DAY = '0000-00-00';
export const sanitizeDonations = (v: unknown, report: Report = quiet): Donation[] =>
  entries(v, 'Don', report).map((d, i) => {
    const who = named('Don', d.organization);
    const amount = finite(d.amount),
      rate = finite(d.rate);
    if (amount === undefined) report(`${who} : montant`);
    const dated = typeof d.date === 'string' && /^\d{4}-/.test(d.date);
    if (!dated) report(`${who} : date`);
    const out: Record<string, unknown> = { ...d };
    const isText = (x: unknown) => typeof x === 'string';
    dropUnless(out, { receiptFileId: isText, receiptFileName: isText, note: isText });
    return {
      ...out,
      id: idOf(d.id, 'don', i),
      date: dated ? text(d.date) : UNREADABLE_DAY,
      amount: amount ?? 0,
      organization: text(d.organization),
      // Taux illisible : 66 %, celui de tout organisme d'intérêt général (75 % : aide aux personnes en difficulté).
      rate: rate === 75 ? 75 : 66,
      receiptReceived: d.receiptReceived === true,
    };
  });

const PAYSLIP_NUMBERS: readonly (keyof PayslipExtractedData)[] = [
  'grossAmount',
  'socialCharges',
  'netAmount',
  'netTaxable',
  'navigoRefund',
  'mealVouchers',
  'mutuelleCost',
  'incomeTaxWithheld',
  'netPaid',
];
export const sanitizePayslips = (v: unknown, report: Report = quiet): PayslipRecord[] =>
  entries(v, 'Fiche de paie', report).map((p, i) => {
    const extracted: Record<string, unknown> = isObj(p.extracted) ? { ...p.extracted } : {};
    const isText = (x: unknown) => typeof x === 'string';
    dropUnless(extracted, { employer: isText, period: isText });
    for (const k of PAYSLIP_NUMBERS) {
      if (extracted[k] === undefined) continue;
      const n = finite(extracted[k]);
      if (n !== undefined) {
        extracted[k] = n;
        continue;
      }
      delete extracted[k];
      report(`${named('Fiche de paie', p.fileName)} : montant`);
    }
    const out: Record<string, unknown> = { ...p };
    dropUnless(out, { addsToPeriod: x => typeof x === 'boolean' });
    return {
      ...out,
      id: idOf(p.id, 'fiche', i),
      fileId: text(p.fileId),
      fileName: text(p.fileName, 'Fiche de paie'),
      addedAt: text(p.addedAt),
      reviewed: p.reviewed === true,
      extracted,
    };
  });

/**
 * Entrées du fichier `raw` dont un champ est illisible, nommées pour l'utilisateur
 * (« Abonnement « Salle » : date »). migrate() les garde, neutralisées : à corriger dans leur écran.
 */
export const unreadableEntries = (raw: unknown): string[] => {
  if (!isObj(raw)) return [];
  const found = new Set<string>();
  const report: Report = p => {
    found.add(p);
  };
  sanitizeExpenses(raw.expenses, report);
  sanitizeSubscriptions(raw.subscriptions, report);
  sanitizeRecurring(raw.recurringMovements, report);
  sanitizeDonations(raw.donations, report);
  sanitizePayslips(raw.payslips, report);
  return [...found];
};
