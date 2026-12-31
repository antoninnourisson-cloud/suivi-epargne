// Saisie en cours de la clôture de l'année, gardée quand la feuille se ferme (« Préparer la
// restitution », geste Retour, verrouillage) : comme les brouillons d'« Actualiser »
// (update/draft), dans sessionStorage, propre à l'onglet, effacée à l'enregistrement et à la
// déconnexion (clé déclarée « trace », lib/storageKeys). Sans stockage, la feuille marche comme
// avant. La reprise sur les comptes du jour est dans lib/yearClosingSheet (restoreDrafts).
import { clockMs } from '../../lib/clock';
import { storageKey } from '../../lib/storageKeys';
import type { ClosingDrafts } from '../../lib/yearClosingSheet';
import { listFr } from '../../lib/format';
import { ignore } from '../../lib/ignore';

/** Champs tapés de la feuille (`unchanged` est une liste de cases). */
export type TextField = Exclude<keyof ClosingDrafts, 'unchanged'>;
const TEXT_FIELDS: TextField[] = ['credited', 'values', 'deposits', 'claims', 'rates'];
const FIELD_NAMES: Record<TextField, string> = {
  values: 'valeur',
  deposits: 'versements',
  rates: 'taux',
  credited: 'intérêts',
  claims: 'intérêts',
};

/**
 * Ce que Gemini a lu sur un relevé : résumé, ce qui est à vérifier, et ce qui a été mis dans les
 * champs (`filled`). `error` : la dernière lecture a échoué, ce qui avait été lu avant reste.
 */
export interface ReadNote {
  summary: string;
  warnings: string[];
  filled?: Partial<Record<TextField, string>>;
  error?: string;
}

/**
 * Saisies de la feuille. `goal` : objectif tapé ou gardé (`null` : pas touché). `notes` : ce qui
 * accompagne un montant lu sur un relevé, tant que ce montant n'est pas enregistré.
 */
export interface ClosingEntry {
  drafts: ClosingDrafts;
  goal: string | null;
  notes: Record<string, ReadNote>;
}

export const emptyClosingEntry = (): ClosingEntry => ({
  drafts: { credited: {}, values: {}, deposits: {}, unchanged: [], claims: {}, rates: {} },
  goal: null,
  notes: {},
});

/**
 * Texte saisi pour un compte ; vide ou `null` : la saisie est retirée, la proposition revient. L'un ou
 * l'autre, jamais les deux : un solde tapé remplace « Inchangé », et un montant crédité remplace
 * « Ce sont ces intérêts » (et inversement).
 */
export const editDraft = (drafts: ClosingDrafts, field: TextField, id: string, value: string | null): ClosingDrafts => {
  const without = (texts: Record<string, string>) => {
    const { [id]: _before, ...others } = texts;
    return others;
  };
  if (!value?.trim()) return { ...drafts, [field]: without(drafts[field]) };
  const next = { ...drafts, [field]: { ...without(drafts[field]), [id]: value } };
  if (field === 'values') next.unchanged = drafts.unchanged.filter(x => x !== id);
  if (field === 'credited') next.claims = without(drafts.claims);
  if (field === 'claims') next.credited = without(drafts.credited);
  return next;
};

/**
 * Relevé lu : ses montants vont dans les champs du compte. Ceux d'une lecture précédente s'en vont
 * d'abord (mauvais fichier, champ absent du nouveau relevé), sauf s'ils ont été corrigés à la main.
 * `atStart` : la saisie quand la lecture a commencé. Ce qui a été tapé ou coché depuis est gardé, et
 * la note le dit.
 */
export const withReading = (
  entry: ClosingEntry,
  id: string,
  note: ReadNote,
  atStart: ClosingDrafts = entry.drafts,
): ClosingEntry => {
  const before = entry.notes[id]?.filled ?? {};
  const cleared = TEXT_FIELDS.reduce(
    (d, f) => (before[f] !== undefined && d[f][id] === before[f] ? editDraft(d, f, id, null) : d),
    entry.drafts,
  );
  // Solde tapé ou « Inchangé », montant crédité ou « Ce sont ces intérêts » : une seule réponse, donc un seul test.
  const answer = (d: ClosingDrafts, f: TextField) =>
    JSON.stringify([
      d[f][id] ?? null,
      f === 'values' && d.unchanged.includes(id),
      f === 'credited' ? (d.claims[id] ?? null) : null,
    ]);
  const read = TEXT_FIELDS.filter(f => note.filled?.[f] !== undefined);
  const kept = read.filter(f => answer(entry.drafts, f) !== answer(atStart, f));
  const filled = Object.fromEntries(Object.entries(note.filled ?? {}).filter(([f]) => !kept.some(k => k === f)));
  const drafts = read.reduce((d, f) => (kept.includes(f) ? d : editDraft(d, f, id, note.filled?.[f] ?? null)), cleared);
  const summary =
    kept.length > 0
      ? `${note.summary} Modifié pendant la lecture, donc gardé : ${listFr(kept.map(f => FIELD_NAMES[f]))}.`
      : note.summary;
  return {
    ...entry,
    drafts,
    notes: { ...entry.notes, [id]: { ...note, summary, ...(note.filled ? { filled } : {}) } },
  };
};

/** Un montant lu sur le dernier relevé est encore dans son champ, tel quel. */
export const stillFilled = ({ drafts, notes }: ClosingEntry, id: string): boolean =>
  TEXT_FIELDS.some(f => notes[id]?.filled?.[f] !== undefined && drafts[f][id] === notes[id].filled?.[f]);

/** Lecture échouée : la saisie et ce qui dit d'où elle vient ne bougent pas, l'erreur s'y ajoute. */
export const withReadingError = (entry: ClosingEntry, id: string, error: string): ClosingEntry => ({
  ...entry,
  notes: { ...entry.notes, [id]: { ...(entry.notes[id] ?? { summary: '', warnings: [] }), error } },
});

const KEY = storageKey('closingDrafts');
const TTL_MS = 12 * 60 * 60 * 1000;

export const isClosingEntryEmpty = ({ drafts, goal }: ClosingEntry): boolean =>
  goal === null && drafts.unchanged.length === 0 && TEXT_FIELDS.every(f => Object.keys(drafts[f]).length === 0);

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Valeurs par compte ; tout ce qui n'est pas du type attendu est ignoré. */
const valuesOf = <T>(v: unknown, is: (x: unknown) => x is T): Record<string, T> =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, T] => is(e[1]))) : {};
const isText = (x: unknown): x is string => typeof x === 'string';
const isAmount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNote = (x: unknown): x is ReadNote =>
  isRecord(x) &&
  isText(x.summary) &&
  Array.isArray(x.warnings) &&
  x.warnings.every(isText) &&
  (x.filled === undefined || (isRecord(x.filled) && Object.values(x.filled).every(isText))) &&
  (x.error === undefined || isText(x.error));

/** Relevé en cours de lecture : il survit à la fermeture de la feuille, pas à celle de l'app. */
let reading: { year: number; accountId: string } | null = null;

export const clearClosingEntry = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch (e) {
    ignore("stockage bloqué : rien n'y a été gardé")(e);
  }
};

/** `amounts` : ce que « Inchangé » confirme, compte par compte, au moment de la saisie (confirmedAmounts). */
export const saveClosingEntry = (
  year: number,
  entry: ClosingEntry,
  amounts: Record<string, number> = {},
  now = clockMs(),
): void => {
  // Pendant une lecture, même une saisie vide est gardée : c'est là que la réponse arrivera.
  if (isClosingEntryEmpty(entry) && reading?.year !== year) {
    clearClosingEntry();
    return;
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ at: now, year, ...entry, amounts }));
  } catch (e) {
    ignore("stockage bloqué ou plein : la saisie reste à l'écran, seulement pas après la fermeture")(e);
  }
};

/** Saisie gardée pour cette année, ou une saisie vide (rien, autre année, trop ancienne, illisible). */
export const loadClosingEntry = (
  year: number,
  now = clockMs(),
): { entry: ClosingEntry; amounts: Record<string, number> } => {
  const nothing = { entry: emptyClosingEntry(), amounts: {} };
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (
      !isRecord(parsed) ||
      parsed.year !== year ||
      typeof parsed.at !== 'number' ||
      now - parsed.at > TTL_MS ||
      !isRecord(parsed.drafts)
    )
      return nothing;
    const d = parsed.drafts;
    return {
      entry: {
        drafts: {
          credited: valuesOf(d.credited, isText),
          values: valuesOf(d.values, isText),
          deposits: valuesOf(d.deposits, isText),
          claims: valuesOf(d.claims, isText),
          rates: valuesOf(d.rates, isText),
          unchanged: Array.isArray(d.unchanged) ? d.unchanged.filter(isText) : [],
        },
        goal: isText(parsed.goal) ? parsed.goal : null,
        notes: valuesOf(parsed.notes, isNote),
      },
      amounts: valuesOf(parsed.amounts, isAmount),
    };
  } catch (e) {
    return ignore('brouillon illisible ou stockage bloqué : la saisie repart à vide', nothing)(e);
  }
};

/** Ce qu'une lecture de relevé change dans la saisie, et les étapes où elle se voit. */
export interface ReadingResult {
  update: (entry: ClosingEntry) => ClosingEntry;
  steps: string[];
}

/** Feuille à l'écran : la réponse d'une lecture va chez elle, même si elle a été rouverte entre-temps. */
let sheet: { year: number; receive: (result: ReadingResult) => void } | null = null;

export const listenToReadings = (year: number, receive: (result: ReadingResult) => void): (() => void) => {
  const mine = { year, receive };
  sheet = mine;
  return () => {
    if (sheet === mine) sheet = null;
  };
};

export const accountBeingRead = (year: number): string | null => (reading?.year === year ? reading.accountId : null);

export const startReading = (year: number, accountId: string): void => {
  reading = { year, accountId };
  const { entry, amounts } = loadClosingEntry(year);
  saveClosingEntry(year, entry, amounts);
};

/**
 * Relevé lu, ou lecture échouée : dans la feuille ouverte, sinon dans la saisie gardée. Si cette saisie
 * a disparu (déconnexion), la réponse est perdue : aucun montant ne reste sur l'appareil.
 */
export const deliverReading = (year: number, result: ReadingResult): void => {
  reading = null;
  if (sheet?.year === year) {
    sheet.receive(result);
    return;
  }
  const { entry, amounts } = loadClosingEntry(year);
  try {
    if (sessionStorage.getItem(KEY) === null) return;
  } catch (e) {
    return ignore("stockage bloqué : rien n'est gardé après la fermeture")(e);
  }
  saveClosingEntry(year, result.update(entry), amounts);
};
