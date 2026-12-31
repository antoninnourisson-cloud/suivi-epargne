// ================================================
// FILE: src/components/AccountForm.tsx
// Fiche d'un compte (création et modification), en Material 3. Les règles (fiscalité,
// plafonds, performance) viennent de lib/accountTypes, lib/finance et lib/performance.
// ================================================
import React, { useState, useMemo } from 'react';
import { AccountType, SavingsAccount, FiscalConfig } from '../types';
import { NumberInput } from './NumberInput';
import { Dialog, emptyDialog, type DialogState } from './Dialog';
import { localTodayISO, parseISODate } from '../lib/dates';
import { bankTotal, ownShare } from '../lib/accountSplit';
import {
  tracksDeposits,
  depositRoom,
  hasCeiling,
  legalCeiling,
  personalCeiling,
  applyRateChange,
  nextRateChange,
  rateOn,
} from '../lib/finance';
import { nextRateText } from '../lib/rateChanges';
import { useTodayDate } from '../hooks/useToday';
import { depositsCashPlan, depositsGap, type AccountTouchedField, type DepositsChange } from '../lib/commands';
import { PlusCircle, Save, Users, Tag, X, History, Info } from 'lucide-react';
import { formatEUR, formatRate, legalEUR, withClearAmounts } from '../lib/format';
import { isLikelyForeignAccount } from '../lib/taxReturn';
import { ACCOUNT_TYPE_LABELS, describeAccountTax } from '../lib/accountTypes';
import {
  OBSERVED_RATE_CAP,
  OBSERVED_RATE_FLOOR,
  OBSERVED_RATE_MIN_YEARS,
  accountPerformance,
} from '../lib/performance';
import { isUnlikelyBalance, oddAmountsQuestion } from '../lib/unlikelyAmount';
import { Button, Card, Chip, SegmentedButton, TextField } from './ui';

export interface AccountSaveMeta {
  touched: ReadonlySet<AccountTouchedField>;
  rateEffectiveDate: string;
  depositsChange: DepositsChange;
}

interface AccountFormProps {
  onSave: (account: SavingsAccount, meta?: AccountSaveMeta) => void;
  // Faux en mode solo (plus aucune part parentale) : le champ n'est plus proposé.
  showParental?: boolean;
  initialData?: SavingsAccount;
  onCancel?: () => void;
  fiscalConfig: FiscalConfig;
}

// Raccourcis de création : choisissent le type (et un nom par défaut modifiable).
const PRESETS: { type: AccountType; label: string }[] = [
  { type: AccountType.LIVRET_A, label: 'Livret A' },
  { type: AccountType.LDDS, label: 'LDDS' },
  { type: AccountType.LEP, label: 'LEP' },
  { type: AccountType.LIVRET_BANCAIRE, label: 'Livret bancaire' },
  { type: AccountType.ASSURANCE_VIE, label: 'Assurance vie' },
  { type: AccountType.PEA, label: 'PEA' },
  { type: AccountType.CTO, label: 'Compte-titres' },
  { type: AccountType.COMPTE_COURANT, label: 'Compte courant' },
];

// Comptes « avec impôt différé » (tableau « Si vous retiriez vos gains » de Rendement).
const DEFERRED_TAX_TYPES = [
  AccountType.ASSURANCE_VIE,
  AccountType.PEA,
  AccountType.PEE,
  AccountType.CRYPTO,
  AccountType.IMMOBILIER,
  AccountType.CTO,
];
const FEE_TYPES = [AccountType.ASSURANCE_VIE, AccountType.PEA, AccountType.PER, AccountType.CTO];

/** Taux servi par l'établissement (historisé), et non rendement supposé d'un placement. */
const hasServedRate = (t: AccountType) => !tracksDeposits(t) || t === AccountType.ASSURANCE_VIE;

const sectionClass = 'rounded-2xl border border-outline-variant p-4 space-y-4';
const checkboxRow = 'flex items-start gap-3 min-h-12 py-2 text-sm text-on-surface cursor-pointer';
const fmtDay = (iso: string) => parseISODate(iso).toLocaleDateString('fr-FR');

export const AccountForm: React.FC<AccountFormProps> = ({
  onSave,
  initialData,
  onCancel,
  fiscalConfig,
  showParental = true,
}) => {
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

  // Placement : un 0 % enregistré par l'ancienne fiche voulait dire « pas de taux » (vide).
  const [interestRateVal, setInterestRateVal] = useState<number | null>(
    initialData?.interestRate !== undefined && !(tracksDeposits(initialData.type) && initialData.interestRate === 0)
      ? initialData.interestRate
      : null,
  );
  const [rateUnreadable, setRateUnreadable] = useState<string | undefined>();
  const [openingDate, setOpeningDate] = useState(initialData?.openingDate || '');
  const [contractEndDate, setContractEndDate] = useState(initialData?.contractEndDate || '');
  // Seulement un plafond à vous ; `null` : le compte suit le plafond légal des Paramètres.
  const [ceiling, setCeiling] = useState<number | null>(
    initialData ? (personalCeiling(initialData, fiscalConfig) ?? null) : null,
  );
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

  const showFee = FEE_TYPES.includes(type);
  const market = tracksDeposits(type);
  const servedRate = hasServedRate(type);
  const assumedRateField = market && !servedRate;
  const [totalDepositsVal, setTotalDepositsVal] = useState<number | null>(initialData?.totalDeposits ?? null);
  const [depositsUnreadable, setDepositsUnreadable] = useState<string | undefined>();
  const showDeposits = market;
  // Versements cumulés changés : simple correction, sauf si l'on dit que de l'argent a vraiment bougé.
  const [depositsChange, setDepositsChange] = useState<DepositsChange>('correction');
  const depositsMoved =
    initialData && showDeposits && depositsUnreadable === undefined
      ? depositsGap(initialData, totalDepositsVal ?? undefined)
      : 0;
  // Ce que « vrai versement » ou « vrai retrait » enregistrerait : l'argent, et le reste de l'écart de solde.
  const cashPlan =
    initialData && depositsMoved !== 0
      ? depositsCashPlan(initialData, { ownedAmount, totalDeposits: totalDepositsVal ?? undefined })
      : null;
  const cashText = formatEUR(Math.abs(cashPlan?.cash ?? 0), 2);
  const valueMove = cashPlan && Math.abs(cashPlan.valuation) >= 0.005 ? cashPlan.valuation : 0;

  const [heldAbroad, setHeldAbroad] = useState<boolean | undefined>(initialData?.heldAbroad);
  const heldAbroadValue = heldAbroad ?? (!initialData && type === AccountType.CRYPTO ? true : undefined);
  const abroadToCheck =
    heldAbroadValue === undefined && isLikelyForeignAccount({ type, institution, name, heldAbroad: undefined });

  const toRecover = type === AccountType.A_RECUPERER;
  const isTaxableType = DEFERRED_TAX_TYPES.includes(type);
  const taxText = describeAccountTax({ type, openingDate: openingDate || undefined }, fiscalConfig);
  const observed = useMemo(
    () => (initialData && market ? accountPerformance(initialData) : null),
    [initialData, market],
  );

  const legal = legalCeiling(type, fiscalConfig);
  const ceilingAboveLaw = hasCeiling(type) && legal > 0 && ceiling !== null && ceiling > legal + 0.004;

  const handleOwnedChange = (owned: number) => {
    setTotalAmount(bankTotal({ ownedAmount: owned, parentalCapital }));
    touch('owned');
  };

  const applyPreset = (t: AccountType, label: string) => {
    setType(t);
    touch('type');
    if (!name.trim() || PRESETS.some(p => p.label === name)) {
      setName(label);
      touch('name');
    }
  };

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t)) {
      setTags([...tags, t]);
      touch('tags');
    }
    setTagInput('');
  };
  const removeTag = (t: string) => {
    setTags(tags.filter(x => x !== t));
    touch('tags');
  };

  const ownedNegative = ownedAmount < -0.004;
  const hasUnreadable = Boolean(
    (!toRecover && rateUnreadable !== undefined) ||
    (!toRecover && showFee && feeUnreadable !== undefined) ||
    (!toRecover && type === AccountType.ASSURANCE_VIE && euroFundUnreadable !== undefined) ||
    (!toRecover && showDeposits && depositsUnreadable !== undefined) ||
    Object.values(unreadableFields).some(Boolean),
  );
  const today = useTodayDate();
  const openingAhead = openingDate > localTodayISO();
  const whyDisabled =
    hasUnreadable || ceilingAboveLaw
      ? 'Corrigez le montant signalé en rouge pour enregistrer.'
      : openingAhead
        ? 'Corrigez la date signalée en rouge pour enregistrer.'
        : ownedNegative
          ? 'Votre part ne peut pas être négative.'
          : null;
  const previousServedRate =
    initialData &&
    initialData.interestRate !== undefined &&
    hasServedRate(initialData.type) &&
    !(tracksDeposits(initialData.type) && initialData.interestRate === 0)
      ? initialData.interestRate
      : undefined;

  const commitSave = (confirmedOdd = false) => {
    if (ownedNegative || hasUnreadable || ceilingAboveLaw || openingAhead) return;
    if (
      !confirmedOdd &&
      initialData &&
      (touched.has('owned') || touched.has('total')) &&
      isUnlikelyBalance(type, initialData.ownedAmount, ownedAmount)
    ) {
      const displayName = name.trim().replace(/\s+/g, ' ') || initialData.name;
      const doubt = withClearAmounts(() =>
        oddAmountsQuestion([
          {
            name: `${displayName}${parentalCapital > 0 ? ', votre part' : ''}`,
            amount: ownedAmount,
            known: `Il y avait ${formatEUR(initialData.ownedAmount)}.`,
          },
        ]),
      );
      setQuestion({ open: true, kind: 'confirm', ...doubt, onConfirm: () => commitSave(true) });
      return;
    }

    const newRate = toRecover ? 0 : (interestRateVal ?? (market ? undefined : 0));
    let rateHistory = initialData?.rateHistory || [];
    if (
      servedRate &&
      previousServedRate !== undefined &&
      newRate !== undefined &&
      previousServedRate !== newRate &&
      initialData
    ) {
      rateHistory = applyRateChange(initialData, newRate, rateEffectiveDate || localTodayISO()).rateHistory || [];
    }

    const effectiveDate = rateEffectiveDate || localTodayISO();
    onSave(
      {
        ...initialData,
        movements: initialData?.movements ?? [],
        id: initialData?.id || crypto.randomUUID(),
        name: name.trim().replace(/\s+/g, ' ') || `${type} - ${institution.trim()}`,
        type,
        institution: institution.trim().replace(/\s+/g, ' '),
        totalAmount,
        ownedAmount,
        parentalCapital,
        interestRate: toRecover ? undefined : newRate,
        openingDate,
        contractEndDate:
          type === AccountType.PEE || type === AccountType.COMPTE_A_TERME || toRecover
            ? contractEndDate || undefined
            : undefined,
        ceiling: hasCeiling(type) ? personalCeiling({ type, ceiling: ceiling ?? undefined }, fiscalConfig) : undefined,
        isTaxable: isTaxableType,
        rateHistory: rateHistory.length > 0 ? rateHistory : undefined,
        tags: tags.length > 0 ? tags : undefined,
        euroFundPct: type === AccountType.ASSURANCE_VIE && euroFundPctVal !== null ? euroFundPctVal : undefined,
        managementFee: showFee && managementFeeVal !== null ? managementFeeVal : undefined,
        totalDeposits: showDeposits && totalDepositsVal !== null ? totalDepositsVal : undefined,
        heldAbroad: toRecover ? undefined : heldAbroadValue,
        blocked: type === AccountType.AUTRE && blocked ? true : undefined,
      },
      { touched, rateEffectiveDate: effectiveDate, depositsChange },
    );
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
  const observedText =
    observed?.annualized !== null && observed?.annualized !== undefined
      ? `Performance observée : ${formatRate(Math.round(observed.annualized * 1000) / 10)} par an depuis le ${fmtDay(observed.since)}.`
      : observed?.periodReturn !== null && observed?.periodReturn !== undefined
        ? `Performance observée : ${formatRate(Math.round(observed.periodReturn * 1000) / 10)} depuis le ${fmtDay(observed.since)} (moins d'un an : pas encore annualisée).`
        : null;
  // Un taux déjà noté pour plus tard : le champ montre ce dernier, la phrase dit celui du jour.
  const upcoming =
    initialData && initialData.interestRate !== undefined && !rateChanged
      ? nextRateChange(initialData, today)
      : undefined;
  const historyCount = initialData?.rateHistory?.length ?? 0;
  const historyNote =
    historyCount > 0 ? (
      <span className="inline-flex items-center gap-1">
        <History className="w-3.5 h-3.5" aria-hidden="true" /> {historyCount} changement(s) de taux gardé(s)
      </span>
    ) : null;
  const rateSupporting = assumedRateField ? (
    <>
      Hypothèse pour les projections, pas une promesse.{observedText ? ` ${observedText}` : ''}{' '}
      {type === AccountType.CRYPTO
        ? "Laissé vide, la projection compte 0 % et le signale : la performance passée d'une crypto varie trop pour servir d'hypothèse."
        : `Laissé vide, Pécule prend la performance observée après ${OBSERVED_RATE_MIN_YEARS} ans de suivi (ramenée entre ${formatRate(OBSERVED_RATE_FLOOR)} et +${formatRate(OBSERVED_RATE_CAP)} par an) ; en attendant, la projection le signale.`}
    </>
  ) : type === AccountType.ASSURANCE_VIE ? (
    <>
      Taux annoncé chaque année par l'assureur (déjà net de frais, avant prélèvements sociaux) ; vide pour des unités de
      compte seules.{observedText ? ` ${observedText}` : ''} {historyNote}
    </>
  ) : upcoming && initialData ? (
    <>
      Aujourd'hui {formatRate(rateOn(initialData, today))}, puis {nextRateText(upcoming, today)}. {historyNote}
    </>
  ) : (
    (historyNote ?? undefined)
  );

  return (
    <Card
      title={initialData ? `Modifier « ${initialData.name} »` : 'Nouveau compte'}
      icon={initialData ? Save : PlusCircle}
      headingLevel={3}
    >
      <Dialog state={question} onClose={() => setQuestion(emptyDialog)} />
      <form onSubmit={handleSubmit} className="space-y-5">
        {!initialData && (
          <div>
            <p className="text-sm font-medium text-on-surface-variant mb-2">Type de compte</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Raccourcis de type de compte">
              {PRESETS.map(p => (
                <Chip
                  key={p.type}
                  selected={type === p.type}
                  onClick={() => applyPreset(p.type, p.label)}
                  className="max-sm:h-12"
                >
                  {p.label}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextField
            id="acc-name"
            className="md:col-span-2"
            label="Nom du compte"
            value={name}
            onChange={e => {
              setName(e.target.value);
              touch('name');
            }}
            placeholder={`${ACCOUNT_TYPE_LABELS[type]}${institution ? ` - ${institution}` : ''}`}
          />
          <TextField
            id="acc-type"
            label="Type"
            render={p => (
              <select
                id={p.id}
                aria-describedby="acc-type-tax"
                value={type}
                onChange={e => {
                  setType(e.target.value as AccountType);
                  touch('type');
                }}
                className={p.className}
              >
                {Object.values(AccountType).map(t => (
                  <option key={t} value={t}>
                    {ACCOUNT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            )}
          />
          <TextField
            id="acc-bank"
            label={toRecover ? "Qui garde l'argent *" : 'Banque *'}
            placeholder={toRecover ? 'Propriétaire, agence…' : undefined}
            value={institution}
            onChange={e => {
              setInstitution(e.target.value);
              touch('institution');
            }}
            required
            autoComplete="off"
          />
          <p id="acc-type-tax" className="md:col-span-2 text-xs text-on-surface-variant flex items-start gap-1.5 -mt-1">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
            <span>{taxText}</span>
          </p>
        </div>

        <fieldset className={sectionClass}>
          <legend className="px-1 text-sm font-medium text-on-surface flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" aria-hidden="true" />{' '}
            {showParental ? 'Répartition du capital' : 'Montant'}
          </legend>
          <div className={`grid grid-cols-1 ${showParental ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
            <TextField
              label={showParental ? 'Solde total' : 'Solde'}
              render={p => (
                <NumberInput
                  id={p.id}
                  describedBy={p.describedBy}
                  value={totalAmount}
                  emptyBehavior="keep"
                  onUnreadableChange={bad => setFieldUnreadable('total', bad)}
                  onChange={v => {
                    setTotalAmount(v);
                    touch(showParental ? 'total' : 'owned');
                  }}
                  min={0}
                  suffix="€"
                  className={`${p.className} tabular-nums`}
                />
              )}
            />
            {/* En solo, tout est à vous : un seul champ. */}
            {showParental && (
              <>
                <TextField
                  label="Part des parents"
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      value={parentalCapital}
                      emptyBehavior="keep"
                      onUnreadableChange={bad => setFieldUnreadable('parental', bad)}
                      onChange={v => {
                        setParentalCapital(v);
                        touch('parental');
                      }}
                      min={0}
                      suffix="€"
                      className={`${p.className} tabular-nums text-parents`}
                    />
                  )}
                />
                <TextField
                  label="Votre part"
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={ownedNegative}
                      value={ownedAmount}
                      emptyBehavior="keep"
                      onUnreadableChange={bad => setFieldUnreadable('owned', bad)}
                      onChange={handleOwnedChange}
                      min={0}
                      suffix="€"
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
              </>
            )}
          </div>
          {ownedNegative && (
            <p role="alert" className="text-sm font-medium text-error">
              Le solde total est inférieur à la part des parents : votre part serait négative. Corrigez le total ou la
              part des parents.
            </p>
          )}
          {initialData && (
            <p className="text-xs text-on-surface-variant">
              Un écart de solde saisi ici est enregistré comme une correction, qui ne compte pas comme épargne. Pour un
              versement ou des intérêts, passez plutôt par « Actualiser ».
            </p>
          )}
        </fieldset>

        {!toRecover && (
          <fieldset className={sectionClass}>
            <legend className="px-1 text-sm font-medium text-on-surface">
              {market ? 'Rendement et versements' : 'Taux et plafond'}
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <TextField
                  label={
                    assumedRateField
                      ? 'Rendement annuel supposé'
                      : type === AccountType.ASSURANCE_VIE
                        ? 'Taux servi (fonds euros)'
                        : upcoming
                          ? 'Dernier taux noté'
                          : 'Taux actuel'
                  }
                  supporting={rateSupporting}
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      value={interestRateVal ?? Number.NaN}
                      min={0}
                      max={20}
                      maxMessage="Le taux doit être compris entre 0 et 20 %."
                      unreadableMessage="Taux non reconnu : écrivez par exemple 2,5."
                      decimals={4}
                      suffix="%"
                      placeholder={market ? 'Vide : performance observée' : '0'}
                      onChange={v => {
                        setRateUnreadable(undefined);
                        setInterestRateVal(v);
                        touch('interestRate');
                      }}
                      proposal={{
                        typed: interestRateVal !== null,
                        unreadable: rateUnreadable,
                        onEmpty: () => {
                          setRateUnreadable(undefined);
                          setInterestRateVal(null);
                          touch('interestRate');
                        },
                        onUnreadable: text => {
                          setRateUnreadable(text);
                          touch('interestRate');
                        },
                      }}
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
                {rateChanged && (
                  <TextField
                    className="mt-3"
                    label="Nouveau taux à partir du"
                    type="date"
                    value={rateEffectiveDate}
                    onChange={e => {
                      setRateEffectiveDate(e.target.value);
                      touch('interestRate');
                    }}
                  />
                )}
              </div>
              {hasCeiling(type) && (
                <TextField
                  label={legal > 0 ? 'Plafond personnel (facultatif)' : 'Plafond (facultatif)'}
                  error={
                    ceilingAboveLaw
                      ? `La loi s'arrête à ${legalEUR(legal)}. Si ce plafond a changé, corrigez-le dans Paramètres.`
                      : undefined
                  }
                  supporting={
                    legal > 0
                      ? `Vide : plafond légal, ${legalEUR(legal)}, suivi tout seul s'il change.${type === AccountType.PEL || type === AccountType.CEL ? ` Il porte sur les versements ; les intérêts peuvent le dépasser.${type === AccountType.PEL ? ' Pécule ne compte pas ceux que vous avez notés.' : ''}` : ''}`
                      : undefined
                  }
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      value={ceiling ?? NaN}
                      emptyBehavior="none"
                      placeholder={legal > 0 ? legal.toLocaleString('fr-FR') : undefined}
                      onUnreadableChange={bad => setFieldUnreadable('ceiling', bad)}
                      onChange={v => {
                        setCeiling(Number.isNaN(v) ? null : v);
                        touch('ceiling');
                      }}
                      min={0}
                      suffix="€"
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
              )}
              {showFee && (
                <TextField
                  label="Frais de gestion annuels"
                  supporting="Facultatif. Le taux servi d'un fonds euros est déjà net de frais : laissez vide. Pour des unités de compte, indiquez les frais du contrat (souvent 0,5 à 0,85 %)."
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      value={managementFeeVal ?? Number.NaN}
                      min={0}
                      max={10}
                      maxMessage="Les frais de gestion doivent être compris entre 0 et 10 %."
                      unreadableExample="0,6"
                      decimals={4}
                      suffix="%"
                      placeholder="0"
                      onChange={v => {
                        setFeeUnreadable(undefined);
                        setManagementFeeVal(v);
                        touch('managementFee');
                      }}
                      proposal={{
                        typed: managementFeeVal !== null,
                        unreadable: feeUnreadable,
                        onEmpty: () => {
                          setFeeUnreadable(undefined);
                          setManagementFeeVal(null);
                          touch('managementFee');
                        },
                        onUnreadable: text => {
                          setFeeUnreadable(text);
                          touch('managementFee');
                        },
                      }}
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
              )}
              {type === AccountType.ASSURANCE_VIE && (
                <TextField
                  id="acc-eurofund"
                  label="Part en fonds euros"
                  supporting="Facultatif. Sur le fonds euros, les prélèvements sociaux sont déjà retenus chaque année : un retrait ne les redoit pas. 100 si tout est en fonds euros."
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      value={euroFundPctVal ?? Number.NaN}
                      min={0}
                      max={100}
                      maxMessage="La part en fonds euros doit être comprise entre 0 et 100 %."
                      unreadableExample="100"
                      suffix="%"
                      placeholder="100"
                      onChange={v => {
                        setEuroFundUnreadable(undefined);
                        setEuroFundPctVal(v);
                        touch('euroFundPct');
                      }}
                      proposal={{
                        typed: euroFundPctVal !== null,
                        unreadable: euroFundUnreadable,
                        onEmpty: () => {
                          setEuroFundUnreadable(undefined);
                          setEuroFundPctVal(null);
                          touch('euroFundPct');
                        },
                        onUnreadable: text => {
                          setEuroFundUnreadable(text);
                          touch('euroFundPct');
                        },
                      }}
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
              )}
              {showDeposits && (
                <TextField
                  className="md:col-span-2"
                  label="Versements cumulés"
                  supporting={
                    depositsUnreadable === undefined && totalDepositsVal !== null && totalAmount > 0 ? (
                      <>
                        Plus-value latente :{' '}
                        <b className="font-medium">{formatEUR(totalAmount - totalDepositsVal, 0)}</b>
                        {type === AccountType.PEA && (
                          <>
                            {' '}
                            · reste{' '}
                            {formatEUR(
                              depositRoom({ type, totalAmount, totalDeposits: totalDepositsVal }, fiscalConfig),
                            )}{' '}
                            de versements possibles
                          </>
                        )}
                      </>
                    ) : (
                      "Ce que vous avez versé, hors gains (voir votre relevé). Sert au calcul exact de l'impôt en cas de retrait et du gain."
                    )
                  }
                  render={p => (
                    <NumberInput
                      id={p.id}
                      describedBy={p.describedBy}
                      invalid={p.invalid}
                      value={totalDepositsVal ?? Number.NaN}
                      min={0}
                      unreadableExample="4 000"
                      suffix="€"
                      placeholder="Inconnu"
                      onChange={v => {
                        setDepositsUnreadable(undefined);
                        setTotalDepositsVal(v);
                        touch('totalDeposits');
                      }}
                      proposal={{
                        typed: totalDepositsVal !== null,
                        unreadable: depositsUnreadable,
                        onEmpty: () => {
                          setDepositsUnreadable(undefined);
                          setTotalDepositsVal(null);
                          touch('totalDeposits');
                        },
                        onUnreadable: text => {
                          setDepositsUnreadable(text);
                          touch('totalDeposits');
                        },
                      }}
                      className={`${p.className} tabular-nums`}
                    />
                  )}
                />
              )}
              {depositsMoved !== 0 && (
                <div className="md:col-span-2 space-y-2">
                  <SegmentedButton
                    label="Ce changement"
                    value={depositsChange}
                    onChange={setDepositsChange}
                    options={[
                      { value: 'correction', label: 'Correction du chiffre' },
                      { value: 'cash', label: depositsMoved > 0 ? 'Vrai versement' : 'Vrai retrait' },
                    ]}
                  />
                  <p role="status" className="text-sm text-on-surface-variant">
                    {depositsChange === 'correction'
                      ? "Ce chiffre est seulement corrigé : rien n'est ajouté à votre épargne, ni retiré."
                      : depositsMoved > 0
                        ? `Un versement de ${cashText} sera noté aujourd'hui et compté dans votre épargne.`
                        : `Un retrait de ${cashText} sera noté aujourd'hui et déduit de votre épargne : il emporte aussi sa part de gains.`}
                    {depositsChange === 'cash' &&
                      valueMove !== 0 &&
                      ` Avec le solde écrit plus haut, le placement aura ${valueMove > 0 ? 'gagné' : 'perdu'} ${formatEUR(Math.abs(valueMove), 2)}.`}
                  </p>
                </div>
              )}
            </div>
          </fieldset>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {toRecover && (
            <TextField
              label="À réclamer le (facultatif)"
              type="date"
              value={contractEndDate}
              onChange={e => {
                setContractEndDate(e.target.value);
                touch('contractEndDate');
              }}
              supporting="Pécule vous le rappelle deux semaines avant, puis ce jour-là."
            />
          )}
          <TextField
            label={toRecover ? 'Versé le' : "Date d'ouverture"}
            type="date"
            value={openingDate}
            onChange={e => {
              setOpeningDate(e.target.value);
              touch('openingDate');
            }}
            error={openingAhead ? "Cette date n'est pas encore passée." : undefined}
          />
          {type === AccountType.PEE && (
            <TextField
              label="Fin du contrat"
              type="date"
              value={contractEndDate}
              onChange={e => {
                setContractEndDate(e.target.value);
                touch('contractEndDate');
              }}
            />
          )}
          {type === AccountType.COMPTE_A_TERME && (
            <TextField
              label="Échéance"
              type="date"
              value={contractEndDate}
              onChange={e => {
                setContractEndDate(e.target.value);
                touch('contractEndDate');
              }}
              supporting="Jusqu'à cette date, l'argent est compté comme bloqué."
            />
          )}
        </div>

        {type === AccountType.AUTRE && (
          <label className={checkboxRow}>
            <input
              type="checkbox"
              className="mt-0.5 w-5 h-5 shrink-0 accent-primary"
              checked={blocked}
              onChange={e => {
                setBlocked(e.target.checked);
                touch('blocked');
              }}
            />
            <span>
              <span className="font-medium">Argent bloqué</span> : il ne peut pas être retiré pour l'instant (compté à
              part dans « Bloqué » sur l'Accueil).
            </span>
          </label>
        )}

        <div className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-on-surface">Compte détenu à l'étranger ?</p>
            <SegmentedButton<'yes' | 'no' | 'unset'>
              label="Compte détenu à l'étranger"
              options={[
                { value: 'yes', label: 'Oui' },
                { value: 'no', label: 'Non' },
              ]}
              value={heldAbroadValue === undefined ? 'unset' : heldAbroadValue ? 'yes' : 'no'}
              onChange={v => {
                setHeldAbroad(v === 'yes');
                touch('heldAbroad');
              }}
            />
          </div>
          <p className="text-xs text-on-surface-variant">
            {type === AccountType.CRYPTO
              ? "Plateforme établie hors de France (Binance, Coinbase, Kraken… : vérifiez le pays dans leurs conditions). Le compte se déclare chaque année avec vos revenus (formulaire 3916-bis), même sans vente. Un portefeuille que vous gardez vous-même n'est pas concerné."
              : "Banque en ligne, néobanque ou courtier établi hors de France : si l'IBAN ne commence pas par FR, le compte est sûrement à l'étranger. Il se déclare chaque année avec vos revenus (formulaire 3916), même sans opération."}
          </p>
          {abroadToCheck && (
            <p className="text-xs font-medium text-on-surface">
              Pas encore précisé : l'aide à la déclaration vous demandera de vérifier ce compte.
            </p>
          )}
        </div>

        <div>
          <p className="text-sm font-medium text-on-surface-variant mb-2 flex items-center gap-1.5">
            <Tag className="w-4 h-4" aria-hidden="true" /> Étiquettes (libres)
          </p>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-2 mb-2" aria-label="Étiquettes du compte">
              {tags.map(t => (
                <li
                  key={t}
                  className="inline-flex items-center gap-1 h-8 max-sm:h-12 pl-3 pr-1 rounded-sm border border-outline text-sm font-medium text-on-surface-variant"
                >
                  {t}
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    aria-label={`Retirer l'étiquette ${t}`}
                    className="w-8 h-8 max-sm:w-11 max-sm:h-11 inline-flex items-center justify-center rounded-full hover:bg-on-surface/8"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2">
            <TextField
              className="flex-1"
              label="Nouvelle étiquette"
              value={tagInput}
              onChange={e => setTagInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder="Ex : Précaution, Voyage, Apport…"
              aria-describedby="acc-tags-help"
            />
            <Button type="button" variant="tonal" onClick={addTag} className="h-14">
              Ajouter
            </Button>
          </div>
          <p id="acc-tags-help" className="mt-1 px-4 text-xs text-on-surface-variant">
            Une étiquette par projet (voyage, apport…) : « Mes comptes » affiche le total mis de côté pour chacune.
          </p>
        </div>

        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:static flex justify-end items-center gap-3 bg-surface-container-lowest/95 dark:bg-surface-container-low/95 py-3 -mx-2 px-2 rounded-xl">
          {whyDisabled && (
            <p id="acc-why" className="flex-1 min-w-0 text-sm text-on-surface-variant">
              {whyDisabled}
            </p>
          )}
          {onCancel && (
            <Button type="button" variant="text" onClick={onCancel}>
              Annuler
            </Button>
          )}
          <Button
            type="submit"
            className="px-10"
            disabled={whyDisabled !== null}
            aria-describedby={whyDisabled ? 'acc-why' : undefined}
          >
            Enregistrer
          </Button>
        </div>
      </form>
    </Card>
  );
};
