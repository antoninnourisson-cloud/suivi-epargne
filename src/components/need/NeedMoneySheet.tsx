// « J'ai besoin d'argent : où le prendre ? » (phase 8, rituel 2), chargé à la demande depuis
// le bouton « Mouvement » et Comptes › Mouvements. Deux temps, téléphone d'abord :
//  1. le montant et le jour du besoin (aujourd'hui par défaut) ;
//  2. la proposition (lib/needMoney) : « Prendre 800 € sur le Livret A », le moins cher
//     d'abord, chaque ligne avec son coût en euros (intérêts perdus d'ici la fin de l'année,
//     impôt d'un placement, ou « rien »), le meilleur jour pour un livret, la phrase de
//     précaution et ce qui manque si votre épargne ne suffit pas. Lignes modifiables (compte,
//     montant). Aujourd'hui : « Enregistrer » vire chaque montant sur le compte courant, en une
//     fois (un seul « Annuler ») ; plus tard : « Prévoir le retrait » crée la tâche de l'Accueil.
import { clockMs } from '../../lib/clock';
import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, CalendarClock, Lightbulb, Plus, Trash2, Wallet } from 'lucide-react';
import type {
  FiscalConfig,
  GlobalAppData,
  PlannedWithdrawal,
  PlannedWithdrawalLine,
  SavingsAccount,
} from '../../types';
import type { EmergencyFund } from '../../lib/planning';
import {
  bestWithdrawalDay,
  needSources,
  planNeed,
  reserveTouched,
  plannedDay,
  precautionAfter,
  precautionState,
  withdrawalCost,
  type WithdrawalCost,
} from '../../lib/needMoney';
import { hasParentalCapital } from '../../lib/parentalMode';
import { payAccountOf } from '../../lib/payDistribution';
import { localTodayISO, parseISODate, isISODay } from '../../lib/dates';
import { parseFrenchNumber } from '../../lib/numbers';
import { EPS, round2 } from '../../lib/money';
import { elideLe, formatEUR, frenchDay, toInputAmount } from '../../lib/format';
import { Modal } from '../Modal';
import { useChanged, useCloseGuard } from '../useCloseGuard';
import { Button, Chip, fieldClass, SheetFooter, TextField, SheetHeader, Notice } from '../ui';

/** Parcours ouvert pour une envie d'achat (onglet Envies) : montant prérempli, rappel du nom, et suite à donner. */
export interface NeedPrefill {
  amount: number;
  /** Nom de l'envie, rappelé en tête du parcours. */
  label: string;
  /** Appelé quand le parcours se termine par un retrait enregistré ou prévu (jamais si on abandonne),
   *  avec le montant finalement demandé (il a pu être modifié dans le parcours). */
  onDone?: (amount: number) => void;
}

export interface NeedMoneySheetProps {
  accounts: SavingsAccount[];
  config: GlobalAppData['config'];
  fiscalConfig: FiscalConfig;
  /** Jauge de précaution de l'Accueil (useDerivedData) : absente sans dépenses connues. */
  emergency: EmergencyFund | null;
  /** Somme réservée au prêt étudiant (lib/loan) : jamais proposée ici. */
  loanReserve?: number;
  onClose: () => void;
  /** Besoin d'aujourd'hui : les retraits enregistrés en une fois ; refus renvoyé, sinon `null`. */
  onRecord: (lines: PlannedWithdrawalLine[], date: string) => string | null;
  /** Besoin futur : le retrait prévu (tâche de l'Accueil le jour venu). */
  onPlan: (plan: PlannedWithdrawal) => void;
  /** Montant et nom préremplis (« Je l'achète » d'une envie) ; absent : le parcours habituel. */
  prefill?: NeedPrefill;
}

interface Row {
  id: string;
  accountId: string;
  amount: string;
}

/** Montants proposés d'un toucher ; le champ reste libre. */
const QUICK_AMOUNTS = [200, 500, 1000];
const parseAmount = (text: string): number | null => {
  const v = parseFrenchNumber(text);
  return v !== null && v >= 0 ? round2(v) : null;
};
const dayOf = (iso: string) => frenchDay(parseISODate(iso));

/** Coût d'une ligne, en mots et en euros. */
const costText = (c: WithdrawalCost): string => {
  const parts: string[] = [];
  if (c.lostInterest >= 0.5)
    parts.push(`environ ${formatEUR(c.lostInterest, 0)} d'intérêts perdus d'ici la fin de l'année`);
  if (c.tax >= 0.5) parts.push(`environ ${formatEUR(c.tax, 0)} d'impôt et de prélèvements sociaux`);
  if (!c.taxKnown) parts.push("l'impôt n'est pas connu : renseignez les versements cumulés du compte");
  return parts.length > 0 ? `Coût : ${parts.join(', ')}.` : 'Coût : rien.';
};

export const NeedMoneySheet: React.FC<NeedMoneySheetProps> = ({
  accounts,
  config,
  fiscalConfig,
  emergency,
  loanReserve = 0,
  onClose,
  onRecord,
  onPlan,
  prefill,
}) => {
  const today = localTodayISO();
  const [step, setStep] = useState<1 | 2>(1);
  const [amountText, setAmountText] = useState(prefill ? toInputAmount(prefill.amount) : '');
  const [needDate, setNeedDate] = useState(today);
  const [rows, setRows] = useState<Row[]>([]);
  const [missing, setMissing] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  /** Besoin (montant et jour) pour lequel les lignes ont été proposées. */
  const [plannedFor, setPlannedFor] = useState<string | null>(null);
  const [rowsEdited, setRowsEdited] = useState(false);

  const changed = useChanged([amountText.trim(), needDate]);
  const guard = useCloseGuard({ dirty: changed || rowsEdited, onClose });

  const amount = parseAmount(amountText);
  const dateOk = isISODay(needDate) && needDate >= today;
  const step1Ok = amount !== null && amount > 0 && dateOk;
  const future = needDate > today;
  const sources = useMemo(
    () => needSources(accounts, fiscalConfig, parseISODate(today)),
    [accounts, fiscalConfig, today],
  );
  const dest = payAccountOf({ accounts, config });
  const withParents = hasParentalCapital(accounts);

  const propose = () => {
    if (!step1Ok) return;
    // Retour à la saisie sans rien y changer : les lignes corrigées sont retrouvées.
    const need = `${amount} ${needDate}`;
    if (need !== plannedFor) {
      const plan = planNeed(accounts, fiscalConfig, amount!, today, needDate, loanReserve);
      setRows(plan.lines.map((l, i) => ({ id: `r${i}`, accountId: l.accountId, amount: toInputAmount(l.amount) })));
      setMissing(plan.missing);
      setPlannedFor(need);
      setRowsEdited(false);
    }
    setError(null);
    setStep(2);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  // Lignes saisies : montant lu, compte, coût au jour conseillé, somme demandée par compte.
  const parsed = rows.map(r => ({
    row: r,
    account: accounts.find(a => a.id === r.accountId),
    value: parseAmount(r.amount),
  }));
  const takenByAccount = new Map<string, number>();
  const rowsPerAccount = new Map<string, number>();
  for (const p of parsed) {
    if (p.account && p.value !== null && p.value > 0) {
      takenByAccount.set(p.account.id, round2((takenByAccount.get(p.account.id) ?? 0) + p.value));
      rowsPerAccount.set(p.account.id, (rowsPerAccount.get(p.account.id) ?? 0) + 1);
    }
  }
  const lines: PlannedWithdrawalLine[] = parsed
    .filter(p => p.account && p.value !== null && p.value > 0)
    .map(p => ({ accountId: p.row.accountId, amount: p.value! }));
  const day = plannedDay(lines, accounts, today, needDate);
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const rowsOk =
    parsed.every(
      p =>
        p.value !== null &&
        (!p.account ||
          (p.value <= p.account.ownedAmount + EPS &&
            (takenByAccount.get(p.account.id) ?? 0) <= p.account.ownedAmount + EPS)),
    ) && lines.length > 0;
  const whyStep1 = step1Ok
    ? null
    : amount === null || amount <= 0
      ? 'Indiquez le montant dont vous avez besoin.'
      : needDate === ''
        ? 'Indiquez pour quand il vous faut cet argent.'
        : "Choisissez aujourd'hui ou un jour à venir.";
  const whyRows = rowsOk
    ? null
    : parsed.some(p => p.value === null)
      ? 'Indiquez un montant sur chaque ligne, ou retirez la ligne.'
      : lines.length === 0
        ? 'Indiquez au moins un montant à retirer.'
        : 'Une ligne dépasse ce que vous avez sur ce compte.';
  const fromLoan = reserveTouched(accounts, fiscalConfig, lines, loanReserve, today);
  const precaution = precautionAfter(accounts, lines, emergency);
  const precautionKept = (() => {
    const p = precautionState(accounts, lines, emergency);
    return !!p && p.after >= p.target - EPS;
  })();
  // Ce qui restera à vous, compte par compte (deux lignes sur le même compte s'additionnent, jamais négatif).
  const left = accounts
    .map(a => ({ name: a.name, taken: takenByAccount.get(a.id) ?? 0, owned: a.ownedAmount }))
    .filter(x => x.taken > 0)
    .map(x => ({ name: x.name, amount: Math.max(0, round2(x.owned - x.taken)) }));
  // Conseil des quinzaines : ce que le jour conseillé fait garder, face à un retrait aujourd'hui.
  const quinzaineGain =
    future && day < needDate
      ? lines.reduce((s, l) => {
          const a = accounts.find(x => x.id === l.accountId)!;
          if (bestWithdrawalDay(a, l.amount, today, needDate) !== day) return s;
          return (
            s +
            withdrawalCost(a, l.amount, fiscalConfig, today).lostInterest -
            withdrawalCost(a, l.amount, fiscalConfig, day).lostInterest
          );
        }, 0)
      : 0;

  const patchRow = (id: string, patch: Partial<Row>) => {
    setError(null);
    setRowsEdited(true);
    setRows(list => list.map(r => (r.id === id ? { ...r, ...patch } : r)));
  };
  const addRow = () => {
    const free = sources.find(a => !rows.some(r => r.accountId === a.id)) ?? sources[0];
    if (!free) return;
    setRowsEdited(true);
    setRows(list => [...list, { id: `r${clockMs()}`, accountId: free.id, amount: '' }]);
  };

  const submit = () => {
    if (!rowsOk) return;
    if (!future) {
      const refused = onRecord(lines, today);
      if (refused) {
        setError(refused);
        return;
      }
    } else {
      onPlan({ id: crypto.randomUUID(), date: day, needDate, lines });
    }
    // Envie d'achat : retrait enregistré ou prévu, l'envie peut passer dans « Achetées ».
    prefill?.onDone?.(amount ?? prefill.amount);
    onClose();
  };

  const heading = (text: string) => <SheetHeader title={text} titleRef={headingRef} onClose={guard.close} />;

  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label="J'ai besoin d'argent"
        variant="page"
        closeOnScrim={false}
        onBack={step === 2 ? () => setStep(1) : undefined}
        className="sm:max-w-xl p-4 sm:p-6"
      >
        {step === 1 && (
          <>
            {heading("J'ai besoin d'argent")}
            {prefill && <p className="text-sm font-medium text-on-surface mb-5">Pour votre envie : {prefill.label}.</p>}
            <p className="text-sm text-on-surface-variant mb-5">
              Pécule cherche où le prendre en coûtant le moins : vos livrets d'abord, puis seulement si besoin
              l'assurance vie et le PEA.{withParents && " La part de vos parents n'est jamais touchée."}
            </p>
            <div className="space-y-5">
              <TextField
                label="Montant dont j'ai besoin"
                inputMode="decimal"
                value={amountText}
                onChange={e => setAmountText(e.target.value)}
                suffix="€"
                placeholder="800"
                error={
                  amountText.trim() !== '' && amount === null ? 'Montant non reconnu (exemple : 1 234,56)' : undefined
                }
              />
              <div role="group" aria-label="Montants rapides" className="flex flex-wrap gap-2 -mt-2">
                {QUICK_AMOUNTS.map(v => (
                  <Chip key={v} selected={amount === v} onClick={() => setAmountText(toInputAmount(v))}>
                    {formatEUR(v, 0)}
                  </Chip>
                ))}
              </div>
              <TextField
                label="Pour le"
                type="date"
                value={needDate}
                min={today}
                onChange={e => setNeedDate(e.target.value)}
                error={needDate !== '' && !dateOk ? "Choisissez aujourd'hui ou un jour à venir." : undefined}
                supporting={
                  dateOk && future ? "Pécule vous rappellera le retrait sur l'Accueil, au meilleur jour." : undefined
                }
              />
            </div>
            <SheetFooter reason={whyStep1}>
              <Button variant="text" onClick={guard.close}>
                Annuler
              </Button>
              <Button onClick={propose} disabled={!step1Ok}>
                Voir où le prendre
              </Button>
            </SheetFooter>
          </>
        )}

        {step === 2 && (
          <>
            {heading(`Où prendre ${formatEUR(amount ?? 0)}`)}
            {rows.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                {sources.length > 0 && loanReserve > 0
                  ? 'Votre épargne disponible est réservée à votre prêt étudiant. Pour en prendre quand même une partie, « Autre compte ».'
                  : `Aucun livret, assurance vie ou PEA de plus de ${fiscalConfig.legalMaturity.pea} ans n'a d'argent à vous : rien à proposer.`}
              </p>
            ) : (
              <ul className="divide-y divide-outline-variant" aria-label="Retraits proposés">
                {parsed.map(({ row, account, value }, i) => {
                  const accountTaken = account ? (takenByAccount.get(account.id) ?? 0) : 0;
                  const multiRowOverflow =
                    !!account && (rowsPerAccount.get(account.id) ?? 0) > 1 && accountTaken > account.ownedAmount + EPS;
                  const tooMuch =
                    !!account && ((value !== null && value > account.ownedAmount + EPS) || multiRowOverflow);
                  const cost =
                    account && value !== null && value > 0 && !tooMuch
                      ? withdrawalCost(account, value, fiscalConfig, future ? day : today)
                      : null;
                  const takenElsewhere = new Set(rows.filter(r => r.id !== row.id).map(r => r.accountId));
                  const rowSources = sources.filter(a => a.id === row.accountId || !takenElsewhere.has(a.id));
                  return (
                    <li key={row.id} className="py-3">
                      <p className="text-sm font-medium text-on-surface">
                        {account && value
                          ? `Prendre ${formatEUR(value)} sur ${elideLe(account.name)}`
                          : 'Ligne à compléter'}
                      </p>
                      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2 items-start">
                        <select
                          aria-label={`Compte de la ligne ${i + 1}`}
                          value={row.accountId}
                          onChange={e => patchRow(row.id, { accountId: e.target.value })}
                          className={`${fieldClass} h-12!`}
                        >
                          {rowSources.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({formatEUR(a.ownedAmount, 0)} à vous)
                            </option>
                          ))}
                        </select>
                        <div className="relative w-32">
                          <input
                            aria-label={`Montant de la ligne ${i + 1}`}
                            inputMode="decimal"
                            value={row.amount}
                            onChange={e => patchRow(row.id, { amount: e.target.value })}
                            aria-invalid={tooMuch || value === null ? true : undefined}
                            className={`${fieldClass} h-12! pr-8 tabular-nums`}
                          />
                          <span
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
                            aria-hidden="true"
                          >
                            €
                          </span>
                        </div>
                      </div>
                      <p
                        className={`mt-1 text-xs ${tooMuch || value === null ? 'text-error' : 'text-on-surface-variant'}`}
                      >
                        {value === null
                          ? 'Montant non reconnu (exemple : 1 234,56)'
                          : multiRowOverflow
                            ? `${account!.name} : ${formatEUR(accountTaken)} demandés, ${formatEUR(account!.ownedAmount)} à vous.`
                            : tooMuch
                              ? `Votre part sur ce compte est de ${formatEUR(account!.ownedAmount)}.`
                              : cost
                                ? costText(cost)
                                : ''}
                      </p>
                      {rows.length > 1 && (
                        <Button
                          variant="text"
                          size="sm"
                          onClick={() => {
                            setRowsEdited(true);
                            setRows(list => list.filter(r => r.id !== row.id));
                          }}
                          className="-ml-3 mt-1"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" /> Retirer cette ligne
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {sources.length > rows.length && (
              <Button variant="text" size="sm" onClick={addRow} className="-ml-3 mt-1">
                <Plus className="w-4 h-4" aria-hidden="true" /> Autre compte
              </Button>
            )}

            <div className="mt-4 space-y-3 text-sm">
              {missing > EPS && (
                <Notice role="status" tone="attention">
                  <p>
                    Votre épargne disponible ne suffit pas : il manque {formatEUR(missing)}.{' '}
                    {withParents ? "La part de vos parents et l'épargne bloquée" : "L'épargne bloquée"} (retraite, PEL,
                    épargne salariale…) {withParents ? 'ne sont pas proposées' : "n'est pas proposée"}.
                  </p>
                </Notice>
              )}
              {lines.length > 0 && amount !== null && Math.abs(total - amount) >= 0.005 && missing <= EPS && (
                <p className="text-on-surface-variant">
                  Ces lignes font {formatEUR(total)}, pour un besoin de {formatEUR(amount)}.
                </p>
              )}
              {quinzaineGain >= 0.5 && (
                <Notice icon={Lightbulb}>
                  <p>
                    Le meilleur jour : le {dayOf(day)}. Retiré ce jour-là plutôt qu'aujourd'hui, l'argent garde environ{' '}
                    {formatEUR(quinzaineGain, 0)} d'intérêts : un livret compte par quinzaine, du 1er au 15 et du 16 à
                    la fin du mois.
                  </p>
                </Notice>
              )}
              {rowsOk && (
                <p role="status" className="text-on-surface">
                  Il vous restera{' '}
                  {left
                    .map(
                      (x, i) =>
                        `${i === 0 ? '' : i === left.length - 1 ? ' et ' : ', '}${formatEUR(x.amount)} sur ${elideLe(x.name)}`,
                    )
                    .join('')}
                  .{precautionKept && ' Votre épargne de précaution reste atteinte.'}
                </p>
              )}
              {missing > EPS && loanReserve > 0 && fromLoan === 0 && (
                <p className="text-on-surface-variant">
                  Les {formatEUR(loanReserve)} réservés à votre prêt étudiant ne sont pas proposés.
                </p>
              )}
              {fromLoan > 0 && (
                <Notice role="status" tone="attention">
                  <p>Ces lignes prennent {formatEUR(fromLoan)} sur la somme réservée à votre prêt étudiant.</p>
                </Notice>
              )}
              {precaution && (
                <Notice role="status">
                  <p>
                    Votre épargne de précaution passera à {formatEUR(precaution.after, 0)}, sous son objectif de{' '}
                    {formatEUR(precaution.target, 0)}.
                  </p>
                </Notice>
              )}
              {lines.length > 0 && (
                <p className="text-on-surface-variant">
                  {dest
                    ? `Chaque montant sera viré sur ${dest.name}.`
                    : 'Pas de compte courant : chaque montant sera noté comme un retrait.'}
                  {future &&
                    ` Pécule vous le rappellera sur l'Accueil le ${dayOf(day)}, pour votre besoin du ${dayOf(needDate)}.`}
                </p>
              )}
            </div>

            {error && (
              <Notice tone="error" className="mt-4">
                {error}
              </Notice>
            )}
            <SheetFooter reason={whyRows}>
              <Button variant="text" onClick={() => setStep(1)} className="mr-auto -ml-3">
                <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Retour
              </Button>
              <Button onClick={submit} disabled={!rowsOk}>
                {future ? (
                  <>
                    <CalendarClock className="w-4 h-4" aria-hidden="true" /> Prévoir le retrait
                  </>
                ) : (
                  <>
                    <Wallet className="w-4 h-4" aria-hidden="true" /> Enregistrer
                  </>
                )}
              </Button>
            </SheetFooter>
          </>
        )}
      </Modal>
      {guard.question}
    </>
  );
};
