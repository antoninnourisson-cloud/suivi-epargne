// État de la fiche d'un compte : les champs saisis, ce qui a été touché et l'enregistrement.
// Les règles sont dans lib/accountDraft.
import React, { useState, useMemo } from 'react';
import { AccountType, type SavingsAccount, type FiscalConfig } from '../../../types';
import { emptyDialog, type DialogState } from '../../Dialog';
import { localTodayISO } from '../../../lib/dates';
import { bankTotal, ownShare } from '../../../lib/accountSplit';
import { legalCeiling, nextRateChange } from '../../../lib/finance';
import { useTodayDate } from '../../../hooks/useToday';
import type { AccountTouchedField, DepositsChange } from '../../../lib/commands';
import { describeAccountTax } from '../../../lib/accountTypes';
import { accountPerformance } from '../../../lib/performance';
import {
  accountToSave,
  accountTypeTraits,
  depositsChangeOf,
  hasUnreadableInput,
  heldAbroadOf,
  initialCeiling,
  initialInterestRate,
  isAbroadToCheck,
  isCeilingAboveLaw,
  isOwnedNegative,
  observedPerformanceText,
  oddBalanceQuestion,
  presetReplacesName,
  previousServedRateOf,
  whySaveDisabled,
  withTag,
} from '../../../lib/accountDraft';

export interface AccountSaveMeta {
  touched: ReadonlySet<AccountTouchedField>;
  rateEffectiveDate: string;
  depositsChange: DepositsChange;
}

export interface AccountDraftInput {
  onSave: (account: SavingsAccount, meta?: AccountSaveMeta) => void;
  initialData?: SavingsAccount;
  fiscalConfig: FiscalConfig;
}

export type AccountDraft = ReturnType<typeof useAccountDraft>;

export const useAccountDraft = ({ onSave, initialData, fiscalConfig }: AccountDraftInput) => {
  const [type, setType] = useState<AccountType>(initialData?.type || AccountType.LIVRET_A);
  const [name, setName] = useState(initialData?.name || '');
  const [institution, setInstitution] = useState(initialData?.institution || '');
  const [totalAmount, setTotalAmount] = useState<number>(initialData?.totalAmount || 0);
  const [parentalCapital, setParentalCapital] = useState<number>(initialData?.parentalCapital || 0);
  const ownedAmount = ownShare(totalAmount, parentalCapital);

  // Champs réellement modifiés : à l'enregistrement, la commande ne réécrit qu'eux sur le compte du moment.
  const [touched, setTouched] = useState<Set<AccountTouchedField>>(() => new Set());
  const touch = (...fields: AccountTouchedField[]) =>
    setTouched(prev => {
      if (fields.every(f => prev.has(f))) return prev;
      const next = new Set(prev);
      for (const f of fields) next.add(f);
      return next;
    });

  const [interestRateVal, setInterestRateVal] = useState<number | null>(() => initialInterestRate(initialData));
  const [rateUnreadable, setRateUnreadable] = useState<string | undefined>();
  const [openingDate, setOpeningDate] = useState(initialData?.openingDate || '');
  const [contractEndDate, setContractEndDate] = useState(initialData?.contractEndDate || '');
  const [ceiling, setCeiling] = useState<number | null>(() => initialCeiling(initialData, fiscalConfig));
  const [tags, setTags] = useState<string[]>(initialData?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [rateEffectiveDate, setRateEffectiveDate] = useState(localTodayISO());
  const [euroFundPctVal, setEuroFundPctVal] = useState<number | null>(initialData?.euroFundPct ?? null);
  const [euroFundUnreadable, setEuroFundUnreadable] = useState<string | undefined>();
  const [managementFeeVal, setManagementFeeVal] = useState<number | null>(initialData?.managementFee ?? null);
  const [feeUnreadable, setFeeUnreadable] = useState<string | undefined>();
  const [blocked, setBlocked] = useState<boolean>(!!initialData?.blocked);
  const [unreadableFields, setUnreadableFields] = useState<Record<string, boolean>>({});
  const setFieldUnreadable = (k: string, bad: boolean) =>
    setUnreadableFields(prev => (Boolean(prev[k]) === bad ? prev : { ...prev, [k]: bad }));
  const [question, setQuestion] = useState<DialogState>(emptyDialog);

  const traits = accountTypeTraits(type);
  const { market, servedRate, showDeposits } = traits;
  const [totalDepositsVal, setTotalDepositsVal] = useState<number | null>(initialData?.totalDeposits ?? null);
  const [depositsUnreadable, setDepositsUnreadable] = useState<string | undefined>();
  // Versements cumulés changés : simple correction, sauf si l'on dit que de l'argent a vraiment bougé.
  const [depositsChange, setDepositsChange] = useState<DepositsChange>('correction');
  const deposits = depositsChangeOf({
    initial: initialData,
    showDeposits,
    unreadable: depositsUnreadable !== undefined,
    totalDeposits: totalDepositsVal,
    ownedAmount,
  });

  const [heldAbroad, setHeldAbroad] = useState<boolean | undefined>(initialData?.heldAbroad);
  const heldAbroadValue = heldAbroadOf(heldAbroad, initialData, type);
  const abroadToCheck = isAbroadToCheck(heldAbroadValue, { type, institution, name });

  const taxText = describeAccountTax({ type, openingDate: openingDate || undefined }, fiscalConfig);
  const observed = useMemo(
    () => (initialData && market ? accountPerformance(initialData) : null),
    [initialData, market],
  );

  const legal = legalCeiling(type, fiscalConfig);
  const ceilingAboveLaw = isCeilingAboveLaw(type, ceiling, fiscalConfig);

  const handleOwnedChange = (owned: number) => {
    setTotalAmount(bankTotal({ ownedAmount: owned, parentalCapital }));
    touch('owned');
  };

  const applyPreset = (t: AccountType, label: string) => {
    setType(t);
    touch('type');
    if (presetReplacesName(name)) {
      setName(label);
      touch('name');
    }
  };

  const addTag = () => {
    const next = withTag(tags, tagInput);
    if (next) {
      setTags(next);
      touch('tags');
    }
    setTagInput('');
  };
  const removeTag = (t: string) => {
    setTags(tags.filter(x => x !== t));
    touch('tags');
  };

  const ownedNegative = isOwnedNegative(ownedAmount);
  const hasUnreadable = hasUnreadableInput({
    type,
    rate: rateUnreadable,
    fee: feeUnreadable,
    euroFund: euroFundUnreadable,
    deposits: depositsUnreadable,
    fields: unreadableFields,
  });
  const today = useTodayDate();
  const openingAhead = openingDate > localTodayISO();
  const whyDisabled = whySaveDisabled({ hasUnreadable, ceilingAboveLaw, openingAhead, ownedNegative });
  const previousServedRate = previousServedRateOf(initialData);

  const commitSave = (confirmedOdd = false) => {
    if (ownedNegative || hasUnreadable || ceilingAboveLaw || openingAhead) return;
    if (!confirmedOdd) {
      const doubt = oddBalanceQuestion({
        initial: initialData,
        touched,
        type,
        name,
        ownedAmount,
        parentalCapital,
      });
      if (doubt) {
        setQuestion({ open: true, kind: 'confirm', ...doubt, onConfirm: () => commitSave(true) });
        return;
      }
    }

    const { account, effectiveDate } = accountToSave(
      {
        type,
        name,
        institution,
        totalAmount,
        ownedAmount,
        parentalCapital,
        interestRate: interestRateVal,
        openingDate,
        contractEndDate,
        ceiling,
        tags,
        rateEffectiveDate,
        euroFundPct: euroFundPctVal,
        managementFee: managementFeeVal,
        totalDeposits: totalDepositsVal,
        heldAbroad: heldAbroadValue,
        blocked,
      },
      initialData,
      fiscalConfig,
      { today: localTodayISO(), newId: () => crypto.randomUUID() },
    );
    onSave(account, { touched, rateEffectiveDate: effectiveDate, depositsChange });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitSave(false);
  };

  const rateChanged =
    servedRate &&
    previousServedRate !== undefined &&
    rateUnreadable === undefined &&
    interestRateVal !== null &&
    interestRateVal !== previousServedRate;
  const observedText = observedPerformanceText(observed);
  // Un taux déjà noté pour plus tard : le champ montre ce dernier, la phrase dit celui du jour.
  const upcoming =
    initialData && initialData.interestRate !== undefined && !rateChanged
      ? nextRateChange(initialData, today)
      : undefined;

  return {
    ...traits,
    type,
    setType,
    name,
    setName,
    institution,
    setInstitution,
    totalAmount,
    setTotalAmount,
    parentalCapital,
    setParentalCapital,
    ownedAmount,
    ownedNegative,
    handleOwnedChange,
    touch,
    interestRateVal,
    setInterestRateVal,
    rateUnreadable,
    setRateUnreadable,
    openingDate,
    setOpeningDate,
    openingAhead,
    contractEndDate,
    setContractEndDate,
    ceiling,
    setCeiling,
    legal,
    ceilingAboveLaw,
    tags,
    tagInput,
    setTagInput,
    addTag,
    removeTag,
    applyPreset,
    rateEffectiveDate,
    setRateEffectiveDate,
    euroFundPctVal,
    setEuroFundPctVal,
    euroFundUnreadable,
    setEuroFundUnreadable,
    managementFeeVal,
    setManagementFeeVal,
    feeUnreadable,
    setFeeUnreadable,
    blocked,
    setBlocked,
    setFieldUnreadable,
    question,
    setQuestion,
    totalDepositsVal,
    setTotalDepositsVal,
    depositsUnreadable,
    setDepositsUnreadable,
    depositsChange,
    setDepositsChange,
    deposits,
    setHeldAbroad,
    heldAbroadValue,
    abroadToCheck,
    taxText,
    today,
    whyDisabled,
    handleSubmit,
    rateChanged,
    observedText,
    upcoming,
  };
};
