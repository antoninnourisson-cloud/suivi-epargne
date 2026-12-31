// État du compte courant pour « Rendement » : solde à vérifier, argent présent.
import { AccountType, type SavingsAccount } from '../../types';
import { CURRENT_ACCOUNT_FRESH_DAYS, balanceFreshness, isRecentlyChecked } from '../../lib/freshness';

// Seulement sur un solde de compte courant constaté depuis moins de 15 jours (sinon il a pu
// fondre depuis : on demande de le vérifier).
export const currentAccountStatus = (accounts: SavingsAccount[], today: Date) => {
  const currentAccounts = accounts.filter(a => a.type === AccountType.COMPTE_COURANT);
  const staleCurrent = currentAccounts
    .filter(a => !isRecentlyChecked(a, CURRENT_ACCOUNT_FRESH_DAYS, today))
    .map(a => ({ a, f: balanceFreshness(a, today) }))[0];
  const hasCash = currentAccounts.some(a => a.ownedAmount > 0);
  return { staleCurrent, hasCash };
};

export type StaleCurrent = ReturnType<typeof currentAccountStatus>['staleCurrent'];
