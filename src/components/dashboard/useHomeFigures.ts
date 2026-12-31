// Où j'en suis, et le mois en cours : les chiffres de l'Accueil (règles dans lib/home, fonctions pures testées).
import type { PayslipRecord, Subscription, SavingsAccount } from '../../types';
import type { AgendaEvent } from '../../lib/agenda';
import { useMemo, useCallback } from 'react';
import {
  savingsOn,
  savingsBefore,
  monthDelta as computeMonthDelta,
  payPeriodSavings,
  savingsProjection,
  upcomingDebits as findUpcomingDebits,
  homeAgenda,
} from '../../lib/home';
import { currentBalance, computeAvailabilityBreakdown, computeUnlockCost } from '../../lib/finance';
import { withClosedAccounts } from '../../lib/closedAccounts';
import { homeSparkline, deltaOverDays } from '../../lib/homeSeries';
import { parseISODate } from '../../lib/dates';
import type { HomeDerived, HomeDoc } from './homeProps';

const NO_PAYSLIPS: PayslipRecord[] = [];
const NO_SUBSCRIPTIONS: Subscription[] = [];
const NO_EVENTS: AgendaEvent[] = [];

/** `today` : AAAA-MM-JJ local. */
export const useHomeFigures = (doc: HomeDoc, derived: HomeDerived, today: string) => {
  const { accounts, closedAccounts, history, fiscalConfig, pays } = doc;
  const { payslips = NO_PAYSLIPS, subscriptions = NO_SUBSCRIPTIONS } = doc;
  const { monthlyPay = 0, agendaNext = NO_EVENTS } = derived;
  const { paydayDay, trackingStartDate } = doc.config ?? {};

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

  return {
    mySavings,
    availability,
    unlockCost,
    pastAccounts,
    spark,
    weekDelta,
    delta30,
    monthDelta,
    period,
    middayToday,
    projection,
    debits,
    agenda,
  };
};
export type HomeFigures = ReturnType<typeof useHomeFigures>;
