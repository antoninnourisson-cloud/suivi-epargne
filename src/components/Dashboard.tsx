// Accueil, dans un ordre fixe : votre épargne, « À faire », le mois en cours, ce qui arrive, les bons
// mois en une ligne, puis « Plus de détails » (repliable). Rien n'y est dit deux fois. Les règles
// sont dans lib/home (fonctions pures testées), le modèle dans dashboard/useHomeModel ; ici,
// seulement le rendu.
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
import { WelcomeCard, AgendaCard, EmergencyCard, RoutineDone } from './dashboard/HomeCards';
import { RegulatedRatesEditor } from './RegulatedRatesEditor';
import { GoodMonthsCard, GoodMonthsLine } from './motivation/GoodMonthsCard';
import { capitalize, elideDe } from '../lib/format';
import { FoldedPayReview } from './motivation/FoldedPayReview';
import { SavingsCard, SavingsRateCard } from './dashboard/SavingsCard';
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
  return (
    <div className="max-w-180">
      <WelcomeCard onAddAccount={actions.addAccount} onNavigate={actions.navigate} />
    </div>
  );
};

/** « À faire » : chaque tâche avec son icône et ses boutons, la routine du mois à côté du titre. */
const HomeTodos = ({ model, doc, actions }: { model: HomeModel; doc: DashboardProps['doc']; actions: HomeActions }) => {
  const { todos, runTodo: run, ratesEditorOpen, snooze, routine } = model;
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
  const name = routine && `Routine ${elideDe(routine.monthName)}`;
  if (!model.hasTodos) return routine?.complete ? <RoutineDone label={`${name} faite`} /> : null;
  const note = routine
    ? routine.complete
      ? `${name} faite`
      : `${name} : ${routine.doneCount}/${routine.steps.length}`
    : undefined;
  return <TodoList items={items} snooze={snooze} note={note} />;
};

/** Ce qui arrive, et les bons mois : côte à côte quand l'Accueil n'a qu'une colonne large. */
const HomeRest = ({ model, actions }: { model: HomeModel; actions: HomeActions }) => {
  const { goodMonths, freshMilestones } = model.motivation;
  const { debits } = model.figures;
  const { markMilestonesSeen } = actions;
  const hasMonths = !!goodMonths && goodMonths.months.length > 0;
  const hasAgenda = model.agenda.length > 0 || debits.length > 0;
  if (!hasMonths && !hasAgenda) return null;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 wide:grid-cols-1 gap-4 items-start">
      {hasAgenda && <AgendaCard events={model.agenda} debits={debits} onNavigate={actions.navigate} />}
      {hasMonths && (
        <GoodMonthsLine
          summary={goodMonths}
          today={model.today}
          fresh={freshMilestones}
          onAcknowledge={markMilestonesSeen ? () => markMilestonesSeen(freshMilestones.map(m => m.id)) : undefined}
        />
      )}
    </div>
  );
};

const NO_ACTIONS: HomeActions = {};
/** Une colonne vide s'efface : l'autre prend toute la largeur. */
const HOME_COLUMN = 'min-w-0 wide:flex-1 space-y-4 empty:hidden';

export const Dashboard: React.FC<DashboardProps> = ({ askSlot, ...props }) => {
  const { doc, derived = {}, actions = NO_ACTIONS } = props;
  const { emergency, monthlyPay = 0, yearGoal } = derived;
  const model = useHomeModel(props);
  if (!model) return <EmptyHome actions={actions} />;

  const { today, choices, figures, brief } = model;
  const { projection, period } = figures;
  const { payReview, showPayReview, goodMonths, milestones, upcomingMilestone, forecastMilestones } = model.motivation;
  const hasRate = monthlyPay > 0;
  const hasMonths = !!goodMonths && goodMonths.months.length > 0;
  const moreSummary = capitalize(
    [
      hasRate && "taux d'épargne",
      hasMonths && 'jalons',
      emergency && 'épargne de précaution',
      projection && 'projection',
      'évolution',
    ]
      .filter(Boolean)
      .join(', '),
  );

  return (
    <div className="space-y-4">
      <PageHeader visuallyHidden title="Accueil" />
      {brief && <DailyBrief today={today} text={brief} />}

      {/* Grand écran : où j'en suis et quoi faire à gauche, le mois et la suite à droite. */}
      <div className="flex flex-col gap-4 wide:flex-row wide:items-start">
        <div className={HOME_COLUMN}>
          {/* 1. Où j'en suis : le chiffre principal, sa tendance et sa disponibilité. */}
          <HomeHero figures={figures} hasParentalCapital={doc.accounts.some(a => a.parentalCapital > 0)} />

          {/* 2. Ce qu'il y a à faire : la paie, la routine du mois et les alertes, dans une seule liste. */}
          <HomeTodos model={model} doc={doc} actions={actions} />
        </div>

        <div className={HOME_COLUMN}>
          {/* 3. Le mois : bilan du précédent (s'il n'a pas été vu dans le rituel de paie), puis celui en cours. */}
          {showPayReview && payReview && (
            <FoldedPayReview
              review={payReview}
              open={model.reviewOpen}
              lines={model.reviewLines}
              onOpen={model.openReview}
              onAction={actions.navigate}
              onValidate={() => actions.validatePayReview?.(payReview.key)}
            />
          )}
          {model.showSavingsCard && (
            <SavingsCard gauge={model.gauge} period={period} yearGoal={yearGoal ?? undefined} />
          )}

          {/* 4. Ce qui arrive, et les bons mois. */}
          <HomeRest model={model} actions={actions} />
          {askSlot}
          <InstallPrompt />
        </div>
      </div>

      {/* 5. Pour aller plus loin : repliable, mémorisé ; rien n'est calculé tant que c'est replié. */}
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
            monthDelta={figures.monthDelta}
            savingsRate={
              hasRate && (
                <SavingsRateCard
                  period={period}
                  monthlyPay={monthlyPay}
                  goal={model.gauge.hasPlan ? model.gauge.plan : 0}
                />
              )
            }
            goodMonths={
              hasMonths && (
                <GoodMonthsCard
                  summary={goodMonths}
                  today={today}
                  milestones={milestones}
                  next={upcomingMilestone}
                  respiteLeft={model.respiteLeft}
                  onSetRespite={actions.setRespite}
                  forecastMilestones={forecastMilestones}
                />
              )
            }
            emergency={emergency && <EmergencyCard emergency={emergency} onSetMonths={actions.setEmergencyMonths} />}
          />
        )}
      </div>
    </div>
  );
};
