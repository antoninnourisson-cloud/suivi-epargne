// Dépôts de garantie et cautions à réclamer (comptes « Argent à récupérer ») : tâche de
// l'Accueil deux semaines avant la date, notification le jour venu.
import { AccountType, type SavingsAccount } from '../types';
import { daysBetween, parseISODate } from './dates';

const TASK_AHEAD_DAYS = 14;

/** Dates passées comprises, tant que l'argent est encore compté sur le compte. */
export const depositsDue = (accounts: SavingsAccount[], today: string, aheadDays = TASK_AHEAD_DAYS): SavingsAccount[] =>
  accounts.filter(
    a =>
      a.type === AccountType.A_RECUPERER &&
      a.ownedAmount > 0 &&
      !!a.contractEndDate &&
      daysBetween(parseISODate(today), parseISODate(a.contractEndDate)) <= aheadDays,
  );
