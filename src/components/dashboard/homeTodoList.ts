// Ce que l'Accueil donne à la liste « À faire » (règles dans lib/homeTodos).
import type { HomeDerived } from './homeProps';
import {
  type HomeCapabilities,
  type HomeTodoInput,
  type HomeTodo,
  buildHomeTodos,
  daysSinceLastMovement,
  parentalYearEndInterest,
  findInactiveEmptyAccounts,
  findCeilingAlerts,
} from '../../lib/home';
import type { useHomeChoices } from './useHomeChoices';
import type { Alert } from '../../lib/alerts';
import { findStaleBalances } from '../../lib/freshness';
import { findDueRecurring, findStaleRegulatedRates, findFiscalReview, findAvRateUpdatesDue } from '../../lib/finance';
import { duePlannedWithdrawals } from '../../lib/plannedWithdrawals';
import { wishesToComplete } from '../../lib/wishes';
import { advanceReminders } from '../../lib/advances';
import { depositsDue } from '../../lib/deposits';
import type { DashboardProps } from './homeProps';
import type { HomeFigures } from './useHomeFigures';
import type { HomeMotivation } from './useHomeMotivation';

export interface HomeTodoSources extends Pick<DashboardProps, 'doc' | 'payRaise' | 'rateChanges'> {
  derived: HomeDerived;
  can: HomeCapabilities;
  /** Choix gardés sur l'appareil. */
  choices: Pick<ReturnType<typeof useHomeChoices>, 'skippedRecurring' | 'dismissedRateRevision' | 'taxReturnFiled'>;
  ratesEditorOpen: boolean;
  pastAccounts: HomeFigures['pastAccounts'];
  restitution: HomeMotivation['restitution'];
  alerts: Alert[];
  yearEndTax: HomeTodoInput['yearEndTax'];
  backupCodeCheckDue: HomeTodoInput['backupCodeCheckDue'];
  backupProblem: HomeTodoInput['backupProblem'];
  routine: HomeTodoInput['routine'];
  now: Date;
  /** Jour affiché, AAAA-MM-JJ. */
  today: string;
}

export const homeTodoList = ({
  doc,
  derived,
  payRaise,
  rateChanges,
  can,
  choices,
  ratesEditorOpen,
  pastAccounts,
  restitution,
  alerts,
  yearEndTax,
  backupCodeCheckDue,
  backupProblem,
  routine,
  now,
  today,
}: HomeTodoSources): HomeTodo[] => {
  const { accounts, fiscalConfig, recurringMovements = [], advances, pays, wishes = [] } = doc;
  const { taxReturnFiledYear, rfrByYear, lastExportAt, plannedWithdrawals } = doc.config ?? {};
  const { lepTimeline, taxReturnAlert, emergency, yearClosing, occasionalTodos } = derived;
  return buildHomeTodos({
    now,
    accounts,
    fiscalConfig,
    can,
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
    routine,
    plannedWithdrawals: duePlannedWithdrawals(plannedWithdrawals, today),
    rateChanges,
    wishesToComplete: wishesToComplete(wishes),
    advanceReminders: advanceReminders(advances, pays ?? [], today),
    depositsDue: depositsDue(accounts, today),
    yearEndTax,
    occasional: occasionalTodos,
  });
};
