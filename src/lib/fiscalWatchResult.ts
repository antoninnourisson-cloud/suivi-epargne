// Relevé de la veille fiscale, contrôlé champ par champ : une réponse d'IA ou un résultat gardé sur
// l'appareil n'est jamais cru sur parole. Un champ illisible est écarté, le reste sert. Lu au
// démarrage de l'app : aucun calcul ici (comparaison et propositions : fiscalWatch.ts).
import type { TaxBracket } from '../types';
import { isISODay } from './statementDates';

export interface WatchedValue<T = number> {
  value: T;
  source?: string;
  effectiveDate?: string;
  /** Phrase de la page d'où vient la valeur (serveur). */ quote?: string;
  quoteFound?: boolean;
}

/** Forme attendue du relevé (tous les champs facultatifs). */
export interface FiscalWatchResult {
  livretARate?: WatchedValue; // % annuel, ex. 1.7
  lepRate?: WatchedValue;
  livretACeiling?: WatchedValue;
  lddsCeiling?: WatchedValue;
  lepCeiling?: WatchedValue;
  lepIncomeCeilingOnePart?: WatchedValue;
  lepPerHalfPart?: WatchedValue;
  socialChargesGeneral?: WatchedValue; // fraction, ex. 0.186
  socialChargesLifeInsurance?: WatchedValue;
  allowanceCap?: WatchedValue;
  allowanceMin?: WatchedValue;
  decoteSingle?: WatchedValue;
  decoteThreshold?: WatchedValue;
  donation75Ceiling?: WatchedValue;
  // Dernière année de revenus où le remboursement transport est exonéré jusqu'à 75 % du prix.
  transportExemptUntil?: WatchedValue;
  // La dernière tranche arrive sans limite (`null`) ; readTaxBrackets la contrôle avant tout usage.
  taxBrackets?: WatchedValue<{ limit: number | null; rate: number }[]> & { year?: number };
  // Inflation annuelle moyenne (INSEE, indice des prix à la consommation), en %, et son année.
  inflationAnnual?: WatchedValue & { year?: number };
  inflationYear?: WatchedValue;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Champs qui portent un nombre : la liste suit le type, un oubli ne compile pas. */
const NUMBER_FIELDS: Record<Exclude<keyof FiscalWatchResult, 'taxBrackets'>, true> = {
  livretARate: true,
  lepRate: true,
  livretACeiling: true,
  lddsCeiling: true,
  lepCeiling: true,
  lepIncomeCeilingOnePart: true,
  lepPerHalfPart: true,
  socialChargesGeneral: true,
  socialChargesLifeInsurance: true,
  allowanceCap: true,
  allowanceMin: true,
  decoteSingle: true,
  decoteThreshold: true,
  donation75Ceiling: true,
  transportExemptUntil: true,
  inflationAnnual: true,
  inflationYear: true,
};
const isNumberField = (k: string): k is keyof typeof NUMBER_FIELDS => Object.hasOwn(NUMBER_FIELDS, k);

/** Source, date d'effet, année et citation, chacune gardée seulement si elle est lisible. */
const context = (w: Record<string, unknown>) => ({
  ...(typeof w.source === 'string' ? { source: w.source } : {}),
  ...(isISODay(w.effectiveDate) ? { effectiveDate: w.effectiveDate } : {}),
  ...(Number.isInteger(w.year) ? { year: Number(w.year) } : {}),
  ...(typeof w.quote === 'string' ? { quote: w.quote } : {}),
  ...(typeof w.quoteFound === 'boolean' ? { quoteFound: w.quoteFound } : {}),
});

/**
 * Tranches du barème. Une seule illisible rend la liste vide : un barème incomplet est refusé en
 * entier (readTaxBrackets dit alors pourquoi), jamais complété. La dernière limite, sans fin,
 * s'écrit `null` dans un JSON.
 */
const readBrackets = (v: unknown): TaxBracket[] => {
  const list: unknown[] = Array.isArray(v) ? v : [];
  const out = list.flatMap((b, i): TaxBracket[] => {
    if (!isObj(b) || !isNum(b.rate)) return [];
    if (isNum(b.limit)) return [{ limit: b.limit, rate: b.rate }];
    return i === list.length - 1 && (b.limit === null || b.limit === undefined || b.limit === Infinity)
      ? [{ limit: Infinity, rate: b.rate }]
      : [];
  });
  return out.length === list.length ? out : [];
};

/** Relevé lisible, ou `null` si aucun champ attendu ne l'est (ce n'est pas « tout est à jour »). */
export const readWatchResult = (v: unknown): FiscalWatchResult | null => {
  if (!isObj(v)) return null;
  const out: FiscalWatchResult = {};
  for (const [k, w] of Object.entries(v)) {
    if (!isObj(w)) continue;
    if (isNumberField(k) && isNum(w.value)) out[k] = { ...context(w), value: w.value };
    if (k === 'taxBrackets' && w.value !== undefined && w.value !== null)
      out.taxBrackets = { ...context(w), value: readBrackets(w.value) };
  }
  return Object.keys(out).length > 0 ? out : null;
};

/** Relevé de la veille du serveur (Workers AI, chaque lundi) : worker/src/fiscalWatchJob.ts. */
export interface ServerFiscalWatch {
  checkedAt: string;
  model: string;
  ok: boolean;
  values: FiscalWatchResult;
  sources: {
    url: string;
    topic: string;
    status: string;
    fields: string[];
    rejected: { field: string; reason: string }[];
    error?: string;
  }[];
  neuronsEstimate: number;
  neuronsUsed?: number;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const objects = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Relevé du serveur contrôlé de la même façon, ou `null` s'il n'est pas daté. */
export const readServerWatch = (v: unknown): ServerFiscalWatch | null => {
  if (!isObj(v) || typeof v.checkedAt !== 'string') return null;
  return {
    checkedAt: v.checkedAt,
    model: text(v.model),
    ok: v.ok !== false,
    values: readWatchResult(v.values) ?? {},
    sources: objects(v.sources).map(s => ({
      url: text(s.url),
      topic: text(s.topic),
      status: text(s.status),
      fields: (Array.isArray(s.fields) ? s.fields : []).filter(f => typeof f === 'string'),
      rejected: objects(s.rejected).map(r => ({ field: text(r.field), reason: text(r.reason) })),
      ...(typeof s.error === 'string' ? { error: s.error } : {}),
    })),
    neuronsEstimate: isNum(v.neuronsEstimate) ? v.neuronsEstimate : 0,
    ...(isNum(v.neuronsUsed) ? { neuronsUsed: v.neuronsUsed } : {}),
  };
};

/** Ce que l'appareil garde de la veille (hooks/useFiscalWatch). */
export interface StoredWatch {
  /** Gemini : dernière tentative (ou date de nouvel essai), résultat et date du dernier succès. */
  checkedAt?: string;
  result?: FiscalWatchResult;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastError?: string;
  /** Dernier résultat connu de la veille du serveur. */
  server?: ServerFiscalWatch;
  dismissed?: string[];
}

/** Contenu gardé sur l'appareil, contrôlé à chaque lecture : un ancien relevé abîmé n'arrête plus l'app. */
export const readStoredWatch = (v: unknown): StoredWatch => {
  if (!isObj(v)) return {};
  const out: StoredWatch = {};
  for (const k of ['checkedAt', 'lastSuccessAt', 'lastAttemptAt', 'lastError'] as const) {
    const t = v[k];
    if (typeof t === 'string') out[k] = t;
  }
  const result = readWatchResult(v.result);
  if (result) out.result = result;
  const server = readServerWatch(v.server);
  if (server) out.server = server;
  if (Array.isArray(v.dismissed)) out.dismissed = v.dismissed.filter(d => typeof d === 'string');
  return out;
};
