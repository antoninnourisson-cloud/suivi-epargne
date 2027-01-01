// Le modèle de l'Accueil : tout ce que l'écran montre, calculé ici ; Dashboard.tsx ne fait que le rendu.
import type { HomeActions, HomeDerived } from './homeProps';
import { useToday } from '../../hooks/useToday';
import { useHomeChoices } from './useHomeChoices';
import { useBackupCodeCheckDue } from './useBackupCodeCheckDue';
import { useState, useMemo } from 'react';
import { useTodoSnooze } from '../useTodoSnooze';
import { isPayPending, dailyBrief } from '../../lib/homeMoment';
import { useHomeFigures } from './useHomeFigures';
import { useHomeMotivation } from './useHomeMotivation';
import { computeMonthRoutine, type RoutineStepKey } from '../../lib/monthRoutine';
import { computeAlerts } from '../../lib/alerts';
import { parseISODate } from '../../lib/dates';
import { lepStillEligible } from '../../lib/idleCash';
import { isYearEndTaxSeason, computeYearEndTax } from '../../lib/yearEndTax';
import { homeTodoList } from './homeTodoList';
import { homeCapabilities, runHomeAction, openRoutineStep } from './homeActions';
import { clockDate } from '../../lib/clock';
import { homeAgenda, savingsGauge, type HomeAction } from '../../lib/home';
import { respitesLeft } from '../../lib/motivation';
import { monthSummary } from '../../lib/monthSummary';
import type { DashboardProps } from './homeProps';

const NO_ACTIONS: HomeActions = {};
const NO_DERIVED: HomeDerived = {};

/** Pas encore de compte : `null` (l'écran de bienvenue). */
export const useHomeModel = ({
  doc,
  derived = NO_DERIVED,
  actions = NO_ACTIONS,
  payRaise,
  rateChanges,
}: Omit<DashboardProps, 'askSlot'>) => {
  // Date du jour partagée (useToday) : l'Accueil resté ouvert passe au lendemain à minuit.
  const today = useToday();
  const choices = useHomeChoices(today);
  const { codeCheckDue: backupCodeCheckDue, uploadProblem: backupProblem } = useBackupCodeCheckDue();
  const [ratesEditorOpen, setRatesEditorOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const snooze = useTodoSnooze();

  const { accounts, fiscalConfig, payslips, pays, donations } = doc;
  const { paydayDay, payReviewsDone, savingsSplit, retirementCeiling } = doc.config ?? {};
  const { monthPlan, monthlyPay = 0, lepTimeline, loanOut, depositLeft, taxEstimate, yearGoal } = derived;
  const figures = useHomeFigures(doc, derived, today);
  const { middayToday, period, pastAccounts } = figures;
  const motivation = useHomeMotivation(doc, derived, figures, today, actions.markMilestonesSeen);
  const { monthlySpending, restitution, payReview, showPayReview, goodMonths } = motivation;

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

  if (accounts.length === 0) return null;

  // Liste « À faire » (lib/home) : recalculée à chaque rendu (l'écran n'est redessiné que si ses
  // données ou ses choix changent), donc toujours à la date du jour.
  const todos = homeTodoList({
    doc,
    derived,
    payRaise,
    rateChanges,
    can: homeCapabilities(actions),
    choices,
    ratesEditorOpen,
    pastAccounts,
    restitution,
    alerts,
    yearEndTax,
    backupCodeCheckDue,
    backupProblem,
    routine,
    now: clockDate(),
    today,
  });

  // --- Le mois en cours ---
  const goal = derived.monthGoal ?? monthPlan;
  const { enabled, threshold } = motivation.motivation;
  const gauge = savingsGauge({
    saved: period.saved,
    goal,
    threshold: enabled ? threshold : 0,
    loan: goodMonths?.current?.loan,
    period,
    today,
  });
  const waiting = todos.filter(t => !snooze.isSnoozed(t.key));
  const showSavingsCard = (goal !== undefined && goal > 0) || monthlyPay > 0 || enabled || !!yearGoal;
  // La paie ne s'annonce qu'une fois : à noter, elle est dans « À faire » ; à venir, sous le titre
  // de la carte du mois. Sans l'une ni l'autre, elle reste une échéance.
  const payTodo = !!routine?.steps.some(s => s.key === 'pay' && s.due);
  const agenda = homeAgenda(derived.agendaNext ?? [], figures.debits, {
    withoutPay: period.byPay && (showSavingsCard || payTodo),
    todayISO: today,
  });
  const openStep = (step: RoutineStepKey) =>
    openRoutineStep(step, {
      actions,
      payDeclared: !!routine?.payDeclared,
      showPayReview,
      openReview: () => setReviewOpen(true),
    });

  return {
    today,
    choices,
    snooze,
    figures,
    motivation,
    routine,
    todos,
    /** Des tâches sont affichées (pas toutes remises à plus tard). */
    hasTodos: waiting.length > 0,
    agenda,
    gauge,
    /** Paie à répartir : la première ligne de « À faire » suffit. */
    brief: isPayPending(period, today)
      ? null
      : dailyBrief({ savings: figures.mySavings, weekDelta: figures.weekDelta, todos: waiting, today }),
    showSavingsCard,
    respiteLeft: goodMonths?.current ? respitesLeft(doc.config?.respiteMonths, goodMonths.current.key) : 0,
    ratesEditorOpen,
    reviewOpen,
    openReview: () => setReviewOpen(true),
    /** Bilan du mois précédent, ouvert : ses lignes (calculées seulement alors). */
    reviewLines:
      reviewOpen && payReview
        ? monthSummary({
            review: payReview,
            accounts: pastAccounts,
            fiscal: fiscalConfig,
            events: derived.agendaNext ?? [],
            trackingStartISO: doc.config?.trackingStartDate,
          })
        : undefined,
    runTodo: (a: HomeAction) =>
      runHomeAction(a, { actions, accounts, choices, toggleRatesEditor: () => setRatesEditorOpen(o => !o), openStep }),
  };
};
export type HomeModel = NonNullable<ReturnType<typeof useHomeModel>>;
