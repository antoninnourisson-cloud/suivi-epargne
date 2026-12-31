// Motivation sur l'Accueil : bons mois, jalons (et leur première célébration), bilan du mois précédent.
import { useMemo, useCallback, useEffect } from 'react';
import {
  motivationSettings,
  computeGoodMonths,
  computeMilestones,
  nextMilestone,
  computePayReview,
} from '../../lib/motivation';
import { loanProgress, loanOutText } from '../../lib/loan';
import { expectedRestitution, monthsUntilRestitution } from '../../lib/finance';
import { parseISODate } from '../../lib/dates';
import { milestoneDates } from '../../lib/milestoneDates';
import { isPayReviewDone } from '../../lib/payRecords';
import type { HomeActions, HomeDerived, HomeDoc } from './homeProps';
import type { HomeFigures } from './useHomeFigures';

export const useHomeMotivation = (
  doc: HomeDoc,
  derived: HomeDerived,
  { mySavings, pastAccounts }: Pick<HomeFigures, 'mySavings' | 'pastAccounts'>,
  today: string,
  onMarkMilestonesSeen: HomeActions['markMilestonesSeen'],
) => {
  const { accounts, fiscalConfig, payslips, pays, loan, parentalRestitution } = doc;
  const { paydayDay, trackingStartDate, gamification, goodMonthThreshold, respiteMonths } = doc.config ?? {};
  const { milestonesSeen, payReviewsDone, rfrByYear, savingsSplit } = doc.config ?? {};
  const { emergency, monthPlan, loanOut, depositLeft, reserveOut } = derived;
  const assumedRates = derived.projectionHypotheses?.rates;
  const restitutionDoneOn = parentalRestitution?.done?.date;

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
  // Restitution : la même date sert aux jalons, aux alertes et aux tâches.
  const restitution = useMemo(
    () => expectedRestitution(accounts, parentalRestitution, parseISODate(today)),
    [accounts, parentalRestitution, today],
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

  return {
    motivation,
    goodMonths,
    monthlySpending,
    milestones,
    restitution,
    forecastMilestones,
    upcomingMilestone,
    freshMilestones,
    payReview,
    showPayReview,
  };
};
export type HomeMotivation = ReturnType<typeof useHomeMotivation>;
