// Lecteur CSV « générique » → relevé de Pécule : séparateur, ligne d'en-tête et colonnes sont
// devinés ; quand la détection n'est pas sûre, l'écran demande de choisir les colonnes
// (`CsvMapping`). Fonctions pures, le fichier ne quitte pas l'appareil.
import { EPS, round2 } from '../money';
import { sanitizeStatement, type StatementData } from '../statementImport';
import { isAmbiguousAmount, parseAmount, parseDate, StatementFileError } from './common';
import { normalizeLabel } from '../labels';

/** Numéros de colonnes (à partir de 0) ; -1 : pas de colonne. Montant seul, ou débit et/ou crédit. */
export interface CsvMapping {
  date: number;
  label: number;
  amount: number;
  debit: number;
  credit: number;
  balance: number;
}

/** Fichier découpé : ligne d'en-tête, puis les lignes de données (toutes de la même largeur). */
export interface CsvTable {
  header: string[];
  rows: string[][];
}

export interface CsvGuess {
  table: CsvTable;
  mapping: CsvMapping;
  /** Détection incertaine : à faire confirmer. */ ambiguous: boolean;
}

const SEPARATORS = [';', ',', '\t'] as const;

/** Découpe en lignes et en champs (guillemets respectés, « "" » pour un guillemet). */
export const parseDelimited = (text: string, sep: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false,
    touched = false;
  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (touched || row.some(c => c.trim())) rows.push(row);
    row = [];
    touched = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field.trim() === '') {
      quoted = true;
      field = '';
      touched = true;
    } else if (c === sep) {
      endField();
      touched = true;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += c;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
};

/** Séparateur le plus régulier sur les premières lignes (`;`, `,` ou tabulation). */
export const detectSeparator = (text: string): string => {
  const sample = text
    .split(/\r\n|\r|\n/)
    .filter(l => l.trim())
    .slice(0, 25)
    .join('\n');
  let best: string = ';',
    bestScore = 0;
  for (const sep of SEPARATORS) {
    const widths = parseDelimited(sample, sep)
      .map(r => r.length)
      .filter(n => n > 1);
    const counts = new Map<number, number>();
    widths.forEach(w => counts.set(w, (counts.get(w) ?? 0) + 1));
    const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    if (!top) continue; // aucune ligne à plusieurs champs
    const [width, lines] = top;
    const score = lines * width;
    if (score > bestScore) {
      best = sep;
      bestScore = score;
    }
  }
  return best;
};

// Noms de colonne reconnus (sans accents ni casse), du plus sûr au moins sûr : poids décroissant.
const NAMES: Record<'date' | 'label' | 'amount' | 'debit' | 'credit' | 'balance', [string, number][]> = {
  date: [
    ['date operation', 5],
    ['date', 4],
    ['date comptable', 3],
    ['date de comptabilisation', 3],
    ['date valeur', 1],
    ['date de valeur', 1],
  ],
  label: [
    ['libelle', 5],
    ['libelle operation', 5],
    ['description', 4],
    ['intitule', 3],
    ['operation', 3],
    ['detail', 2],
    ['libelle simplifie', 2],
  ],
  amount: [['montant', 5]],
  debit: [['debit', 5]],
  credit: [['credit', 5]],
  balance: [['solde', 5]],
};
type Role = keyof typeof NAMES;

/**
 * Poids d'un nom de colonne pour un rôle (0 : ne convient pas). Le nom exact l'emporte ;
 * « Montant (EUR) » vaut un peu moins que « Montant », sauf pour la date (« Date valeur »
 * n'est pas « Date »).
 */
const weight = (name: string, role: Role): number => {
  const n = normalizeLabel(name);
  let best = 0;
  for (const [key, w] of NAMES[role]) {
    if (n === key) best = Math.max(best, w);
    else if (role !== 'date' && n.startsWith(`${key} `)) best = Math.max(best, w - 0.5);
  }
  return best;
};

/** Meilleure colonne pour un rôle : `{ index }` si une seule, `{ index: -1, tie }` sinon. */
const pick = (header: string[], role: Role): { index: number; tie: boolean } => {
  let best = 0,
    index = -1,
    tie = false;
  header.forEach((h, i) => {
    const w = weight(h, role);
    if (w > best) {
      best = w;
      index = i;
      tie = false;
    } else if (w > 0 && w === best) tie = true;
  });
  return { index, tie };
};

const guessMapping = (header: string[]): { mapping: CsvMapping; ambiguous: boolean } => {
  const date = pick(header, 'date'),
    label = pick(header, 'label'),
    amount = pick(header, 'amount');
  const debit = pick(header, 'debit'),
    credit = pick(header, 'credit'),
    balance = pick(header, 'balance');
  const useAmount = amount.index >= 0 && !amount.tie;
  const split = !useAmount && (debit.index >= 0 || credit.index >= 0);
  const mapping: CsvMapping = {
    date: date.tie ? -1 : date.index,
    label: label.tie ? -1 : label.index,
    amount: useAmount ? amount.index : -1,
    debit: split && !debit.tie ? debit.index : -1,
    credit: split && !credit.tie ? credit.index : -1,
    balance: balance.tie ? -1 : balance.index,
  };
  // Débit seul ou crédit seul : possible, mais à faire confirmer.
  const amountsOk = mapping.amount >= 0 || (mapping.debit >= 0 && mapping.credit >= 0);
  return { mapping, ambiguous: mapping.date < 0 || mapping.label < 0 || !amountsOk || date.tie || label.tie };
};

const isDateLike = (v: string) => parseDate(v) !== null;
const isAmountLike = (v: string) => /\d/.test(v) && parseAmount(v) !== null;

/** Ligne d'en-tête : la première dont au moins deux noms sont reconnus, y compris la date. */
const findHeader = (rows: string[][]): number => {
  for (const [i, h] of rows.slice(0, 40).entries()) {
    if (h.length < 3 || h.some(isDateLike)) continue;
    const roles = (['date', 'label', 'amount', 'debit', 'credit'] as Role[]).filter(r => h.some(c => weight(c, r) > 0));
    if (roles.includes('date') && roles.length >= 3) return i;
  }
  return -1;
};

/**
 * Premier regard sur un CSV : tableau (en-tête et lignes de données) et colonnes devinées.
 * Sans ligne d'en-tête reconnue, la première ligne de la largeur du tableau en tient lieu et
 * la détection est déclarée incertaine.
 */
export const guessCsv = (text: string): CsvGuess => {
  if (text.slice(0, 2000).includes('\u0000'))
    throw new StatementFileError("Ce fichier ne ressemble pas à un relevé CSV (il n'est pas du texte).");
  if (!text.trim()) throw new StatementFileError('Ce fichier est vide.');
  const rows = parseDelimited(text, detectSeparator(text));
  const widths = new Map<number, number>();
  rows.forEach(r => {
    if (r.length > 1) widths.set(r.length, (widths.get(r.length) ?? 0) + 1);
  });
  const [top] = [...widths.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  if (!top) throw new StatementFileError("Ce fichier n'est pas un relevé CSV lisible (aucune colonne trouvée).");
  const [width] = top;

  let at = findHeader(rows);
  const found = at >= 0;
  if (!found) {
    // Pas de nom reconnu : la ligne suivant les lignes de banque, de la bonne largeur et sans date ni montant.
    at = rows.findIndex(r => r.length === width && !r.some(c => isDateLike(c) || isAmountLike(c)));
  }
  const fit = (r: string[]) =>
    r.length >= width ? r.slice(0, width) : [...r, ...Array<string>(width - r.length).fill('')];
  const headerRow = rows[at];
  const header = headerRow
    ? fit(headerRow).map(c => c.trim())
    : Array.from({ length: width }, (_, i) => `Colonne ${i + 1}`);
  const data = rows
    .slice(at + 1)
    .filter(r => r.length > 1 || r[0]?.trim())
    .map(fit);
  if (data.length === 0)
    throw new StatementFileError("Aucune opération trouvée dans ce fichier : seul l'en-tête est présent.");
  const guess = guessMapping(header);
  // Un montant comme « 12.500 » ne se devine pas : l'étape des colonnes s'affiche, tableau sous les yeux.
  const money = [guess.mapping.amount, guess.mapping.debit, guess.mapping.credit, guess.mapping.balance].filter(
    i => i >= 0,
  );
  const unsure = data.some(r => money.some(i => isAmbiguousAmount((r[i] ?? '').trim())));
  return { table: { header, rows: data }, mapping: guess.mapping, ambiguous: !found || guess.ambiguous || unsure };
};

/** Colonnes cohérentes ? (date, libellé, et un montant ou un débit/crédit ; solde facultatif) */
export const mappingIsComplete = (m: CsvMapping): boolean =>
  m.date >= 0 && m.label >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0);

/** Ligne datée du fichier : `balance` absent, ou `amount` illisible, valent `null` ; une case de montant vide vaut 0. */
interface DatedRow {
  date: string;
  balance: number | null;
  amount: number | null;
}
type ClosingBalance = { date: string; balance: number };

/**
 * Solde après la dernière ligne de `rows`, lues de la plus ancienne à la plus récente, si chaque
 * solde écrit vaut le précédent plus les opérations écrites entre les deux (le solde peut n'être
 * écrit qu'une fois par jour) ; `null` si la suite ne s'additionne pas dans cet ordre.
 */
const closingInOrder = (rows: DatedRow[]): ClosingBalance | null => {
  let running: number | null = null;
  for (const { balance, amount } of rows) {
    if (running === null) {
      running = balance;
      continue;
    }
    if (amount === null) return null;
    running = round2(running + amount);
    if (balance !== null) {
      if (Math.abs(balance - running) >= EPS) return null;
      running = balance;
    }
  }
  const last = rows.at(-1);
  return running === null || !last ? null : { date: last.date, balance: running };
};

/**
 * Solde de clôture du fichier :
 * - un seul solde écrit : retenu tel quel, à sa date ;
 * - sinon, celui de l'ordre des lignes (du haut vers le bas, ou l'inverse) qui s'additionne ; si les
 *   deux s'additionnent, les dates départagent ;
 * - le même solde répété partout : c'est celui du compte, à la date la plus récente ;
 * - rien ne s'additionne : `uncertain`. Le solde du dernier jour est proposé s'il est seul ce jour-là,
 *   à vérifier ; à plusieurs, aucun n'est deviné.
 */
const resolveClosingBalance = (rows: DatedRow[]): { closing?: ClosingBalance; uncertain: boolean } => {
  const written = rows.flatMap(r => (r.balance === null ? [] : [{ date: r.date, balance: r.balance }]));
  const [first, second] = written;
  if (!first) return { uncertain: false };
  if (!second) return { closing: first, uncertain: false };

  const down = closingInOrder(rows);
  const up = closingInOrder([...rows].reverse());
  if (down && up && Math.abs(down.balance - up.balance) >= EPS) {
    const oldestFirst = rows.every((r, i) => {
      const before = rows[i - 1];
      return !before || before.date <= r.date;
    });
    const newestFirst = rows.every((r, i) => {
      const before = rows[i - 1];
      return !before || before.date >= r.date;
    });
    if (oldestFirst !== newestFirst) return { closing: oldestFirst ? down : up, uncertain: false };
  } else if (down || up) {
    // Même solde dans les deux sens : la date la plus récente.
    const fit = down && up ? (down.date >= up.date ? down : up) : (down ?? up)!;
    return { closing: fit, uncertain: false };
  }

  const latest = written.reduce((best, w) => (w.date > best ? w.date : best), first.date);
  const onLatestDay = written.filter(w => w.date === latest);
  if (written.every(w => Math.abs(w.balance - first.balance) < EPS))
    return { closing: onLatestDay[0], uncertain: false };
  return { closing: onLatestDay.length === 1 ? onLatestDay[0] : undefined, uncertain: true };
};

/**
 * Relevé tiré des lignes d'après les colonnes choisies. Un débit est toujours négatif, même
 * écrit sans signe ; un crédit négatif (remise annulée, extourne) garde son signe négatif et
 * reste une sortie. Le solde est celui de l'ordre qui s'additionne (sans colonne Solde, pas
 * de solde : la relecture ne propose alors que les opérations). Le compte porte le nom du
 * fichier ; un seul compte par CSV.
 */
export const buildCsvStatement = (table: CsvTable, m: CsvMapping, fileName: string): StatementData => {
  if (!mappingIsComplete(m))
    throw new StatementFileError('Choisissez au moins la date, le libellé et le montant (ou le débit et le crédit).');
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  let ignored = 0;
  const movements: { date: string; label: string; amount: number; direction: 'CREDIT' | 'DEBIT' }[] = [];
  const dated: DatedRow[] = [];
  for (const r of table.rows) {
    const date = parseDate(cell(r, m.date));
    let amount: number | null = null;
    if (m.amount >= 0) amount = parseAmount(cell(r, m.amount));
    else {
      const debit = parseAmount(cell(r, m.debit)),
        credit = parseAmount(cell(r, m.credit));
      if (debit !== null && debit !== 0) amount = -Math.abs(debit);
      else if (credit !== null && credit !== 0) amount = credit;
    }
    if (date && m.balance >= 0) {
      const empty = (m.amount >= 0 ? [m.amount] : [m.debit, m.credit]).every(i => !cell(r, i));
      dated.push({ date, balance: parseAmount(cell(r, m.balance)), amount: empty ? 0 : amount });
    }
    if (!date && !cell(r, m.label) && amount === null) continue; // ligne vide ou de total sans rien de lisible
    if (!date || amount === null || amount === 0) {
      ignored++;
      continue;
    }
    movements.push({
      date,
      label: cell(r, m.label),
      amount: Math.abs(amount),
      direction: amount < 0 ? 'DEBIT' : 'CREDIT',
    });
  }
  if (movements.length === 0 && dated.every(d => d.balance === null))
    throw new StatementFileError('Aucune opération lisible avec ces colonnes : vérifiez la date et le montant.');

  const { closing, uncertain } = resolveClosingBalance(dated);
  const dates = movements.map(x => x.date).sort();
  const base = fileName
    .replace(/\.[^.]*$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const data = sanitizeStatement({
    periodStart: dates[0],
    periodEnd: dates[dates.length - 1],
    accounts: [
      {
        name: base || 'Compte du fichier',
        closingBalance: closing?.balance,
        closingDate: closing?.date,
        balanceUncertain: uncertain || undefined,
        movements,
      },
    ],
  });
  // Les lignes écartées ici s'ajoutent à celles que le filtrage écarte.
  if (data.accounts[0]) data.accounts[0].ignored += ignored;
  return data;
};
