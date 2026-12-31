// Rituel « J'ai reçu ma paie » : ce qui sera enregistré (commande recordPay), le bilan du dernier
// écran et le nom de la feuille. Fonctions pures.
import type { ExtraNature, PayBalance, PayChecklist, PayChecklistLine, PayRecord, SavingsAccount } from '../types';
import type { RecordPayInput } from './commands';
import { isISODay } from './dates';
import { must } from './must';
import { parseAmount } from './payDraft';
import { isFixedLine, LEISURE_LABEL, LEISURE_LINE, rowFor, type AddedRow, type Rows } from './payDraftPlan';
import { round2 } from './money';

/** Dernier écran du rituel : ce que cette paie vient de faire. */
export interface PaySummary {
  /** Épargne et projets. */
  placed: number;
  /** Virements fixes. */
  transfers: number;
  leisure: number;
  /** Lignes pas encore cochées. */
  left: number;
  /** Part de `placed` venue du compte courant (argent qui dormait), pas de cette paie. */
  fromCurrent: number;
  /** Ce que cette paie met de côté, seule base de l'estimation sur un an ; 0 avec une prime. */
  monthly: number;
}

export interface PayDraft {
  /** « Tout marquer fait » ; sinon seulement les cases cochées. */
  all: boolean;
  existing: PayRecord | undefined;
  receivedOn: string;
  month: string;
  amount: number | null;
  bonus: number;
  kind: 'extra' | undefined;
  nature: ExtraNature | undefined;
  balance: PayBalance;
  currentAccountId: string | undefined;
  payslipId: string | undefined;
  refund: number;
  repaidIds: string[];
  lines: PayChecklistLine[];
  leisureLine: PayChecklistLine | undefined;
  leisureLive: number;
  frozen: boolean;
  rows: Rows;
  added: AddedRow[];
  doneBefore: PayChecklist['done'];
  savingAccounts: SavingsAccount[];
  unplaced: number | undefined;
  transferDate: string;
}

export type PayRecordDraft =
  | { error: string }
  | {
      input: RecordPayInput;
      sentLines: PayChecklistLine[];
      extraLines: PayChecklistLine[];
      leisureAmount: number;
    };

/** La commande à envoyer, ou la phrase qui refuse la saisie. */
export const buildRecordPay = ({
  all,
  existing,
  receivedOn,
  month,
  amount,
  bonus,
  kind,
  nature,
  balance,
  currentAccountId,
  payslipId,
  refund,
  repaidIds,
  lines,
  leisureLine,
  leisureLive,
  frozen,
  rows,
  added,
  doneBefore,
  savingAccounts,
  unplaced,
  transferDate,
}: PayDraft): PayRecordDraft => {
  if (!isISODay(transferDate)) return { error: 'Date des virements invalide.' };
  const done: RecordPayInput['done'] = [];
  // Le plaisir : ce qui reste vraiment, d'après les montants saisis (pas de case : fait avec le reste).
  const leisureAmount = round2(Math.max(0, leisureLive));
  const sentLines =
    frozen || kind === 'extra'
      ? lines
      : [
          ...lines.filter(l => l.key !== LEISURE_LINE),
          ...(leisureAmount > 0
            ? [
                {
                  ...(leisureLine ?? { key: LEISURE_LINE, label: LEISURE_LABEL, kind: 'transfer' as const }),
                  amount: leisureAmount,
                },
              ]
            : []),
        ];
  for (const l of sentLines) {
    if (doneBefore[l.key]) continue;
    if (l.key === LEISURE_LINE) {
      if (all) done.push({ key: l.key, amount: leisureAmount });
      continue;
    }
    const row = rowFor(rows, l);
    if (!all && !row.checked) continue;
    const v = parseAmount(row.amount);
    if (v === null) return { error: `Montant non reconnu pour « ${l.label} ».` };
    done.push({
      key: l.key,
      amount: v,
      ...(row.accountId && row.accountId !== l.accountId ? { accountId: row.accountId } : {}),
      ...(row.already ? { alreadyRecorded: true } : {}),
    });
  }
  const extraLines: PayChecklistLine[] = [];
  for (const a of added) {
    const account = savingAccounts.find(x => x.id === a.accountId);
    if (!account) continue;
    const v = parseAmount(a.amount);
    if (v === null) return { error: `Montant non reconnu pour « ${account.name} ».` };
    let key = `a:${account.id}`;
    for (let n = 2; [...sentLines, ...extraLines].some(l => l.key === key); n++) key = `a:${account.id}-${n}`;
    extraLines.push({ key, label: account.name, amount: v, kind: 'saving', accountId: account.id, added: true });
    if (all || a.checked) done.push({ key, amount: v });
  }
  const input: RecordPayInput = {
    pay: {
      ...(existing ? { id: existing.id } : {}),
      receivedOn,
      savingsMonth: month,
      amount: must(amount, 'le montant reçu de la paie'),
      bonus: kind === 'extra' ? undefined : bonus,
      // Ancienne paie sans solde, laissée à « Je ne sais pas » : rien n'est ajouté.
      ...(kind === 'extra'
        ? { kind, ...(nature ? { nature } : {}) }
        : existing && !existing.balance && balance.source === 'unknown'
          ? {}
          : { balance }),
      ...(payslipId !== undefined ? { payslipId } : {}),
      ...(refund > 0 || existing?.reimbursed ? { reimbursed: refund } : {}),
      ...(repaidIds.length > 0 || existing?.advanceIds ? { advanceIds: repaidIds } : {}),
    },
    lines: [...sentLines, ...extraLines],
    unplaced,
    done,
    transferDate,
    // « Tout est fait » : Pécule note ce qui reste vraiment sur le compte courant.
    ...(all && kind !== 'extra' && balance.source !== 'unknown' && currentAccountId !== undefined
      ? { currentAccountId }
      : {}),
  };
  return { input, sentLines, extraLines, leisureAmount };
};

/** Ce que la paie enregistrée vient de faire, pour le dernier écran. */
export const paySummaryOf = ({
  sentLines,
  extraLines,
  done,
  amount,
  bonus,
  loanAmount,
  leisureAmount,
}: {
  sentLines: PayChecklistLine[];
  extraLines: PayChecklistLine[];
  done: RecordPayInput['done'];
  amount: number | null;
  bonus: number;
  loanAmount: number;
  leisureAmount: number;
}): PaySummary => {
  const sumOf = (isIn: (l: PayChecklistLine) => boolean) =>
    round2(
      [...sentLines, ...extraLines]
        .filter(isIn)
        .reduce((s, l) => s + (done.find(d => d.key === l.key)?.amount ?? 0), 0),
    );
  const isTodo = (l: PayChecklistLine) => l.key !== LEISURE_LINE && l.amount > 0 && !done.some(d => d.key === l.key);
  const placed = sumOf(l => l.kind === 'saving' || l.key === 't:projects');
  // Le plan place aussi l'argent qui dormait sur le compte courant : il ne se répète pas chaque mois.
  const fixed = sentLines.filter(isFixedLine).reduce((s, l) => s + l.amount, loanAmount);
  const payShare = round2(Math.max(0, (amount ?? 0) - fixed - leisureAmount));
  return {
    placed,
    transfers: sumOf(isFixedLine),
    leisure: leisureAmount,
    left: [...sentLines, ...extraLines].filter(isTodo).length,
    fromCurrent: round2(Math.max(0, placed - payShare)),
    monthly: bonus > 0 ? 0 : Math.min(placed, payShare),
  };
};

/** Montants et titre du dernier écran (PayDone). */
export const payDoneView = (summary: PaySummary) => ({
  rows: [
    { label: 'Placés', value: summary.placed },
    { label: 'Virements', value: summary.transfers },
    { label: 'Plaisir', value: summary.leisure },
  ].filter(r => r.value >= 0.005),
  nothingDone: summary.placed + summary.transfers < 0.005,
  // Arrondi à la centaine : c'est un ordre de grandeur.
  year: Math.round((summary.monthly * 12) / 100) * 100,
});

/** Nom de la feuille. Dernier écran : la paie est dans le document, le nom ne change pas. */
export const paySheetLabel = (done: boolean, existing: PayRecord | undefined, kind: 'extra' | undefined): string =>
  done
    ? "J'ai reçu ma paie"
    : existing
      ? existing.kind === 'extra'
        ? "Modifier l'argent reçu"
        : 'Modifier la paie'
      : kind === 'extra'
        ? 'Argent reçu'
        : "J'ai reçu ma paie";
