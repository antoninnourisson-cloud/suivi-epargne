// Accueil : votre épargne et sa disponibilité, la liste « À faire », le mois en cours et ce qui
// arrive, puis « Plus de détails » (repliable). Les règles sont dans lib/home (fonctions pures
// testées), le modèle dans dashboard/useHomeModel ; ici, seulement le rendu.
import type { HomeTodoIcon } from '../lib/home';
import { type TodoSpec, TodoList } from './TodoList';
import {
  Clock,
  Repeat,
  ShieldAlert,
  Percent,
  PiggyBank,
  Trash2,
  Landmark,
  ClipboardCheck,
  TrendingUp,
  AlertTriangle,
  Download,
  LifeBuoy,
  Wallet,
  ArrowRightLeft,
  Gift,
  FileWarning,
  CalendarCheck,
  ChevronDown,
} from 'lucide-react';
import { useCountUp } from '../hooks/useCountUp';
import { WelcomeCard, AgendaCard, EmergencyCard } from './dashboard/HomeCards';
import { RegulatedRatesEditor } from './RegulatedRatesEditor';
import { GoodMonthsCard } from './motivation/GoodMonthsCard';
import type { HomeBlock } from '../lib/homeMoment';
import { MonthRoutineCard } from './dashboard/MonthRoutineCard';
import { FoldedPayReview } from './motivation/FoldedPayReview';
import { SavingsCard } from './dashboard/SavingsCard';
import { PageHeader } from './ui';
import { InstallPrompt } from './InstallPrompt';
import { HomeMore } from './dashboard/HomeMore';
import React from 'react';
import { DailyBrief } from './dashboard/DailyBrief';
import type { DashboardProps, HomeActions } from './dashboard/homeProps';
import { HomeHero } from './dashboard/HomeHero';
import { useHomeModel, type HomeModel } from './dashboard/useHomeModel';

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

/** Premier lancement. Le total de départ est retenu : le premier compte fera monter le chiffre depuis zéro. */
const EmptyHome = ({ actions }: { actions: HomeActions }) => {
  useCountUp(0);
  return <WelcomeCard onAddAccount={actions.addAccount} onNavigate={actions.navigate} />;
};

/** « À faire » : chaque tâche avec son icône et ses boutons ; l'éditeur de taux s'ouvre sous la sienne. */
const HomeTodos = ({ model, doc, actions }: { model: HomeModel; doc: DashboardProps['doc']; actions: HomeActions }) => {
  const { todos, runTodo: run, ratesEditorOpen, snooze } = model;
  const { applyRates } = actions;
  const items: TodoSpec[] = todos.map(({ icon, primary, secondary, ...t }) => ({
    ...t,
    icon: TODO_ICONS[icon],
    primary: primary && { label: primary.label, onClick: () => run(primary.action) },
    secondary: secondary && { label: secondary.label, onClick: () => run(secondary.action) },
    extra:
      t.key === 'rates' && ratesEditorOpen && applyRates ? (
        <RegulatedRatesEditor accounts={doc.accounts} onApplyRates={applyRates} />
      ) : undefined,
  }));
  return <TodoList items={items} snooze={snooze} />;
};

/** Bons mois et prochaines échéances, côte à côte sur un grand écran. */
const HomeRest = ({ model, actions }: { model: HomeModel; actions: HomeActions }) => {
  const { goodMonths, milestones, upcomingMilestone, freshMilestones, forecastMilestones } = model.motivation;
  const { agenda, debits } = model.figures;
  const { markMilestonesSeen } = actions;
  const goodMonthsCard = goodMonths && goodMonths.months.length > 0 && (
    <GoodMonthsCard
      summary={goodMonths}
      today={model.today}
      milestones={milestones}
      next={upcomingMilestone}
      fresh={freshMilestones}
      respiteLeft={model.respiteLeft}
      onSetRespite={actions.setRespite}
      forecastMilestones={forecastMilestones}
      onAcknowledge={markMilestonesSeen ? () => markMilestonesSeen(freshMilestones.map(m => m.id)) : undefined}
    />
  );
  const hasAgenda = agenda.length > 0 || debits.length > 0;
  if (!goodMonthsCard && !hasAgenda) return null;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {goodMonthsCard}
      {hasAgenda && <AgendaCard events={agenda} debits={debits} onNavigate={actions.navigate} />}
    </div>
  );
};

const NO_ACTIONS: HomeActions = {};

export const Dashboard: React.FC<DashboardProps> = ({ askSlot, ...props }) => {
  const { doc, derived = {}, actions = NO_ACTIONS } = props;
  const { emergency, monthlyPay = 0, yearGoal } = derived;
  const model = useHomeModel(props);
  if (!model) return <EmptyHome actions={actions} />;

  const { today, choices, figures, routine, brief } = model;
  const { projection } = figures;
  const { payReview, showPayReview } = model.motivation;
  const moreSummary = `${projection ? 'Projection, évolution' : 'Évolution'}${emergency ? ', épargne de précaution' : ''} et répartition par établissement`;
  const blocks: Record<HomeBlock, React.ReactNode> = {
    ask: askSlot,
    // Routine du mois d'épargne, étape par étape ; repliée en une ligne une fois faite.
    routine: routine && <MonthRoutineCard routine={routine} onOpen={model.openStep} />,
    // Bilan du mois d'épargne précédent, s'il n'a pas été vu dans le rituel de paie.
    review: showPayReview && payReview && (
      <FoldedPayReview
        review={payReview}
        open={model.reviewOpen}
        lines={model.reviewLines}
        onOpen={model.openReview}
        onAction={actions.navigate}
        onValidate={() => actions.validatePayReview?.(payReview.key)}
      />
    ),
    todo: <HomeTodos model={model} doc={doc} actions={actions} />,
    month: model.showSavingsCard && (
      <SavingsCard
        gauge={model.gauge}
        period={figures.period}
        monthlyPay={monthlyPay}
        onPayReceived={model.openPaySheet}
        yearGoal={yearGoal ?? undefined}
      />
    ),
    rest: <HomeRest model={model} actions={actions} />,
  };

  return (
    <div className="space-y-6">
      <PageHeader visuallyHidden title="Accueil" />
      <InstallPrompt />
      {brief && <DailyBrief today={today} text={brief} />}

      {/* 1. Où j'en suis : le chiffre principal, sa tendance et sa disponibilité. */}
      <HomeHero
        figures={figures}
        hasParentalCapital={doc.accounts.some(a => a.parentalCapital > 0)}
        moment={model.moment}
      />

      {/* 2. Les blocs du mois, dans l'ordre du moment (lib/homeMoment). */}
      {model.blockOrder.map(key => (
        <React.Fragment key={key}>{blocks[key]}</React.Fragment>
      ))}

      {/* 3. Pour aller plus loin : repliable, mémorisé ; rien n'est calculé tant que c'est replié. */}
      <div>
        <button
          type="button"
          onClick={choices.toggleMore}
          aria-expanded={choices.moreOpen}
          aria-controls="home-more"
          className="w-full flex items-center justify-between gap-3 px-5 py-3 rounded-2xl border border-outline-variant text-left hover:bg-on-surface/8 transition-colors"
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
            accounts={doc.accounts}
            closedAccounts={doc.closedAccounts}
            projection={projection}
            emergency={emergency && <EmergencyCard emergency={emergency} onSetMonths={actions.setEmergencyMonths} />}
          />
        )}
      </div>
    </div>
  );
};
