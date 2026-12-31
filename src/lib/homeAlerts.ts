// Signaux de l'Accueil : épargne à ce jour, livrets presque pleins, comptes vides, dernier mouvement.
// (Extrait de home.ts, code déplacé tel quel ; home.ts le ré-exporte.)
import { AccountType, type FiscalConfig, type PortfolioSnapshot, type SavingsAccount } from '../types';
import { accountCeiling, computeCreditedParentalInterest, currentBalance, depositRoom, ownedChange } from './finance';
import { MS_PER_DAY, formatISODay, parseISODate } from './dates';
import { round2, sumEuros } from './money';

// ---------------------------------------------------------------------------
// Votre épargne à ce jour
// ---------------------------------------------------------------------------

/**
 * Votre part, tous comptes confondus, à la date `today` : les mouvements datés après sont
 * neutralisés, comme sur la courbe (sinon la carte et le dernier point divergeaient).
 */
export const savingsOn = (accounts: SavingsAccount[], today: string): number =>
  sumEuros(accounts.map(a => currentBalance(a, today)));

/**
 * Votre part un jour passé, pour DIRE UNE VARIATION (tendance, « + 200 € en 30 jours ») : celle
 * d'aujourd'hui moins ce qui a bougé depuis. Un compte ajouté hier y est déjà : ce n'est pas une hausse.
 */
export const savingsBefore =
  (accounts: SavingsAccount[], today: string) =>
  (iso: string): number =>
    round2(savingsOn(accounts, today) - ownedChange(accounts, iso, today));

/** Évolution de votre part depuis le point mensuel du mois précédent (null sans point). */
export const monthDelta = (history: PortfolioSnapshot[], current: number, today: string): number | null => {
  const monthStart = `${today.slice(0, 7)}-01`;
  const prev = history
    .filter(h => h.date < monthStart)
    .sort((a, b) => a.date.localeCompare(b.date))
    .pop();
  return prev && prev.ownedAmount !== undefined ? current - prev.ownedAmount : null;
};

// ---------------------------------------------------------------------------
// Signaux de l'Accueil
// ---------------------------------------------------------------------------

export interface CeilingAlert {
  id: string;
  name: string;
  pct: number;
  remaining: number;
}

/**
 * Livrets et épargne logement presque pleins (90 à 100 % du plafond), le plus rempli d'abord.
 * Un livret déjà plein n'appelle aucune action (le plan de placement l'ignore) : il n'est pas rappelé.
 */
export const findCeilingAlerts = (
  accounts: SavingsAccount[],
  fiscalConfig: Pick<FiscalConfig, 'ceilings'>,
): CeilingAlert[] => {
  return accounts
    .map(a => ({ a, ceiling: accountCeiling(a, fiscalConfig) }))
    .filter(({ ceiling }) => ceiling > 0)
    .map(({ a, ceiling }) => ({ a, ceiling, remaining: depositRoom(a, fiscalConfig) }))
    .map(({ a, ceiling, remaining }) => ({
      id: a.id,
      name: a.name,
      pct: ((ceiling - remaining) / ceiling) * 100,
      remaining,
    }))
    .filter(x => x.pct >= 90 && x.pct < 100)
    .sort((x, y) => y.pct - x.pct);
};

/** Comptes à 0 € sans mouvement depuis 60 jours (ou jamais alimentés) : candidats à la suppression. */
export const findInactiveEmptyAccounts = (accounts: SavingsAccount[], now: Date): SavingsAccount[] =>
  accounts.filter(a => {
    if (a.totalAmount !== 0) return false;
    const last = a.movements.reduce<string | null>((max, m) => (!max || m.date > max ? m.date : max), null);
    const ref = last ?? a.openingDate;
    if (!ref) return true; // aucune date connue, jamais alimenté
    return (now.getTime() - parseISODate(ref).getTime()) / MS_PER_DAY >= 60;
  });

/**
 * Jours depuis le dernier mouvement enregistré (tous comptes), null s'il n'y en a aucun. Les
 * mouvements datés dans le futur sont ignorés : un seul rendait le compteur négatif.
 */
export const daysSinceLastMovement = (accounts: SavingsAccount[], now: Date): number | null => {
  const today = formatISODay(now);
  let latest: string | null = null;
  for (const a of accounts)
    for (const m of a.movements) {
      if (m.date <= today && (!latest || m.date > latest)) latest = m.date;
    }
  return latest ? Math.floor((now.getTime() - parseISODate(latest).getTime()) / MS_PER_DAY) : null;
};

/**
 * Intérêts produits cette année par le capital des parents, rappelés en décembre seulement
 * (ils vous reviennent, le capital reste à eux). Intérêts réellement acquis, pas extrapolés, après
 * ce que la banque retient.
 */
export const parentalYearEndInterest = (accounts: SavingsAccount[], fiscal: FiscalConfig, now: Date): number | null => {
  if (now.getMonth() !== 11) return null;
  const { parental } = computeCreditedParentalInterest(accounts, now.getFullYear(), fiscal, now);
  return parental > 1 ? parental : null;
};

/** Placements dont l'argent n'est pas disponible tout de suite (zones hachurées de la courbe). */
export const isConstrainedAccount = (type: AccountType): boolean =>
  [AccountType.ASSURANCE_VIE, AccountType.PEA, AccountType.PEE, AccountType.PER].includes(type);
