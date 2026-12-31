// ================================================
// FILE: src/components/pilot/usePayReceivedForm.ts
// État et calculs de la feuille « J'ai reçu ma paie » (PayReceivedSheet) : étapes, montants,
// solde du compte courant, répartition, lignes cochées, enregistrement. Extrait tel quel de la
// feuille, qui ne garde que l'affichage ; voir l'en-tête de PayReceivedSheet pour le déroulé.
// ================================================
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type ExtraNature,
  type GlobalAppData,
  type PayBalance,
  type PayChecklistLine,
  type PayslipRecord,
} from '../../types';
import { withClosedAccounts } from '../../lib/closedAccounts';
import { advancesMatching, total as totalOf, workAdvancesFor } from '../../lib/advances';
import { extraNatureOf } from '../../lib/extraNature';
import type { RecordPayInput } from '../../lib/commands';
import { computeMonthlyPay, isSavingsAccount, PAY_LOAN_LINE, storedPayLines } from '../../lib/finance';
import { knownDebits } from '../../lib/knownDebits';
import {
  allocationSentence,
  balanceIncludesPay,
  beforePay,
  currentAccountPrefill,
  recommendPayDistribution,
} from '../../lib/payDistribution';
import { currentSavingsMonth, payYearOf, savingsMonthOf } from '../../lib/payCalendar';
import { isPayReviewDone, liveDone, payslipForMonth, payslipPeriodOf, suggestedPayKind } from '../../lib/payRecords';
import { loanReserveOut } from '../../lib/loan';
import {
  computeGoodMonths,
  computePayReview,
  loanReserveMoves,
  motivationSettings,
  type PayReview,
} from '../../lib/motivation';
import { localTodayISO, parseISODate } from '../../lib/dates';
import { parseFrenchNumber } from '../../lib/numbers';
import { round2 } from '../../lib/money';
import { formatEUR, formatMonth, frenchDay, toInputAmount } from '../../lib/format';
import { livePayBar, lowerSavings, payBarParts, savingsNoteOf } from '../../lib/pilotView';
import type { PayPrefill } from './paySheetRequest';
import { usePayslipImport } from '../payslips/usePayslipImport';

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

type Step = 0 | 1 | 2;
interface RowState {
  checked: boolean;
  amount: string;
  accountId?: string;
  already: boolean;
}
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
export interface AddedRow {
  id: string;
  accountId: string;
  amount: string;
  checked: boolean;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const parseAmount = (text: string): number | null => {
  const v = parseFrenchNumber(text);
  return v !== null && v >= 0 ? v : null;
};
/** « 27 octobre » (avec l'année si ce n'est pas celle d'aujourd'hui). */
export const dayLabel = (iso: string, today: string) => {
  const d = parseISODate(iso);
  return `${frenchDay(d)}${iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`;
};
/** Mois d'épargne en toutes lettres (avec l'année si ce n'est pas celle d'aujourd'hui). */
export const monthLabel = (key: string, today: string) => formatMonth(key, key.slice(0, 4) !== today.slice(0, 4));
/** Solde du compte courant : peut être négatif (« −50 », signe moins typographique accepté). */
const parseBalance = (text: string): number | null => parseFrenchNumber(text.replace(/[−–]/g, '-'));
const ageLabel = (days: number) => (days <= 0 ? "aujourd'hui" : days === 1 ? 'hier' : `il y a ${days} jours`);

const isFixedLine = (l: PayChecklistLine) =>
  l.kind === 'transfer' && l.key !== 't:projects' && l.key !== 't:leisure' && l.key !== PAY_LOAN_LINE;
const LEISURE_LINE = 't:leisure';
const LEISURE_LABEL = 'Argent plaisir (reste sur le compte courant)';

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

  // Date de réception, commune au bilan et à la paie. Jour de paie déjà passé et paie pas encore
  // déclarée : c'est lui qui est proposé, pas aujourd'hui (paie du 27 notée le 29 : les virements
  // du 28 appartiennent au nouveau mois).
  const calendar = useMemo(
    () => ({ paydayDay: doc.config.paydayDay, payslips: doc.payslips, pays }),
    [doc.config.paydayDay, doc.payslips, pays],
  );
  const openMonth = useMemo(() => currentSavingsMonth(calendar, today), [calendar, today]);
  const duePay =
    (openMonth.source === 'payday' || openMonth.source === 'payslip') &&
    openMonth.key === savingsMonthOf(today, doc.config.paydayDay)
      ? openMonth.start
      : undefined;
  const [receivedOn, setReceivedOn] = useState(existing?.receivedOn ?? prefillPay?.receivedOn ?? duePay ?? today);
  const dateOk = ISO_DAY.test(receivedOn) && !Number.isNaN(parseISODate(receivedOn).getTime());

  // --- Étape 0 : bilan du mois que cette paie termine, s'il reste à valider ---
  // Même calcul que l'Accueil une fois la paie notée : la paie déclarée ici ferme le mois
  // d'épargne en cours à sa date de réception, même versée avant son jour habituel.
  const reviewAt = (on: string): PayReview | undefined => {
    if (existing) return undefined;
    const c = doc.config;
    const motivation = motivationSettings(c);
    if (!motivation.enabled) return undefined;
    const withThisPay = [
      ...pays,
      { id: 'paie-en-cours', receivedOn: on, savingsMonth: savingsMonthOf(on, doc.config.paydayDay) },
    ];
    const accounts = withClosedAccounts(doc);
    const goodMonths = computeGoodMonths({
      accounts,
      today,
      paydayDay: c.paydayDay,
      payslips: doc.payslips,
      pays: withThisPay,
      threshold: motivation.threshold,
      trackingStartISO: c.trackingStartDate,
      respite: c.respiteMonths,
      loan: doc.loan,
    });
    const moves = loanReserveMoves(doc.loan, accounts, today, c.trackingStartDate);
    const r = computePayReview({
      accounts,
      goodMonths,
      today,
      trackingStartISO: c.trackingStartDate,
      pays: withThisPay,
      reserveOut: month =>
        loanReserveOut(doc.loan, month, { paydayDay: c.paydayDay, payslips: doc.payslips, pays: withThisPay }, moves),
    });
    return r && !isPayReviewDone(r.key, c.payReviewsDone, pays) ? r : undefined;
  };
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

  // --- Étape 1 : la paie ---
  const expected = useMemo(() => {
    const v = computeMonthlyPay(doc, payYearOf(doc.config.paydayDay, dateOk ? receivedOn : today));
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }, [doc, dateOk, receivedOn, today]);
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
  const kind: 'extra' | undefined = existing
    ? existing.kind
    : (kindChoice ?? (suggestion === 'extra' ? 'extra' : 'regular')) === 'extra'
      ? 'extra'
      : undefined;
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
  // Le champ montre ce qui est arrivé sur le compte, frais remboursés compris.
  const initialAmount =
    (existing && round2(existing.amount + (existing.reimbursed ?? 0))) ??
    prefillPay?.amount ??
    payslipForMonth(doc.payslips, savingsMonthOf(today, doc.config.paydayDay))?.extracted.netPaid ??
    expected;
  // Argent reçu en plus : le montant part vide (la paie estimée n'a rien à voir avec un remboursement de 40 €).
  // « Ce n'est pas ma paie » (étape du bilan) : rien à valider, le mois continue.
  const startExtra = () => {
    setKindChoice('extra');
    setReceivedOn(today);
    setAmountText('');
    setStep(1);
  };
  const [amountText, setAmountText] = useState(
    !existing && !prefillPay && suggestion === 'extra' ? '' : toInputAmount(Math.round(initialAmount * 100) / 100),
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
  const refundTooHigh = typed !== null && refund > typed;
  const amount = typed === null ? null : round2(Math.max(0, typed - refund));
  // L'écart avec la paie habituelle correspond à ces frais : la phrase le dit.
  const refundGuess =
    kind === 'extra' || typed === null ? [] : advancesMatching(workAdvances, round2(typed - expected));
  const bonusRaw = bonusText.trim() === '' ? 0 : parseAmount(bonusText);
  const bonusTooHigh = amount !== null && bonusRaw !== null && bonusRaw > amount;

  // Compte courant : solde lu maintenant, paie comprise (prérempli si le solde connu est
  // récent). `null` : pas touché, la proposition suit le montant ; '' : « Je ne sais pas ».
  const prefill = useMemo(
    () => currentAccountPrefill(doc, { receivedOn: dateOk ? receivedOn : today, amount: typed ?? 0, today }),
    [doc, receivedOn, dateOk, typed, today],
  );
  const savedBalance = existing?.balance;
  const savedSeenText =
    savedBalance && savedBalance.source !== 'unknown' && savedBalance.seen !== undefined
      ? toInputAmount(savedBalance.seen)
      : '';
  // Paie déjà déclarée : son solde (une ancienne paie sans solde reste à « Je ne sais pas » : même répartition).
  const [balanceText, setBalanceText] = useState<string | null>(existing ? savedSeenText : null);
  const [includesPay, setIncludesPay] = useState(savedBalance ? balanceIncludesPay(savedBalance) : true);
  const balanceShown = balanceText ?? (prefill.seen !== undefined ? toInputAmount(prefill.seen) : '');
  const seenRaw = balanceShown.trim() === '' ? undefined : parseBalance(balanceShown);
  const balanceInvalid = kind !== 'extra' && seenRaw === null;
  const seen = seenRaw ?? undefined;
  // Avec la paie déclarée ici, comme si elle était déjà notée : elle ouvre son mois d'épargne.
  const docWithPay = useMemo(
    () =>
      kind === 'extra' || !dateOk
        ? doc
        : {
            ...doc,
            pays: [
              ...pays.filter(p => p.id !== existing?.id),
              {
                id: existing?.id ?? 'en-cours',
                receivedOn,
                savingsMonth: month,
                amount: amount ?? 0,
                lines: [],
                done: {},
              },
            ],
          },
    [doc, pays, existing?.id, kind, dateOk, receivedOn, month, amount],
  );
  // Jour du solde lu : aujourd'hui s'il est saisi, celui du constat s'il est proposé. Une estimation
  // part d'un solde d'avant la paie : rien n'a pu y être prélevé depuis.
  const savedUntouched = !!existing && !!savedBalance && balanceText === savedSeenText;
  const readOn = balanceText !== null ? today : prefill.source === 'known' ? prefill.checkedOn : undefined;
  const debits = useMemo(
    () =>
      kind === 'extra' || !dateOk || !readOn
        ? { total: 0, labels: [] }
        : knownDebits(docWithPay, { from: receivedOn, to: readOn, savingsMonth: month }),
    [docWithPay, kind, dateOk, readOn, receivedOn, month],
  );
  const debited = savedUntouched ? (savedBalance!.debited ?? 0) : debits.total;
  const balance: PayBalance =
    seen === undefined
      ? { before: 0, source: 'unknown' }
      : {
          seen,
          before: beforePay(seen, includesPay ? (typed ?? 0) : 0, debited),
          source: balanceText === null ? (prefill.source ?? 'typed') : savedUntouched ? savedBalance!.source : 'typed',
          withPay: includesPay,
          ...(debited > 0 ? { debited } : {}),
        };
  const before = kind === 'extra' ? 0 : balance.before;
  // D'où vient le chiffre proposé, et son âge (un solde trop ancien n'est pas proposé).
  const balanceHelp =
    seen === undefined
      ? balanceText === '' || existing
        ? 'Sans votre solde, Pécule suppose que le compte courant était vide avant la paie.'
        : prefill.checkedOn && prefill.days !== undefined
          ? `Dernier solde connu ${ageLabel(prefill.days)} : trop ancien. Regardez votre banque.`
          : 'Le solde affiché par votre banque, maintenant.'
      : balanceText === null && prefill.source === 'known' && prefill.checkedOn
        ? `Solde enregistré le ${dayLabel(prefill.checkedOn, today)}.`
        : balanceText === null &&
            prefill.source === 'estimated' &&
            prefill.checkedOn &&
            prefill.days !== undefined &&
            prefill.known !== undefined
          ? `Estimation : ${formatEUR(prefill.known)} le ${dayLabel(prefill.checkedOn, today)} (${ageLabel(prefill.days)}), plus votre paie. Vérifiez dans votre banque.`
          : 'Le solde affiché par votre banque, maintenant.';
  const step1Ok =
    amount !== null &&
    !refundTooHigh &&
    bonusRaw !== null &&
    !bonusTooHigh &&
    dateOk &&
    !balanceInvalid &&
    (kind !== 'extra' || nature !== undefined);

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
  const slipGap = slipNet !== undefined ? Math.round((slipNet - expected) * 100) / 100 : undefined;

  // --- Étape 2 : la répartition ---
  const bonus = bonusRaw ?? 0;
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
  const lines: PayChecklistLine[] = storedPayLines(frozen ? existing!.lines : dist.lines);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [added, setAdded] = useState<AddedRow[]>([]);
  const [transferDate, setTransferDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const savingAccounts = doc.accounts.filter(a => isSavingsAccount(a.type));
  const rowOf = (l: PayChecklistLine): RowState =>
    rows[l.key] ?? { checked: false, amount: toInputAmount(l.amount), accountId: l.accountId, already: false };
  const patchRow = (l: PayChecklistLine, patch: Partial<RowState>) =>
    setRows(r => ({ ...r, [l.key]: { ...rowOf(l), ...patch } }));
  const suggestions = frozen ? [] : dist.steps.filter(st => st.alert && st.hint);
  const allocation = dist.allocation;
  const gapSentence = frozen ? undefined : allocationSentence(allocation);

  // Groupes, dans l'ordre des virements ; le plaisir est la ligne d'équilibre.
  const fixedLines = lines.filter(isFixedLine);
  const savingLines = lines.filter(l => l.kind === 'saving');
  const projectLine = lines.find(l => l.key === 't:projects');
  const leisureLine = lines.find(l => l.key === LEISURE_LINE);
  const valueOf = (l: PayChecklistLine) => doneBefore[l.key]?.amount ?? parseAmount(rowOf(l).amount) ?? 0;
  const sum = (ls: PayChecklistLine[]) => round2(ls.reduce((s, l) => s + valueOf(l), 0));
  const fixedSum = round2(sum(fixedLines) + loanAmount);
  const savingSum = round2(sum(savingLines) + added.reduce((s, a) => s + (parseAmount(a.amount) ?? 0), 0));
  const projectsSum = projectLine ? valueOf(projectLine) : 0;
  const available = round2((amount ?? 0) + before);
  const leisureLive = round2(available - fixedSum - savingSum - projectsSum);
  const bar = useMemo(
    () =>
      livePayBar(payBarParts(allocation), {
        ...(kind === 'extra' ? {} : { fixed: fixedSum, projects: projectsSum }),
        savings: savingSum,
        leisure: leisureLive,
      }),
    [allocation, kind, fixedSum, projectsSum, savingSum, leisureLive],
  );
  const modified =
    added.length > 0 ||
    lines.some(
      l =>
        l.key !== LEISURE_LINE &&
        !doneBefore[l.key] &&
        (rowOf(l).amount !== toInputAmount(l.amount) || (rowOf(l).accountId ?? '') !== (l.accountId ?? '')),
    );
  const resetAmounts = () => {
    setRows(r =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => {
          const l = lines.find(x => x.key === k);
          return [k, l ? { ...v, amount: toInputAmount(l.amount), accountId: l.accountId } : v];
        }),
      ),
    );
    setAdded([]);
  };

  // « Ramener l'épargne à … » : les lignes pas encore faites, l'épargne projets touchée en dernier.
  const lowered = lowerSavings(
    [
      ...[projectLine, ...savingLines]
        .filter((l): l is PayChecklistLine => !!l && !doneBefore[l.key])
        .map(l => ({ key: l.key, amount: valueOf(l) })),
      ...added.map(a => ({ key: `+${a.id}`, amount: parseAmount(a.amount) ?? 0 })),
    ],
    bar.over,
  );
  const fitSavings =
    Object.keys(lowered).length === 0
      ? undefined
      : {
          to: round2(
            [
              ...savingLines.map(l => lowered[l.key] ?? valueOf(l)),
              ...added.map(a => lowered[`+${a.id}`] ?? parseAmount(a.amount) ?? 0),
            ].reduce((s, v) => s + v, 0),
          ),
          apply: () => {
            setRows(r => {
              const next = { ...r };
              for (const l of lines) {
                const to = lowered[l.key];
                if (to !== undefined) next[l.key] = { ...rowOf(l), amount: toInputAmount(to) };
              }
              return next;
            });
            setAdded(list =>
              list.map(a => {
                const to = lowered[`+${a.id}`];
                return to === undefined ? a : { ...a, amount: toInputAmount(to) };
              }),
            );
          },
        };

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
  }, [step]);

  const goToPlan = () => {
    if (!step1Ok) return;
    setRows({});
    setError(null);
    setStep(2);
  };

  const submit = (all: boolean) => {
    setError(null);
    if (!ISO_DAY.test(transferDate)) {
      setError('Date des virements invalide.');
      return;
    }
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
      const row = rowOf(l);
      if (!all && !row.checked) continue;
      const v = parseAmount(row.amount);
      if (v === null) {
        setError(`Montant non reconnu pour « ${l.label} ».`);
        return;
      }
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
      if (v === null) {
        setError(`Montant non reconnu pour « ${account.name} ».`);
        return;
      }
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
        amount: amount!,
        bonus: kind === 'extra' ? undefined : bonus,
        // Ancienne paie sans solde, laissée à « Je ne sais pas » : rien n'est ajouté.
        ...(kind === 'extra'
          ? { kind, ...(nature ? { nature } : {}) }
          : existing && !savedBalance && balance.source === 'unknown'
            ? {}
            : { balance }),
        ...(payslip ? { payslipId: payslip.id } : {}),
        ...(refund > 0 || existing?.reimbursed ? { reimbursed: refund } : {}),
        ...(repaid.length > 0 || existing?.advanceIds ? { advanceIds: repaid.map(a => a.id) } : {}),
      },
      lines: [...sentLines, ...extraLines],
      unplaced: dist.unplaced,
      done,
      transferDate,
      // « Tout est fait » : Pécule note ce qui reste vraiment sur le compte courant.
      ...(all && kind !== 'extra' && balance.source !== 'unknown' && prefill.account
        ? { currentAccountId: prefill.account.id }
        : {}),
    };
    const refused = onRecordPay(input);
    if (refused) {
      setError(refused);
      return;
    }
    if (reviewWithPay && kind !== 'extra') onValidateReview(reviewWithPay);
    // Une paie de plus : un dernier écran dit ce qui vient d'être fait. Une correction, un
    // versement en plus : la feuille se ferme, comme avant.
    if (existing || kind === 'extra') {
      onClose();
      return;
    }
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
    setSummary({
      placed,
      transfers: sumOf(isFixedLine),
      leisure: leisureAmount,
      left: [...sentLines, ...extraLines].filter(isTodo).length,
      fromCurrent: round2(Math.max(0, placed - payShare)),
      monthly: bonus > 0 ? 0 : Math.min(placed, payShare),
    });
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const monthName = monthLabel(month, today);
  const stepCount = hasReview ? 3 : 2;
  const stepIndex = hasReview ? step + 1 : step;

  // Ce que l'épargne conseillée contient de plus que l'épargne visée (calculé sur le résultat).
  const savingsNote = savingsNoteOf(allocation);

  return {
    today,
    existing,
    ids,
    review,
    confirmReview,
    startExtra,
    step,
    setStep,
    expected,
    receivedOn,
    setReceivedOn,
    monthChoice,
    setMonthChoice,
    changingMonth,
    setChangingMonth,
    dateOk,
    month,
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
    bonusOpen,
    setBonusOpen,
    bonusText,
    setBonusText,
    amount,
    bonusRaw,
    bonusTooHigh,
    prefill,
    balanceShown,
    setBalanceText,
    includesPay,
    setIncludesPay,
    seen,
    balanceInvalid,
    balance,
    debitLabels: savedUntouched ? [] : debits.labels,
    before,
    balanceHelp,
    step1Ok,
    imp,
    slipNet,
    slipGap,
    dist,
    doneBefore,
    frozen,
    lines,
    rowOf,
    patchRow,
    setAdded,
    added,
    transferDate,
    setTransferDate,
    error,
    savingAccounts,
    suggestions,
    allocation,
    gapSentence,
    fixedLines,
    loanAmount,
    savingLines,
    projectLine,
    fixedSum,
    savingSum,
    projectsSum,
    available,
    leisureLive,
    bar,
    modified,
    resetAmounts,
    fitSavings,
    headingRef,
    goToPlan,
    submit,
    monthName,
    stepCount,
    stepIndex,
    savingsNote,
    summary,
    typed,
    workAdvances,
    advanceIds,
    setAdvanceIds,
    refund,
    refundTooHigh,
    refundGuess,
  };
};
