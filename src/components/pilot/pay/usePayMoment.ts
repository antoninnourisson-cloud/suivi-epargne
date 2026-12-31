// Rituel « J'ai reçu ma paie » : date de réception, étape en cours et bilan du mois à valider.
import { useMemo, useState } from 'react';
import type { GlobalAppData, PayRecord } from '../../../types';
import { currentSavingsMonth } from '../../../lib/payCalendar';
import { isISODay } from '../../../lib/dates';
import { duePayDate, payReviewAt } from '../../../lib/payDraft';

export type Step = 0 | 1 | 2;

export const usePayMoment = ({
  doc,
  pays,
  existing,
  prefillDate,
  today,
  onValidateReview,
}: {
  doc: GlobalAppData;
  pays: PayRecord[];
  existing: PayRecord | undefined;
  prefillDate: string | undefined;
  today: string;
  onValidateReview: (key: string) => void;
}) => {
  // Date de réception, commune au bilan et à la paie. Jour de paie déjà passé et paie pas encore
  // déclarée : c'est lui qui est proposé, pas aujourd'hui (paie du 27 notée le 29 : les virements
  // du 28 appartiennent au nouveau mois).
  const calendar = useMemo(
    () => ({ paydayDay: doc.config.paydayDay, payslips: doc.payslips, pays }),
    [doc.config.paydayDay, doc.payslips, pays],
  );
  const openMonth = useMemo(() => currentSavingsMonth(calendar, today), [calendar, today]);
  const duePay = duePayDate(openMonth, today, doc.config.paydayDay);
  const [receivedOn, setReceivedOn] = useState(existing?.receivedOn ?? prefillDate ?? duePay ?? today);
  const dateOk = isISODay(receivedOn);

  // --- Étape 0 : bilan du mois que cette paie termine, s'il reste à valider ---
  const reviewAt = (on: string) => (existing ? undefined : payReviewAt(doc, on, today));
  const [step, setStep] = useState<Step>(() => (reviewAt(receivedOn) ? 0 : 1));
  // Décidé à l'ouverture : valider le bilan ne doit pas faire disparaître l'étape en cours.
  const [hasReview] = useState(step === 0);
  const review = step === 0 && dateOk ? reviewAt(receivedOn) : undefined;
  // Mois que seule cette paie termine (reçue en avance) : validé avec elle, à l'enregistrement.
  // Fermer la fenêtre sans enregistrer ne doit pas valider un mois encore en cours.
  const [reviewWithPay, setReviewWithPay] = useState<string | undefined>(undefined);
  const confirmReview = () => {
    if (review?.key === openMonth.key) setReviewWithPay(review.key);
    else if (review) onValidateReview(review.key);
    setStep(1);
  };

  return {
    receivedOn,
    setReceivedOn,
    dateOk,
    step,
    setStep,
    review,
    confirmReview,
    reviewWithPay,
    stepCount: hasReview ? 3 : 2,
    stepIndex: hasReview ? step + 1 : step,
  };
};
