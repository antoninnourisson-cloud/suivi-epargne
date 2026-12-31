// Rituel « J'ai reçu ma paie », étape 2 : lignes cochées et corrigées, totaux, reste pour le
// plaisir, montants rétablis ou ramenés à ce qui tient. Fonctions pures.
import type { PayChecklist, PayChecklistLine, SavingsAccount } from '../types';
import { PAY_LOAN_LINE } from './finance';
import { lowerSavings } from './pilotView';
import { parseAmount } from './payDraft';
import { round2 } from './money';
import { toInputAmount } from './format';

export interface RowState {
  checked: boolean;
  amount: string;
  accountId?: string;
  already: boolean;
}
export type Rows = Record<string, RowState>;
export interface AddedRow {
  id: string;
  accountId: string;
  amount: string;
  checked: boolean;
}

export const LEISURE_LINE = 't:leisure';
export const LEISURE_LABEL = 'Argent plaisir (reste sur le compte courant)';
export const isFixedLine = (l: PayChecklistLine) =>
  l.kind === 'transfer' && l.key !== 't:projects' && l.key !== LEISURE_LINE && l.key !== PAY_LOAN_LINE;

/** État d'une ligne : celui saisi, sinon le montant et le compte conseillés. */
export const rowFor = (rows: Rows, l: PayChecklistLine): RowState =>
  rows[l.key] ?? { checked: false, amount: toInputAmount(l.amount), accountId: l.accountId, already: false };

/** Groupes, totaux et reste de l'étape 2 ; une ligne déjà faite compte pour son montant fait. */
export const planTotals = ({
  lines,
  added,
  rows,
  doneBefore,
  loanAmount,
  amount,
  before,
}: {
  lines: PayChecklistLine[];
  added: AddedRow[];
  rows: Rows;
  doneBefore: PayChecklist['done'];
  loanAmount: number;
  amount: number | null;
  before: number;
}) => {
  // Groupes, dans l'ordre des virements ; le plaisir est la ligne d'équilibre.
  const fixedLines = lines.filter(isFixedLine);
  const savingLines = lines.filter(l => l.kind === 'saving');
  const projectLine = lines.find(l => l.key === 't:projects');
  const leisureLine = lines.find(l => l.key === LEISURE_LINE);
  const valueOf = (l: PayChecklistLine) => doneBefore[l.key]?.amount ?? parseAmount(rowFor(rows, l).amount) ?? 0;
  const sum = (ls: PayChecklistLine[]) => round2(ls.reduce((s, l) => s + valueOf(l), 0));
  const fixedSum = round2(sum(fixedLines) + loanAmount);
  const savingSum = round2(sum(savingLines) + added.reduce((s, a) => s + (parseAmount(a.amount) ?? 0), 0));
  const projectsSum = projectLine ? valueOf(projectLine) : 0;
  const available = round2((amount ?? 0) + before);
  const leisureLive = round2(available - fixedSum - savingSum - projectsSum);
  // Un reste négatif se dit en phrase : le titre du groupe montre 0.
  const leisureShown = Math.max(0, leisureLive);
  return {
    leisureShown,
    fixedLines,
    savingLines,
    projectLine,
    leisureLine,
    valueOf,
    fixedSum,
    savingSum,
    projectsSum,
    available,
    leisureLive,
  };
};

/** Un montant ou un compte diffère du conseil (le plaisir et le déjà fait ne comptent pas). */
export const isPlanModified = (
  lines: PayChecklistLine[],
  added: AddedRow[],
  rows: Rows,
  doneBefore: PayChecklist['done'],
): boolean =>
  added.length > 0 ||
  lines.some(l => {
    if (l.key === LEISURE_LINE || doneBefore[l.key]) return false;
    const row = rowFor(rows, l);
    return row.amount !== toInputAmount(l.amount) || (row.accountId ?? '') !== (l.accountId ?? '');
  });

/** « Rétablir les montants conseillés » : les cases cochées restent. */
export const resetRows = (rows: Rows, lines: PayChecklistLine[]): Rows =>
  Object.fromEntries(
    Object.entries(rows).map(([k, v]) => {
      const l = lines.find(x => x.key === k);
      return [k, l ? { ...v, amount: toInputAmount(l.amount), accountId: l.accountId } : v];
    }),
  );

/** « Ramener l'épargne à … » : les lignes pas encore faites, l'épargne projets touchée en dernier. */
export const fitSavingsPlan = ({
  projectLine,
  savingLines,
  added,
  doneBefore,
  valueOf,
  over,
}: {
  projectLine: PayChecklistLine | undefined;
  savingLines: PayChecklistLine[];
  added: AddedRow[];
  doneBefore: PayChecklist['done'];
  valueOf: (l: PayChecklistLine) => number;
  over: number;
}): { to: number; lowered: Record<string, number> } | undefined => {
  const lowered = lowerSavings(
    [
      ...[projectLine, ...savingLines]
        .filter((l): l is PayChecklistLine => !!l && !doneBefore[l.key])
        .map(l => ({ key: l.key, amount: valueOf(l) })),
      ...added.map(a => ({ key: `+${a.id}`, amount: parseAmount(a.amount) ?? 0 })),
    ],
    over,
  );
  return Object.keys(lowered).length === 0
    ? undefined
    : {
        to: round2(
          [
            ...savingLines.map(l => lowered[l.key] ?? valueOf(l)),
            ...added.map(a => lowered[`+${a.id}`] ?? parseAmount(a.amount) ?? 0),
          ].reduce((s, v) => s + v, 0),
        ),
        lowered,
      };
};

/** Les montants ramenés, reportés dans les lignes. */
export const lowerRows = (rows: Rows, lines: PayChecklistLine[], lowered: Record<string, number>): Rows => {
  const next = { ...rows };
  for (const l of lines) {
    const to = lowered[l.key];
    if (to !== undefined) next[l.key] = { ...rowFor(rows, l), amount: toInputAmount(to) };
  }
  return next;
};
/** Les montants ramenés, reportés dans les autres comptes. */
export const lowerAdded = (list: AddedRow[], lowered: Record<string, number>): AddedRow[] =>
  list.map(a => {
    const to = lowered[`+${a.id}`];
    return to === undefined ? a : { ...a, amount: toInputAmount(to) };
  });

/** « + Autre compte » : le premier compte d'épargne sans ligne, sinon le premier. */
export const newAddedRow = ({
  list,
  savingAccounts,
  first,
  lines,
  stamp,
}: {
  list: AddedRow[];
  savingAccounts: SavingsAccount[];
  first: SavingsAccount;
  lines: PayChecklistLine[];
  stamp: number;
}): AddedRow => ({
  id: `${stamp}-${list.length}`,
  accountId: (savingAccounts.find(a => !lines.some(l => l.accountId === a.id)) ?? first).id,
  amount: '',
  checked: true,
});

/** Épargne projets conseillée sous ce qui était prévu : « (prévu …) ». */
export const isProjectsReduced = (planned: number, advised: number): boolean => planned - advised >= 0.005;

/** Le plaisir qui reste passe sous le minimum choisi. */
export const isBelowFloor = (leisure: number, floor: number): boolean => floor > 0 && leisure < floor - 0.005;
