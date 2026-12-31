// Accueil : votre épargne et sa disponibilité, la liste « À faire », le mois en cours et ce qui
// arrive, puis « Plus de détails » (repliable). Les règles sont dans lib/home (fonctions pures
// testées) ; cet écran garde l'état d'affichage et le rendu.
import { withClosedAccounts } from '../lib/closedAccounts';
import { clockDate } from '../lib/clock';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Download,
  FileWarning,
  Gift,
  Landmark,
  LifeBuoy,
  Percent,
  PiggyBank,
  Repeat,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { LepTimeline } from '../lib/lep';
import { TodoList, type TodoSpec } from './TodoList';
import type { View } from '../navigation';
import type { EmergencyFund } from '../lib/planning';
import type { AgendaEvent } from '../lib/agenda';
import type { TaxReturnAlert } from '../lib/taxReturn';
import { revealElementById } from './revealElement';
import { advanceReminders } from '../lib/advances';
import { depositsDue } from '../lib/deposits';
import type {
  Advance,
  SavingsAccount,
  Donation,
  PortfolioSnapshot,
  FiscalConfig,
  RecurringMovement,
  Subscription,
  PayslipRecord,
  PayRecord,
  PlannedWithdrawal,
  StudentLoan,
} from '../types';
import type { RateProposalInfo } from '../lib/rateChanges';
import type { YearGoalProgress } from '../lib/yearGoal';
import { duePlannedWithdrawals } from '../lib/plannedWithdrawals';
import {
  computeUnlockCost,
  findFiscalReview,
  applyTaxScale,
  findAvRateUpdatesDue,
  confirmRatesUnchanged,
  findDueRecurring,
  findStaleRegulatedRates,
  currentBalance,
  suggestedRestitutionDate,
  monthsUntilRestitution,
  computeAvailabilityBreakdown,
} from '../lib/finance';
import { parseISODate } from '../lib/dates';
import { useToday } from '../hooks/useToday';
import { DeltaBadge, MoneyText, PageHeader, Sparkline, StatTile, Card } from './ui';
import { AvailabilityBar, type AvailabilitySegment } from './dashboard/AvailabilityBar';
import { SavingsCard } from './dashboard/SavingsCard';
import { HomeMore } from './dashboard/HomeMore';
import { AgendaCard, EmergencyCard, WelcomeCard } from './dashboard/HomeCards';
import { DailyBrief } from './dashboard/DailyBrief';
import { useTodoSnooze } from './useTodoSnooze';
import { useCountUp } from '../hooks/useCountUp';
import { dailyBrief, homeMoment, homeOrder, isPayPending, type HomeBlock } from '../lib/homeMoment';
import { isUrgent } from '../lib/todoDue';
import { useHomeChoices } from './dashboard/useHomeChoices';
import { useBackupCodeCheckDue } from './dashboard/useBackupCodeCheckDue';
import type { SettingsSection } from './settings/sections';
import { homeSparkline, deltaOverDays } from '../lib/homeSeries';
import { formatEUR } from '../lib/format';
import { loanOutText, loanProgress, type LoanOutflows } from '../lib/loan';
import { InstallPrompt } from './InstallPrompt';
import { RegulatedRatesEditor } from './RegulatedRatesEditor';
import {
  computeGoodMonths,
  computeMilestones,
  computePayReview,
  motivationSettings,
  respitesLeft,
  nextMilestone,
} from '../lib/motivation';
import { milestoneDates } from '../lib/milestoneDates';
import type { SavingsSplit } from '../lib/finance';
import { computeAlerts } from '../lib/alerts';
import { lepStillEligible } from '../lib/idleCash';
import { findStaleBalances } from '../lib/freshness';
import {
  availabilitySlices,
  buildHomeTodos,
  daysSinceLastMovement,
  findCeilingAlerts,
  findInactiveEmptyAccounts,
  homeAgenda,
  monthDelta as computeMonthDelta,
  parentalYearEndInterest,
  payPeriodSavings,
  savingsBefore,
  savingsGauge,
  savingsOn,
  savingsProjection,
  upcomingDebits as findUpcomingDebits,
  type HomeAction,
  type HomeTodo,
  type HomeTodoIcon,
} from '../lib/home';
import type { YearClosingStatus } from '../lib/yearClosing';
import { GoodMonthsCard } from './motivation/GoodMonthsCard';
import { FoldedPayReview } from './motivation/FoldedPayReview';
import { monthSummary } from '../lib/monthSummary';
import { MonthRoutineCard } from './dashboard/MonthRoutineCard';
import { computeMonthRoutine, type RoutineStepKey } from '../lib/monthRoutine';
import { isPayReviewDone } from '../lib/payRecords';
import { requestPaySheet } from './pilot/paySheetRequest';
import { computeYearEndTax, isYearEndTaxSeason } from '../lib/yearEndTax';

interface DashboardProps {
  accounts: SavingsAccount[];
  /** Comptes supprimés (lib/closedAccounts) : lus par l'épargne des mois passés et la courbe. */
  closedAccounts?: SavingsAccount[];
  history: PortfolioSnapshot[];
  fiscalConfig: FiscalConfig;
  onDeleteAccount?: (account: SavingsAccount) => void;
  recurringMovements?: RecurringMovement[];
  // Enregistre l'échéance proposée (passe par le même chemin que l'ajout rapide : notif
  // parents, arrondis, toast).
  onRecordRecurring?: (r: RecurringMovement, date: string) => void;
  // Épargne prévue chaque mois : montant du rappel de paie, sinon capacité du Pilotage.
  monthPlan?: number;
  // Objectif du mois d'épargne en cours (jauge) : comme le Pilotage, d'après la paie déclarée
  // s'il y en a une (lib/payAdjustment). Absent = monthPlan.
  monthGoal?: number;
  // Paie nette mensuelle, pour le taux d'épargne.
  monthlyPay?: number;
  paydayDay?: number;
  trackingStartDate?: string;
  subscriptions?: Subscription[];
  // Mise à jour des paramètres fiscaux (nouveau barème, vérification annuelle).
  onUpdateFiscalConfig?: (update: (prev: FiscalConfig) => FiscalConfig) => void;
  /** Ouvre les Paramètres (carte des réglages fiscaux, ou la carte demandée). */
  onOpenSettings?: (section?: SettingsSection) => void;
  onUpdateAccounts?: (update: (prev: SavingsAccount[]) => SavingsAccount[]) => void;
  onApplyRates?: (input: import('../lib/commands/rates').RateChangesInput, onUndo?: () => void) => string | null;
  payRaise?: { delta: number; period: string; hasFixedAmount: boolean } | null;
  onAcceptPayRaise?: () => void;
  onDismissPayRaise?: () => void;
  // Ouvre un autre écran (actions des alertes, premier lancement).
  onNavigate?: (view: View) => void;
  onAddAccount?: () => void;
  // Rappel trimestriel de télécharger une copie.
  lastExportAt?: string;
  onExport?: () => void;
  emergency?: EmergencyFund | null;
  onSetEmergencyMonths?: (m: number) => void;
  agendaNext?: AgendaEvent[];
  lepTimeline?: LepTimeline | null;
  // Saison de la déclaration de revenus (lib/taxReturn) : null hors saison.
  taxReturnAlert?: TaxReturnAlert | null;
  // Motivation (lib/motivation) : bons mois, jalons, point de paie, contrôle des fiches.
  payslips?: PayslipRecord[];
  gamification?: boolean;
  goodMonthThreshold?: number;
  respiteMonths?: string[];
  onSetRespite?: (key: string, on: boolean) => void;
  milestonesSeen?: string[];
  payReviewsDone?: string[];
  rfrByYear?: Record<string, number>;
  // « C'est déclaré » : noté dans le fichier (le serveur s'en sert) en plus de l'appareil.
  taxReturnFiledYear?: number;
  onMarkTaxReturnFiled?: (incomeYear: number) => void;
  restitutionDoneOn?: string;
  /** Prêt étudiant : ses mensualités comptent pour les bons mois, et il a ses jalons. */
  loan?: StudentLoan;
  /** Vos mensualités à venir (useDerivedData, loanOutflows), pour les dates des jalons et des livrets pleins. */
  loanOut?: LoanOutflows;
  /** Ce qu'il reste à placer ce mois-ci, sa paie déclarée (useDerivedData, depositLeftThisMonth). */
  depositLeft?: number;
  /** Ce que le prêt enlève à l'épargne attendue d'un mois (useDerivedData, loanGoalCut), pour le bilan. */
  reserveOut?: (month: string) => number;
  // Date prévue de la restitution (à passer depuis App) ; à défaut, tant que les parents ont
  // du capital et que rien n'est fait, le 1er janvier suivant (date conseillée).
  restitutionPlannedDate?: string;
  onMarkMilestonesSeen?: (ids: string[]) => void;
  onValidatePayReview?: (key: string) => void;
  // Clôture de l'année écoulée (lib/yearClosing) : une tâche en janvier-février.
  yearClosing?: YearClosingStatus | null;
  /** Tâches rares (lib/occasionalTodos). */
  occasionalTodos?: HomeTodo[];
  /** Paies déclarées (lib/payCalendar) : début des mois d'épargne, versements rattachés, routine. */
  pays?: PayRecord[];
  /** « Demander à Pécule » (entrée et fenêtre chargées à part), sous l'épargne nette. */
  askSlot?: React.ReactNode;
  /** Retraits prévus (« J'ai besoin d'argent ») : une tâche le jour venu, « Enregistrer » ou « Supprimer ». */
  plannedWithdrawals?: PlannedWithdrawal[];
  onRecordPlannedWithdrawal?: (id: string) => void;
  onDeletePlannedWithdrawal?: (id: string) => void;
  /** Taux réglementés relevés par la veille fiscale : la tâche « Les taux ont changé ». */
  rateChanges?: RateProposalInfo[];
  onOpenRateChanges?: () => void;
  /** Envies à acheter sans prix : la tâche « Envies à compléter ». */
  wishesToComplete?: number;
  /** Argent avancé (lib/advances) : une tâche s'il n'est toujours pas revenu. */
  advances?: Advance[];
  /** Ouvre la feuille « Clôture de l'année » (sinon : la carte de l'Historique). */
  onOpenYearClosing?: () => void;
  /** Objectif de l'année en cours (fixé à la clôture) : une ligne dans la carte de l'objectif du mois. */
  yearGoal?: YearGoalProgress | null;
  /** « Avant le 31 décembre » (mi-novembre à fin décembre) : dons de l'année, impôt estimé et plafond PER de l'avis. */
  donations?: Donation[];
  taxEstimate?: { taxDue: number; taxableIncome: number };
  retirementCeiling?: { year: number; amount: number };
  /** Dates estimées des jalons (lib/milestoneDates) : mêmes hypothèses que les autres projections. */
  savingsSplit?: SavingsSplit;
  assumedRates?: Readonly<Record<string, number>>;
}

const TODO_ICONS: Record<HomeTodoIcon, TodoSpec['icon']> = {
  clock: Clock,
  repeat: Repeat,
  shield: ShieldAlert,
  percent: Percent,
  'piggy-bank': PiggyBank,
  trash: Trash2,
  landmark: Landmark,
  clipboard: ClipboardCheck,
  'trending-up': TrendingUp,
  alert: AlertTriangle,
  download: Download,
  'life-buoy': LifeBuoy,
  wallet: Wallet,
  transfer: ArrowRightLeft,
  gift: Gift,
  'file-warning': FileWarning,
  'calendar-check': CalendarCheck,
};

// L'or (rôle « parents », même teinte que le tertiaire) est réservé à la part des parents dans
// toute l'app : la part « avec impôt » prend le vert secondaire, hachuré.
const SLICE_STYLE: Record<'available' | 'tax' | 'locked', Pick<AvailabilitySegment, 'color' | 'hatch'>> = {
  available: { color: 'bg-primary' },
  tax: { color: 'bg-secondary', hatch: 'light' },
  locked: { color: 'bg-outline', hatch: 'dense' },
};

export const Dashboard: React.FC<DashboardProps> = ({
  accounts,
  closedAccounts,
  history,
  fiscalConfig,
  onDeleteAccount,
  recurringMovements = [],
  onRecordRecurring,
  monthPlan,
  monthGoal,
  monthlyPay = 0,
  paydayDay,
  trackingStartDate,
  subscriptions = [],
  onUpdateFiscalConfig,
  onOpenSettings,
  onUpdateAccounts,
  onApplyRates,
  payRaise,
  onAcceptPayRaise,
  onDismissPayRaise,
  onNavigate,
  onAddAccount,
  lastExportAt,
  onExport,
  emergency,
  onSetEmergencyMonths,
  agendaNext = [],
  lepTimeline,
  taxReturnAlert,
  payslips = [],
  gamification,
  goodMonthThreshold,
  respiteMonths,
  onSetRespite,
  milestonesSeen,
  payReviewsDone,
  rfrByYear,
  taxReturnFiledYear,
  onMarkTaxReturnFiled,
  loan,
  loanOut,
  depositLeft,
  reserveOut,
  restitutionDoneOn,
  restitutionPlannedDate,
  onMarkMilestonesSeen,
  onValidatePayReview,
  yearClosing,
  occasionalTodos,
  pays,
  askSlot,
  plannedWithdrawals,
  onRecordPlannedWithdrawal,
  onDeletePlannedWithdrawal,
  rateChanges,
  onOpenRateChanges,
  onOpenYearClosing,
  yearGoal,
  wishesToComplete,
  advances,
  donations,
  taxEstimate,
  retirementCeiling,
  savingsSplit,
  assumedRates,
}) => {
  // Date du jour partagée (useToday) : l'Accueil resté ouvert passe au lendemain à minuit.
  const today = useToday();
  const choices = useHomeChoices(today);
  const { codeCheckDue: backupCodeCheckDue, uploadProblem: backupProblem } = useBackupCodeCheckDue();
  const [ratesEditorOpen, setRatesEditorOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const snooze = useTodoSnooze();
  const [order, setOrder] = useState<{ day: string; blocks: HomeBlock[] } | null>(null);

  // --- Où j'en suis ---
  const mySavings = useMemo(() => savingsOn(accounts, today), [accounts, today]);
  const ownedToday = useCallback((a: SavingsAccount) => currentBalance(a, today), [today]);
  const availability = useMemo(
    () => computeAvailabilityBreakdown(accounts, fiscalConfig, ownedToday),
    [accounts, fiscalConfig, ownedToday],
  );
  const unlockCost = useMemo(() => computeUnlockCost(accounts, fiscalConfig), [accounts, fiscalConfig]);
  const pastAccounts = useMemo(() => withClosedAccounts({ accounts, closedAccounts }), [accounts, closedAccounts]);
  const savingsAt = useMemo(() => savingsBefore(pastAccounts, today), [pastAccounts, today]);
  const spark = useMemo(
    () => homeSparkline({ history, current: mySavings, today, savingsAt }),
    [history, mySavings, today, savingsAt],
  );
  const shownSavings = useCountUp(mySavings);
  const weekDelta = useMemo(() => deltaOverDays(mySavings, savingsAt, today, 7), [mySavings, savingsAt, today]);
  const delta30 = useMemo(() => deltaOverDays(mySavings, savingsAt, today), [mySavings, savingsAt, today]);
  const monthDelta = useMemo(() => computeMonthDelta(history, mySavings, today), [history, mySavings, today]);

  // --- Le mois en cours ---
  // UNE fenêtre pour tous les chiffres « ce mois-ci » : le mois d'épargne en cours (de la paie
  // du 27 octobre à la suivante : épargne de novembre), sinon le mois civil. Jauge, seuil « bon
  // mois » et taux d'épargne la partagent.
  const period = useMemo(
    () =>
      payPeriodSavings({
        accounts: pastAccounts,
        today,
        paydayDay,
        payslips,
        pays,
        monthlyPay,
        trackingStartISO: trackingStartDate,
      }),
    [pastAccounts, today, paydayDay, payslips, pays, monthlyPay, trackingStartDate],
  );
  // Midi du jour : à l'abri des changements d'heure pour ce qui se compte en jours.
  const middayToday = useMemo(() => {
    const d = parseISODate(today);
    d.setHours(12);
    return d;
  }, [today]);
  const projection = useMemo(
    () => savingsProjection(pastAccounts, middayToday, trackingStartDate),
    [pastAccounts, middayToday, trackingStartDate],
  );
  const debits = useMemo(() => findUpcomingDebits(subscriptions, middayToday), [subscriptions, middayToday]);
  const agenda = useMemo(() => homeAgenda(agendaNext, debits), [agendaNext, debits]);

  // --- Motivation : bons mois, jalons, point de paie ---
  const motivation = useMemo(
    () => motivationSettings({ gamification, goodMonthThreshold }),
    [gamification, goodMonthThreshold],
  );
  const goodMonths = useMemo(
    () =>
      motivation.enabled
        ? computeGoodMonths({
            accounts: pastAccounts,
            today,
            paydayDay,
            payslips,
            pays,
            threshold: motivation.threshold,
            trackingStartISO: trackingStartDate,
            respite: respiteMonths,
            loan,
          })
        : null,
    [motivation, pastAccounts, today, paydayDay, payslips, pays, trackingStartDate, respiteMonths, loan],
  );
  const monthlySpending = emergency?.monthlySpending ?? 0;
  const milestones = useMemo(
    () =>
      goodMonths
        ? computeMilestones({
            accounts,
            fiscalConfig,
            mySavings,
            monthlySpending,
            goodMonths,
            rfrByYear,
            restitutionDoneOn,
            reserved: emergency?.reserved,
            loan: loan && loanProgress(loan, today),
          })
        : [],
    [
      goodMonths,
      accounts,
      fiscalConfig,
      mySavings,
      monthlySpending,
      rfrByYear,
      restitutionDoneOn,
      emergency?.reserved,
      loan,
      today,
    ],
  );
  // Restitution : date prévue, sinon conseillée (le 1er janvier, quand il approche). La même date
  // sert aux jalons, aux alertes et aux tâches.
  const hasParentalCapital = accounts.some(a => a.parentalCapital > 0);
  const restitutionDate =
    restitutionPlannedDate ?? (hasParentalCapital ? suggestedRestitutionDate(parseISODate(today)) : undefined);
  const restitution = useMemo(
    () => (restitutionDoneOn ? { done: true } : restitutionDate ? { plannedDate: restitutionDate } : undefined),
    [restitutionDoneOn, restitutionDate],
  );
  const forecastMilestones = useCallback(
    () => ({
      dates: milestoneDates(
        milestones,
        {
          accounts,
          fiscalConfig,
          monthPlan: monthPlan ?? 0,
          mySavings,
          monthlySpending,
          split: savingsSplit,
          restitutionInMonths: monthsUntilRestitution(restitution, parseISODate(today)),
          rates: assumedRates,
          reserved: emergency?.reserved,
          loan,
          loanOut,
          depositLeft,
        },
        parseISODate(today),
      ),
      monthPlan: monthPlan ?? 0,
      loanText: loanOut && loanOutText(loanOut),
    }),
    [
      milestones,
      accounts,
      fiscalConfig,
      monthPlan,
      mySavings,
      monthlySpending,
      savingsSplit,
      restitution,
      assumedRates,
      today,
      emergency?.reserved,
      loan,
      loanOut,
      depositLeft,
    ],
  );
  const upcomingMilestone = useMemo(() => nextMilestone(milestones), [milestones]);
  // Jalons atteints jamais montrés : célébrés une fois, jusqu'au « Merci ».
  const freshMilestones = useMemo(
    () => (milestonesSeen ? milestones.filter(m => m.achieved && !milestonesSeen.includes(m.id)) : []),
    [milestones, milestonesSeen],
  );
  // Tout premier passage : les jalons déjà atteints sont notés comme vus, sans célébration.
  useEffect(() => {
    if (!goodMonths || milestonesSeen !== undefined || !onMarkMilestonesSeen) return;
    onMarkMilestonesSeen(milestones.filter(m => m.achieved).map(m => m.id));
  }, [goodMonths, milestones, milestonesSeen, onMarkMilestonesSeen]);
  const payReview = useMemo(
    () =>
      goodMonths
        ? computePayReview({
            accounts: pastAccounts,
            goodMonths,
            today,
            reserveOut,
            trackingStartISO: trackingStartDate,
            pays,
          })
        : undefined,
    [goodMonths, pastAccounts, today, reserveOut, trackingStartDate, pays],
  );
  // Le bilan se valide d'ordinaire à l'étape 0 du rituel « J'ai reçu ma paie » : la carte de
  // l'Accueil ne reste que s'il n'y a pas été vu (paie pas encore déclarée, rituel pas utilisé).
  const showPayReview = !!payReview && !isPayReviewDone(payReview.key, payReviewsDone, pays);
  // Rituel « J'ai reçu ma paie » : il vit dans la carte « Ma paie » du Pilotage, qui s'ouvre.
  const openPaySheet = onNavigate
    ? () => {
        requestPaySheet();
        onNavigate('pilot');
      }
    : undefined;

  // --- Routine du mois d'épargne : paie, fiche, soldes, déduits des données ---
  const routine = useMemo(
    () =>
      computeMonthRoutine({
        accounts,
        payslips,
        pays,
        monthlyPay,
        paydayDay,
        now: middayToday,
        payReviewKey: payReview?.key,
        payReviewsDone,
      }),
    [accounts, payslips, pays, monthlyPay, paydayDay, middayToday, payReview?.key, payReviewsDone],
  );
  const openRoutineStep = (step: RoutineStepKey) => {
    switch (step) {
      // Paie pas encore déclarée : le rituel. Déclarée : le bilan resté sur l'Accueil, sinon
      // les virements qui restent, dans la carte « Ma paie » du Pilotage.
      case 'pay':
        if (!routine?.payDeclared) openPaySheet?.();
        else if (showPayReview) {
          setReviewOpen(true);
          revealElementById('pay-review');
        } else {
          onNavigate?.('pilot');
          revealElementById('pay-checklist');
        }
        break;
      case 'payslip':
        onNavigate?.('payslips');
        break;
      case 'balances':
        onNavigate?.('update');
        break;
    }
  };

  // --- À faire ---
  // Alertes chiffrées en euros (lib/alerts) : compte courant dormant, meilleur taux, livret
  // bientôt plein, place libérée par la restitution, contrôle des fiches de paie.
  const alerts = useMemo(
    () =>
      computeAlerts({
        accounts,
        fiscalConfig,
        today: parseISODate(today),
        monthlySpending,
        monthlyPlan: monthPlan,
        lepEligible: lepStillEligible(lepTimeline),
        restitution,
        payslips,
        split: savingsSplit,
        loanOut,
        depositLeft,
      }),
    [
      accounts,
      fiscalConfig,
      today,
      monthlySpending,
      monthPlan,
      lepTimeline,
      restitution,
      payslips,
      savingsSplit,
      loanOut,
      depositLeft,
    ],
  );

  // « Avant le 31 décembre » : calculé seulement de mi-novembre à fin décembre.
  const yearEndTax = useMemo(() => {
    const at = parseISODate(today);
    if (!isYearEndTaxSeason(at)) return null;
    return computeYearEndTax({
      accounts,
      donations: donations ?? [],
      year: at.getFullYear(),
      fiscalConfig,
      taxableIncome: taxEstimate?.taxableIncome,
      taxDue: taxEstimate?.taxDue,
      notice: retirementCeiling,
      ceiling75: fiscalConfig.donation75Ceiling,
    });
  }, [today, accounts, donations, fiscalConfig, taxEstimate, retirementCeiling]);

  if (accounts.length === 0) return <WelcomeCard onAddAccount={onAddAccount} onNavigate={onNavigate} />;

  // Liste « À faire » (lib/home) : recalculée à chaque rendu, comme avant (l'écran n'est
  // redessiné que si ses données ou ses choix changent), donc toujours à la date du jour.
  const now = clockDate();
  const homeTodos = buildHomeTodos({
    now,
    accounts,
    fiscalConfig,
    can: {
      navigate: !!onNavigate,
      recordRecurring: !!onRecordRecurring,
      deleteAccount: !!onDeleteAccount,
      updateFiscalConfig: !!onUpdateFiscalConfig,
      updateAccounts: !!onUpdateAccounts,
      openSettings: !!onOpenSettings,
      acceptPayRaise: !!onAcceptPayRaise,
      dismissPayRaise: !!onDismissPayRaise,
      exportData: !!onExport,
      plannedWithdrawals: !!onRecordPlannedWithdrawal && !!onDeletePlannedWithdrawal,
      rateChanges: !!onOpenRateChanges,
    },
    daysSinceUpdate: daysSinceLastMovement(accounts, now),
    staleBalances: findStaleBalances(accounts, now),
    dueRecurring: findDueRecurring(recurringMovements, accounts, now, choices.skippedRecurring),
    lepTimeline: lepTimeline ?? null,
    staleRates: findStaleRegulatedRates(accounts, now),
    dismissedRateRevision: choices.dismissedRateRevision,
    ratesEditorOpen,
    parentalYearEnd: parentalYearEndInterest(pastAccounts, fiscalConfig, now),
    restitution,
    inactiveEmpty: findInactiveEmptyAccounts(accounts, now),
    fiscalReview: findFiscalReview(fiscalConfig, now),
    taxReturnAlert: taxReturnAlert ?? null,
    taxReturnFiled: taxReturnFiledYear ? String(taxReturnFiledYear) : choices.taxReturnFiled,
    rfrByYear,
    payRaise: payRaise ?? null,
    avRatesDue: findAvRateUpdatesDue(accounts, now),
    ceilingAlerts: findCeilingAlerts(accounts, fiscalConfig),
    lastExportAt,
    alerts,
    emergency: emergency ?? null,
    yearClosing: yearClosing ?? null,
    backupCodeCheckDue,
    backupProblem,
    plannedWithdrawals: duePlannedWithdrawals(plannedWithdrawals, today),
    rateChanges,
    wishesToComplete,
    advanceReminders: advanceReminders(advances, pays ?? [], today),
    depositsDue: depositsDue(accounts, today),
    yearEndTax,
    occasional: occasionalTodos,
  });

  const run = (a: HomeAction) => {
    switch (a.type) {
      case 'navigate':
        onNavigate?.(a.view);
        break;
      case 'record-recurring':
        onRecordRecurring?.(a.due.recurring, a.due.dueDate);
        break;
      case 'skip-recurring':
        choices.skipRecurring(a.recurringId);
        break;
      case 'toggle-rates-editor':
        setRatesEditorOpen(o => !o);
        break;
      case 'dismiss-rate-reminder':
        choices.dismissRateRevision(a.revisionKey);
        break;
      case 'delete-account': {
        const acc = accounts.find(x => x.id === a.accountId);
        if (acc) onDeleteAccount?.(acc);
        break;
      }
      case 'apply-tax-scale':
        onUpdateFiscalConfig?.(prev => {
          const scale = findFiscalReview(prev).newScale;
          return scale ? applyTaxScale(prev, scale) : prev;
        });
        break;
      case 'confirm-fiscal-params':
        onUpdateFiscalConfig?.(prev => ({
          ...prev,
          paramsReviewedYear: Math.max(prev.paramsReviewedYear ?? 0, a.year),
        }));
        break;
      case 'open-settings':
        onOpenSettings?.();
        break;
      // Carte « Sauvegardes et données » : la sauvegarde de secours y propose de retaper le code.
      case 'check-backup-code':
        onOpenSettings?.('data');
        break;
      // L'aide est en bas de l'écran « Dons et impôts » : on l'amène à l'écran.
      case 'show-tax-return':
        onNavigate?.('donations');
        revealElementById('tax-return');
        break;
      case 'mark-tax-return-filed':
        choices.markTaxReturnFiled(a.incomeYear);
        onMarkTaxReturnFiled?.(a.incomeYear);
        break;
      case 'accept-pay-raise':
        onAcceptPayRaise?.();
        break;
      case 'dismiss-pay-raise':
        onDismissPayRaise?.();
        break;
      // Noté sur les comptes (fichier, tous les appareils) : la clôture de l'année le voit aussi.
      case 'confirm-av-rates':
        onUpdateAccounts?.(prev => confirmRatesUnchanged(prev, a.accountIds, today));
        break;
      case 'export':
        onExport?.();
        break;
      // La clôture est en tête de l'Historique : on l'amène à l'écran.
      case 'open-year-closing':
        if (onOpenYearClosing) onOpenYearClosing();
        else {
          onNavigate?.('history');
          revealElementById('year-closing');
        }
        break;
      case 'record-planned-withdrawal':
        onRecordPlannedWithdrawal?.(a.id);
        break;
      case 'delete-planned-withdrawal':
        onDeletePlannedWithdrawal?.(a.id);
        break;
      case 'open-rate-changes':
        onOpenRateChanges?.();
        break;
      case 'show-withholding':
        onNavigate?.('donations');
        revealElementById('withholding');
        break;
      case 'open-url':
        window.open(a.url, '_blank', 'noopener,noreferrer');
        break;
    }
  };
  const todos: TodoSpec[] = homeTodos.map(t => ({
    key: t.key,
    icon: TODO_ICONS[t.icon],
    tone: t.tone,
    text: t.text,
    detail: t.detail,
    gain: t.gain,
    snoozable: t.snoozable,
    snoozeUntil: t.snoozeUntil,
    pinned: t.pinned,
    due: t.due,
    primary: t.primary && { label: t.primary.label, onClick: () => run(t.primary!.action) },
    secondary: t.secondary && { label: t.secondary.label, onClick: () => run(t.secondary!.action) },
    extra:
      t.key === 'rates' && ratesEditorOpen && onApplyRates ? (
        <RegulatedRatesEditor accounts={accounts} onApplyRates={onApplyRates} />
      ) : undefined,
  }));

  const segments: AvailabilitySegment[] = availabilitySlices(availability).map(s => ({ ...s, ...SLICE_STYLE[s.key] }));
  const showUnlockDetails =
    availability.taxLocked > 0 &&
    (unlockCost.extraTax >= 1 || unlockCost.closesPea || !!unlockCost.nextFree || unlockCost.unknown.length > 0);
  const goal = monthGoal ?? monthPlan;
  const showSavingsCard = (goal !== undefined && goal > 0) || monthlyPay > 0 || motivation.enabled || !!yearGoal;
  const moreSummary = `${projection ? 'Projection, évolution' : 'Évolution'}${emergency ? ', épargne de précaution' : ''} et répartition par établissement`;

  // --- Selon le moment du mois : la phrase sous le chiffre, et l'ordre des blocs ---
  const gauge = savingsGauge({
    saved: period.saved,
    goal,
    threshold: motivation.enabled ? motivation.threshold : 0,
    loan: goodMonths?.current?.loan,
    period,
    today,
  });
  const payPending = isPayPending(period, today) && !!openPaySheet;
  const waiting = homeTodos.filter(t => !snooze.isSnoozed(t.key));
  // L'ordre se décide une fois par jour, à l'ouverture de l'écran : rien ne se déplace sous le doigt.
  const blockOrder =
    order?.day === today ? order.blocks : homeOrder({ payPending, urgent: waiting.some(t => isUrgent(t, today)) });
  if (order?.day !== today) setOrder({ day: today, blocks: blockOrder });
  const moment = homeMoment(period, gauge, today);

  const monthCard = showSavingsCard && (
    <SavingsCard
      gauge={gauge}
      period={period}
      monthlyPay={monthlyPay}
      onPayReceived={paydayDay ? openPaySheet : undefined}
      yearGoal={yearGoal ?? undefined}
    />
  );
  const goodMonthsCard = goodMonths && goodMonths.months.length > 0 && (
    <GoodMonthsCard
      summary={goodMonths}
      today={today}
      milestones={milestones}
      next={upcomingMilestone}
      fresh={freshMilestones}
      respiteLeft={goodMonths.current ? respitesLeft(respiteMonths, goodMonths.current.key) : 0}
      onSetRespite={onSetRespite}
      forecastMilestones={forecastMilestones}
      onAcknowledge={onMarkMilestonesSeen ? () => onMarkMilestonesSeen(freshMilestones.map(m => m.id)) : undefined}
    />
  );
  const blocks: Record<HomeBlock, React.ReactNode> = {
    ask: askSlot,
    // Routine du mois d'épargne, étape par étape ; repliée en une ligne une fois faite.
    routine: routine && <MonthRoutineCard routine={routine} onOpen={openRoutineStep} />,
    // Bilan du mois d'épargne précédent, s'il n'a pas été vu dans le rituel de paie.
    review: showPayReview && payReview && (
      <FoldedPayReview
        review={payReview}
        open={reviewOpen}
        lines={
          reviewOpen
            ? monthSummary({
                review: payReview,
                accounts: pastAccounts,
                fiscal: fiscalConfig,
                events: agendaNext,
                trackingStartISO: trackingStartDate,
              })
            : undefined
        }
        onOpen={() => setReviewOpen(true)}
        onAction={onNavigate}
        onValidate={() => onValidatePayReview?.(payReview.key)}
      />
    ),
    todo: <TodoList items={todos} snooze={snooze} />,
    month: monthCard,
    rest: (goodMonthsCard || agenda.length > 0 || debits.length > 0) && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {goodMonthsCard}
        {(agenda.length > 0 || debits.length > 0) && (
          <AgendaCard events={agenda} debits={debits} onNavigate={onNavigate} />
        )}
      </div>
    ),
  };

  return (
    <div className="space-y-6">
      <PageHeader visuallyHidden title="Accueil" />
      <InstallPrompt />
      {/* Paie à répartir : la phrase sous le grand chiffre le dit déjà. */}
      {!payPending && (
        <DailyBrief today={today} text={dailyBrief({ savings: mySavings, weekDelta, todos: waiting, today })} />
      )}

      {/* 1. Où j'en suis : le chiffre principal, sa tendance et sa disponibilité. */}
      <Card variant="elevated" aria-label="Mon épargne nette">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <StatTile
            size="hero"
            label="Mon épargne nette"
            value={
              shownSavings.counting ? (
                <>
                  <span aria-hidden="true">{formatEUR(shownSavings.value, 0)}</span>
                  <span className="sr-only">{formatEUR(mySavings, 0)}</span>
                </>
              ) : (
                formatEUR(mySavings, 0)
              )
            }
            delta={<DeltaBadge value={delta30} period="sur 30 jours" />}
            hint={
              <>
                {/* Mode solo (après la restitution) : plus de mention des parents. */}
                {hasParentalCapital ? 'Votre part, hors capital de vos parents' : 'Le total de vos comptes'}
                {monthDelta !== null && (
                  <>
                    {' '}
                    · <MoneyText value={monthDelta} signed decimals={0} tone="auto" className="font-medium" /> depuis le
                    début du mois
                  </>
                )}
                {moment && <span className="block mt-1 text-sm font-medium text-on-surface">{moment}</span>}
              </>
            }
          />
          {spark.length >= 2 && (
            <div className="shrink-0 flex flex-col items-start sm:items-end gap-1">
              <Sparkline values={spark} width={200} height={56} className="max-w-full" />
              <p className="text-xs text-on-surface-variant">Tendance sur {spark.length} mois</p>
            </div>
          )}
        </div>
        <div className="mt-6 pt-5 border-t border-outline-variant">
          <AvailabilityBar segments={segments}>
            {showUnlockDetails && (
              <div className="mt-4 rounded-xl bg-surface-container p-3 text-sm text-on-surface-variant space-y-1">
                {unlockCost.extraTax >= 1 && (
                  <p>
                    Tout retirer aujourd'hui :{' '}
                    <span className="font-medium text-on-surface tabular-nums">
                      ≈ {formatEUR(unlockCost.extraTax, 0)}
                    </span>{' '}
                    d'impôt en plus qu'après la maturité.
                  </p>
                )}
                {unlockCost.closesPea && (
                  <p className="flex items-center gap-1.5 text-error font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> Un retrait clôturerait votre PEA.
                  </p>
                )}
                {unlockCost.nextFree && (
                  <p>
                    Libre de surcoût le{' '}
                    <span className="font-medium text-on-surface tabular-nums">
                      {parseISODate(unlockCost.nextFree.date).toLocaleDateString('fr-FR')}
                    </span>{' '}
                    ({unlockCost.nextFree.name}).
                  </p>
                )}
                {unlockCost.unknown.length > 0 && (
                  <p>Versements à renseigner pour chiffrer : {unlockCost.unknown.join(', ')}.</p>
                )}
              </div>
            )}
          </AvailabilityBar>
        </div>
      </Card>

      {/* 2. Les blocs du mois, dans l'ordre du moment (lib/homeMoment). */}
      {blockOrder.map(key => (
        <React.Fragment key={key}>{blocks[key]}</React.Fragment>
      ))}

      {/* 3. Pour aller plus loin : repliable, mémorisé ; rien n'est calculé tant que c'est replié. */}
      <div>
        <button
          type="button"
          onClick={choices.toggleMore}
          aria-expanded={choices.moreOpen}
          aria-controls="home-more"
          className="w-full flex items-center justify-between gap-3 px-5 py-3 rounded-2xl border border-outline-variant text-left hover:bg-on-surface/4 transition-colors"
        >
          <span className="min-w-0">
            <span className="block text-base font-medium text-on-surface">Plus de détails</span>
            <span className="block text-sm text-on-surface-variant">{moreSummary}</span>
          </span>
          <ChevronDown
            className={`w-5 h-5 shrink-0 text-on-surface-variant transition-transform ${choices.moreOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {choices.moreOpen && (
          <HomeMore
            accounts={accounts}
            closedAccounts={closedAccounts}
            projection={projection}
            emergency={emergency && <EmergencyCard emergency={emergency} onSetMonths={onSetEmergencyMonths} />}
          />
        )}
      </div>
    </div>
  );
};
