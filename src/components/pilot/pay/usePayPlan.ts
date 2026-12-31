// Rituel « J'ai reçu ma paie », étape 2 : répartition conseillée, lignes cochées et corrigées,
// autres comptes, barre et montants rétablis ou ramenés à ce qui tient.
import { useMemo, useState } from 'react';
import type { ExtraNature, GlobalAppData, PayChecklistLine, PayRecord } from '../../../types';
import { isSavingsAccount, storedPayLines } from '../../../lib/finance';
import { allocationSentence, recommendPayDistribution } from '../../../lib/payDistribution';
import { liveDone } from '../../../lib/payRecords';
import { livePayBar, payBarParts, savingsNoteOf } from '../../../lib/pilotView';
import {
  fitSavingsPlan,
  isPlanModified,
  lowerAdded,
  lowerRows,
  planTotals,
  resetRows,
  rowFor,
  type AddedRow,
  type Rows,
  type RowState,
} from '../../../lib/payDraftPlan';

export const usePayPlan = ({
  doc,
  docWithPay,
  existing,
  today,
  receivedOn,
  dateOk,
  month,
  kind,
  nature,
  amount,
  bonus,
  before,
}: {
  doc: GlobalAppData;
  docWithPay: GlobalAppData;
  existing: PayRecord | undefined;
  today: string;
  receivedOn: string;
  dateOk: boolean;
  month: string;
  kind: 'extra' | undefined;
  nature: ExtraNature | undefined;
  amount: number | null;
  bonus: number;
  before: number;
}) => {
  // L'ancien « À placer » d'une paie déjà déclarée est toujours lu (le rituel ne l'écrit plus).
  // La paie déclarée ici ouvre déjà son mois : la mensualité du prêt suit sa vraie date de réception.
  const dist = useMemo(
    () =>
      recommendPayDistribution(docWithPay, {
        amount: amount ?? 0,
        bonus,
        toSave: existing?.toSave,
        kind,
        nature,
        before,
        receivedOn: dateOk ? receivedOn : today,
        savingsMonth: month,
      }),
    [docWithPay, amount, bonus, existing?.toSave, kind, nature, before, receivedOn, dateOk, today, month],
  );
  const doneBefore = useMemo(() => (existing ? liveDone(existing.done, doc.accounts) : {}), [existing, doc.accounts]);
  const frozen = !!existing && existing.lines.length > 0 && Object.keys(doneBefore).length > 0;
  // La mensualité du prêt : prélevée par la banque, jamais une case ni un montant à corriger.
  const loanAmount = dist.allocation.loan ?? 0;
  const lines: PayChecklistLine[] = storedPayLines(frozen ? existing.lines : dist.lines);
  const [rows, setRows] = useState<Rows>({});
  const [added, setAdded] = useState<AddedRow[]>([]);
  const savingAccounts = doc.accounts.filter(a => isSavingsAccount(a.type));
  const rowOf = (l: PayChecklistLine): RowState => rowFor(rows, l);
  const patchRow = (l: PayChecklistLine, patch: Partial<RowState>) =>
    setRows(r => ({ ...r, [l.key]: { ...rowOf(l), ...patch } }));
  const suggestions = frozen ? [] : dist.steps.filter(st => st.alert && st.hint);
  const allocation = dist.allocation;
  const gapSentence = frozen ? undefined : allocationSentence(allocation);

  const totals = planTotals({ lines, added, rows, doneBefore, loanAmount, amount, before });
  const { fixedSum, savingSum, projectsSum, leisureLive } = totals;
  const bar = useMemo(
    () =>
      livePayBar(payBarParts(allocation), {
        ...(kind === 'extra' ? {} : { fixed: fixedSum, projects: projectsSum }),
        savings: savingSum,
        leisure: leisureLive,
      }),
    [allocation, kind, fixedSum, projectsSum, savingSum, leisureLive],
  );
  const modified = isPlanModified(lines, added, rows, doneBefore);
  const resetAmounts = () => {
    setRows(r => resetRows(r, lines));
    setAdded([]);
  };

  const fit = fitSavingsPlan({ ...totals, added, doneBefore, over: bar.over });
  const fitSavings = fit && {
    to: fit.to,
    apply: () => {
      setRows(r => lowerRows(r, lines, fit.lowered));
      setAdded(list => lowerAdded(list, fit.lowered));
    },
  };

  return {
    ...totals,
    dist,
    doneBefore,
    frozen,
    loanAmount,
    lines,
    rows,
    setRows,
    rowOf,
    patchRow,
    added,
    setAdded,
    savingAccounts,
    suggestions,
    allocation,
    gapSentence,
    bar,
    modified,
    resetAmounts,
    fitSavings,
    // Ce que l'épargne conseillée contient de plus que l'épargne visée (calculé sur le résultat).
    savingsNote: savingsNoteOf(allocation),
  };
};
