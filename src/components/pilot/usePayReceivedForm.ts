// ================================================
// FILE: src/components/pilot/usePayReceivedForm.ts
// État de la feuille « J'ai reçu ma paie » (PayReceivedSheet) : assemble les hooks de pay/ (date et
// bilan, paie, compte courant, répartition) et enregistre. Les calculs sont dans lib/payDraft*.
// La feuille ne garde que l'affichage ; voir son en-tête pour le déroulé.
// ================================================
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { GlobalAppData, PayslipRecord } from '../../types';
import type { RecordPayInput } from '../../lib/commands';
import { localTodayISO } from '../../lib/dates';
import { buildRecordPay, paySummaryOf, type PaySummary } from '../../lib/payDraftRecord';
import type { PayPrefill } from './paySheetRequest';
import { usePayMoment } from './pay/usePayMoment';
import { usePayForm } from './pay/usePayForm';
import { usePayBalanceForm } from './pay/usePayBalanceForm';
import { usePayPlan } from './pay/usePayPlan';
import { useChanged } from '../useCloseGuard';

/** Ce que le rituel lit et écrit (passé par le Pilotage, depuis ScreenRouter). */
export interface PayRitualProps {
  /** Données complètes : répartition pour le montant reçu, fiches, paies, bilan. */
  doc: GlobalAppData;
  geminiApiKey: string;
  pickerApiKey: string;
  /** Commande recordPay (useAccountActions) : le refus est renvoyé, sinon `null`. */
  onRecordPay: (input: RecordPayInput) => string | null;
  /** « Supprimer cette paie » (fenêtre de confirmation, versements gardés ou non). */
  onDeletePay: (payId: string) => void;
  /** Bilan du mois d'épargne `key` validé (étape 0). */
  onValidateReview: (key: string) => void;
  /** Fiche de paie relue dans le rituel : enregistrée dans la liste des fiches. */
  onSavePayslip: (record: PayslipRecord, replacedIds: ReadonlySet<string>) => void;
  /** Clé manquante : Paramètres, rubrique « Clés et services ». */
  onOpenKeys?: () => void;
}

export interface SheetProps extends PayRitualProps {
  onClose: () => void;
  /** Paie à modifier (« Modifier la paie ») ; absent : nouvelle paie. */
  editPayId?: string;
  /** Paie vue dans un relevé : montant et date proposés. */
  prefillPay?: PayPrefill;
}

export const usePayReceivedForm = ({
  doc,
  geminiApiKey,
  pickerApiKey,
  onRecordPay,
  onValidateReview,
  onSavePayslip,
  onClose,
  editPayId,
  prefillPay,
}: SheetProps) => {
  const today = localTodayISO();
  const pays = useMemo(() => doc.pays ?? [], [doc.pays]);
  const existing = editPayId ? pays.find(p => p.id === editPayId) : undefined;
  const ids = useId();

  const moment = usePayMoment({
    doc,
    pays,
    existing,
    prefillDate: prefillPay?.receivedOn,
    today,
    onValidateReview,
  });
  const { receivedOn, dateOk, setStep } = moment;
  const pay = usePayForm({
    doc,
    pays,
    existing,
    prefillAmount: prefillPay?.amount,
    today,
    receivedOn,
    dateOk,
    geminiApiKey,
    pickerApiKey,
    onSavePayslip,
  });
  const { month, kind, nature, typed, amount, bonusRaw } = pay;
  // « Ce n'est pas ma paie » (étape du bilan) : rien à valider, le mois continue.
  const [restarts, setRestarts] = useState(0);
  const startExtra = () => {
    setRestarts(n => n + 1);
    pay.setKindChoice('extra');
    moment.setReceivedOn(today);
    pay.setAmountText('');
    setStep(1);
  };
  const account = usePayBalanceForm({ doc, existing, today, receivedOn, dateOk, month, kind, typed, amount });
  const { balance, before, balanceInvalid, prefill, docWithPay } = account;
  const step1Ok =
    amount !== null &&
    !pay.refundTooHigh &&
    bonusRaw !== null &&
    !pay.bonusTooHigh &&
    dateOk &&
    !balanceInvalid &&
    (kind !== 'extra' || nature !== undefined);

  // --- Étape 2 : la répartition ---
  const bonus = bonusRaw ?? 0;
  const plan = usePayPlan({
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
  });
  const [transferDate, setTransferDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  // Le titre de chaque étape reçoit le focus (annoncé par les lecteurs d'écran).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [summary, setSummary] = useState<PaySummary | null>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [moment.step]);

  // Retour à l'étape 1 sans rien y changer : les lignes cochées et corrigées sont retrouvées.
  const planBase = JSON.stringify([receivedOn, month, kind, nature, amount, bonus, before]);
  const [plannedFor, setPlannedFor] = useState<string | null>(null);
  const goToPlan = () => {
    if (!step1Ok) return;
    if (planBase !== plannedFor) plan.setRows({});
    setPlannedFor(planBase);
    setError(null);
    setStep(2);
  };

  /** Une saisie serait perdue en fermant (la fiche de paie déjà enregistrée, elle, est gardée). */
  const typedSomething = useChanged(
    [
      pay.amountText.trim(),
      pay.bonusText.trim(),
      receivedOn,
      pay.monthChoice,
      pay.advanceIds,
      account.balanceText,
      transferDate,
      existing ? nature : null,
    ],
    restarts,
  );
  const dirty =
    !summary && (typedSomething || pay.imp.hasWork || plan.added.length > 0 || Object.keys(plan.rows).length > 0);

  const submit = (all: boolean) => {
    setError(null);
    const record = buildRecordPay({
      all,
      existing,
      receivedOn,
      month,
      amount,
      bonus,
      kind,
      nature,
      balance,
      currentAccountId: prefill.account?.id,
      payslipId: pay.payslip?.id,
      refund: pay.refund,
      repaidIds: pay.repaid.map(a => a.id),
      lines: plan.lines,
      leisureLine: plan.leisureLine,
      leisureLive: plan.leisureLive,
      frozen: plan.frozen,
      rows: plan.rows,
      added: plan.added,
      doneBefore: plan.doneBefore,
      savingAccounts: plan.savingAccounts,
      unplaced: plan.dist.unplaced,
      transferDate,
    });
    if ('error' in record) {
      setError(record.error);
      return;
    }
    const refused = onRecordPay(record.input);
    if (refused) {
      setError(refused);
      return;
    }
    if (moment.reviewWithPay && kind !== 'extra') onValidateReview(moment.reviewWithPay);
    // Une paie de plus : un dernier écran dit ce qui vient d'être fait. Une correction, un
    // versement en plus : la feuille se ferme, comme avant.
    if (existing || kind === 'extra') {
      onClose();
      return;
    }
    setSummary(paySummaryOf({ ...record, done: record.input.done, amount, bonus, loanAmount: plan.loanAmount }));
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  return {
    today,
    existing,
    ids,
    headingRef,
    summary,
    moment,
    pay,
    account,
    plan,
    startExtra,
    step1Ok,
    goToPlan,
    transferDate,
    setTransferDate,
    error,
    dirty,
    submit,
  };
};

export type PayForm = ReturnType<typeof usePayReceivedForm>;
