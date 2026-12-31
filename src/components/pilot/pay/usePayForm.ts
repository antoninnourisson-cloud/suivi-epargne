// Rituel « J'ai reçu ma paie », étape 1 « Votre paie » : mois d'épargne, nature du versement,
// montant reçu, prime, frais remboursés et fiche de paie lue sur place.
import { useMemo, useState } from 'react';
import type { ExtraNature, GlobalAppData, PayRecord, PayslipRecord } from '../../../types';
import { total as totalOf, workAdvancesFor } from '../../../lib/advances';
import { extraNatureOf } from '../../../lib/extraNature';
import { savingsMonthOf } from '../../../lib/payCalendar';
import { payslipForMonth, payslipPeriodOf, suggestedPayKind } from '../../../lib/payRecords';
import {
  bonusExceeds,
  chosenKind,
  expectedPay,
  initialReceivedAmount,
  monthLabel,
  parseAmount,
  parseBonus,
  refundGuessFor,
  salaryAfterRefund,
  slipGapOf,
} from '../../../lib/payDraft';
import { toInputAmount } from '../../../lib/format';
import { usePayslipImport } from '../../payslips/usePayslipImport';

export const usePayForm = ({
  doc,
  pays,
  existing,
  prefillAmount,
  today,
  receivedOn,
  dateOk,
  geminiApiKey,
  pickerApiKey,
  onSavePayslip,
}: {
  doc: GlobalAppData;
  pays: PayRecord[];
  existing: PayRecord | undefined;
  prefillAmount: number | undefined;
  today: string;
  receivedOn: string;
  dateOk: boolean;
  geminiApiKey: string;
  pickerApiKey: string;
  onSavePayslip: (record: PayslipRecord, replacedIds: ReadonlySet<string>) => void;
}) => {
  const expected = useMemo(() => expectedPay(doc, dateOk ? receivedOn : today), [doc, dateOk, receivedOn, today]);
  const [monthChoice, setMonthChoice] = useState<string | undefined>(
    existing && existing.savingsMonth !== savingsMonthOf(existing.receivedOn, doc.config.paydayDay)
      ? existing.savingsMonth
      : undefined,
  );
  const [changingMonth, setChangingMonth] = useState(false);
  const ruleMonth = savingsMonthOf(dateOk ? receivedOn : today, doc.config.paydayDay);
  const month = monthChoice ?? ruleMonth;
  // Deuxième paie sur un mois qui en a déjà une : proposée comme versement en plus.
  const suggestion = existing ? existing.kind : suggestedPayKind(pays, month);
  const [kindChoice, setKindChoice] = useState<'extra' | 'regular' | undefined>(undefined);
  const kind = chosenKind(existing, kindChoice, suggestion);
  // Versement en plus : sa nature, choisie en premier (un ancien versement sans nature : « Autre »).
  const [natureChoice, setNatureChoice] = useState<ExtraNature | undefined>(
    existing?.kind === 'extra' ? extraNatureOf(existing) : undefined,
  );
  const nature = kind === 'extra' ? natureChoice : undefined;
  // Cadeau : pour une occasion (anniversaire, fêtes, mariage) ? Pas enregistré, il ne sert qu'à la phrase.
  const [occasion, setOccasion] = useState<boolean | undefined>(undefined);
  // Fiche relue dans le rituel : gardée ici aussi (la liste des fiches suit au rendu suivant).
  const [savedSlip, setSavedSlip] = useState<PayslipRecord | undefined>(undefined);
  const payslip =
    kind === 'extra' ? undefined : (savedSlip ?? payslipForMonth(doc.payslips, month, existing?.payslipId));
  const slipPeriod = payslipPeriodOf(month);
  const initialAmount = initialReceivedAmount({ doc, existing, prefillAmount, today, expected });
  // Argent reçu en plus : le montant part vide (la paie estimée n'a rien à voir avec un remboursement de 40 €).
  const [amountText, setAmountText] = useState(
    !existing && prefillAmount === undefined && suggestion === 'extra' ? '' : toInputAmount(initialAmount),
  );
  const [bonusOpen, setBonusOpen] = useState(!!existing?.bonus);
  const [bonusText, setBonusText] = useState(existing?.bonus ? toInputAmount(existing.bonus) : '');
  const typed = parseAmount(amountText);
  // Frais avancés pour le travail (lib/advances) que cette paie rembourse : cochés à la main,
  // jamais d'office. Ils ne comptent pas comme du salaire et restent sur le compte courant.
  const workAdvances = useMemo(
    () =>
      kind === 'extra' && nature !== 'refund'
        ? []
        : workAdvancesFor(doc.advances, pays, existing?.id, dateOk ? receivedOn : today),
    [kind, nature, doc.advances, pays, existing?.id, dateOk, receivedOn, today],
  );
  const [advanceIds, setAdvanceIds] = useState<string[]>(existing?.advanceIds ?? []);
  const repaid = workAdvances.filter(a => advanceIds.includes(a.id));
  const refund = kind === 'extra' ? 0 : totalOf(repaid);
  const { amount, refundTooHigh } = salaryAfterRefund(typed, refund);
  const refundGuess = refundGuessFor(workAdvances, kind, typed, expected);
  const bonusRaw = parseBonus(bonusText);
  const bonusTooHigh = bonusExceeds(amount, bonusRaw);

  // Fiche de paie sur place : relue, enregistrée dans la liste des fiches, puis son net payé
  // devient le montant reçu.
  const imp = usePayslipImport({
    payslips: doc.payslips ?? [],
    geminiApiKey,
    pickerApiKey,
    defaultPeriod: slipPeriod,
    onSave: (record, replaced) => {
      onSavePayslip(record, replaced);
      setSavedSlip(record);
      if (record.extracted.netPaid !== undefined) setAmountText(toInputAmount(record.extracted.netPaid));
    },
  });
  const slipNet = payslip?.extracted.netPaid;

  return {
    expected,
    monthChoice,
    setMonthChoice,
    changingMonth,
    setChangingMonth,
    month,
    monthName: monthLabel(month, today),
    ruleMonth,
    suggestion,
    kindChoice,
    setKindChoice,
    kind,
    natureChoice,
    setNatureChoice,
    nature,
    occasion,
    setOccasion,
    payslip,
    slipPeriod,
    amountText,
    setAmountText,
    typed,
    bonusOpen,
    setBonusOpen,
    bonusText,
    setBonusText,
    amount,
    bonusRaw,
    bonusTooHigh,
    workAdvances,
    advanceIds,
    setAdvanceIds,
    repaid,
    refund,
    refundTooHigh,
    refundGuess,
    imp,
    slipNet,
    slipGap: slipGapOf(slipNet, expected),
  };
};
