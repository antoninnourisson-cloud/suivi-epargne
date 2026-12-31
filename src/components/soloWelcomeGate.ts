// Première ouverture « en solo », après la restitution du capital des parents : une page à lire,
// une seule fois par appareil. Décidé ici, sans charger la page (SoloWelcome.tsx).
import type { ParentalRestitution, SavingsAccount } from '../types';
import { daysBetween, parseISODate } from '../lib/dates';
import { lsGet, lsSet } from '../lib/storage';

const SEEN_KEY = 'solo_welcome_seen';
/** Au-delà, un appareil neuf ne ressort pas un vieux souvenir. */
const MAX_AGE_DAYS = 45;

export const soloWelcomePending = (
  restitution: ParentalRestitution | undefined,
  accounts: Pick<SavingsAccount, 'parentalCapital'>[],
  today: string,
): boolean => {
  const doneOn = restitution?.done?.date;
  if (!doneOn || doneOn > today || daysBetween(parseISODate(doneOn), parseISODate(today)) > MAX_AGE_DAYS) return false;
  if (accounts.some(a => a.parentalCapital > 0)) return false;
  return lsGet(SEEN_KEY) !== doneOn;
};

export const markSoloWelcomeSeen = (doneOn: string) => lsSet(SEEN_KEY, doneOn);
