// Rituel « J'ai reçu ma paie », bloc « Compte courant » : solde saisi ou proposé, case « paie
// déjà comprise », prélèvements passés et solde d'avant la paie.
import { useMemo, useState } from 'react';
import type { GlobalAppData, PayRecord } from '../../../types';
import { balanceIncludesPay, currentAccountPrefill } from '../../../lib/payDistribution';
import {
  balanceHelpText,
  debitsSinceReceipt,
  docWithDraftPay,
  draftBalance,
  readBalanceField,
  savedSeenTextOf,
} from '../../../lib/payDraftBalance';
import { toInputAmount } from '../../../lib/format';

export const usePayBalanceForm = ({
  doc,
  existing,
  today,
  receivedOn,
  dateOk,
  month,
  kind,
  typed,
  amount,
}: {
  doc: GlobalAppData;
  existing: PayRecord | undefined;
  today: string;
  receivedOn: string;
  dateOk: boolean;
  month: string;
  kind: 'extra' | undefined;
  typed: number | null;
  amount: number | null;
}) => {
  // Compte courant : solde lu maintenant, paie comprise (prérempli si le solde connu est
  // récent). `null` : pas touché, la proposition suit le montant ; '' : « Je ne sais pas ».
  const prefill = useMemo(
    () => currentAccountPrefill(doc, { receivedOn: dateOk ? receivedOn : today, amount: typed ?? 0, today }),
    [doc, receivedOn, dateOk, typed, today],
  );
  const savedBalance = existing?.balance;
  const savedSeenText = savedSeenTextOf(savedBalance);
  // Paie déjà déclarée : son solde (une ancienne paie sans solde reste à « Je ne sais pas » : même répartition).
  const [balanceText, setBalanceText] = useState<string | null>(existing ? savedSeenText : null);
  const [includesPay, setIncludesPay] = useState(savedBalance ? balanceIncludesPay(savedBalance) : true);
  const balanceShown = balanceText ?? (prefill.seen !== undefined ? toInputAmount(prefill.seen) : '');
  const seenRaw = readBalanceField(balanceShown);
  const balanceInvalid = kind !== 'extra' && seenRaw === null;
  const seen = seenRaw ?? undefined;
  const docWithPay = useMemo(
    () => docWithDraftPay({ doc, existingId: existing?.id, kind, dateOk, receivedOn, month, amount }),
    [doc, existing?.id, kind, dateOk, receivedOn, month, amount],
  );
  // Jour du solde lu : aujourd'hui s'il est saisi, celui du constat s'il est proposé. Une estimation
  // part d'un solde d'avant la paie : rien n'a pu y être prélevé depuis.
  const savedUntouched = !!existing && !!savedBalance && balanceText === savedSeenText;
  const readOn = balanceText !== null ? today : prefill.source === 'known' ? prefill.checkedOn : undefined;
  const debits = useMemo(
    () => debitsSinceReceipt({ docWithPay, kind, dateOk, readOn, receivedOn, month }),
    [docWithPay, kind, dateOk, readOn, receivedOn, month],
  );
  const debited = savedUntouched ? (savedBalance?.debited ?? 0) : debits.total;
  const balance = draftBalance({
    seen,
    includesPay,
    typed,
    debited,
    balanceText,
    prefillSource: prefill.source,
    savedUntouched,
    savedSource: savedBalance?.source,
  });

  return {
    prefill,
    balanceShown,
    balanceText,
    setBalanceText,
    includesPay,
    setIncludesPay,
    seen,
    balanceInvalid,
    balance,
    debitLabels: savedUntouched ? [] : debits.labels,
    before: kind === 'extra' ? 0 : balance.before,
    balanceHelp: balanceHelpText({ seen, balanceText, editing: !!existing, prefill, today }),
    docWithPay,
  };
};
