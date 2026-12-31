// Épargne de précaution : ce qui y compte, sa cible, ce qu'elle permet de tenir. Fonctions pures, testées.
import { AccountType, type SavingsAccount } from '../types';
import { currentAccountBuffer } from './idleCash';

/**
 * Comptes disponibles sans délai ni impôt : ce qui compte pour la précaution. Livret
 * bancaire et CEL aussi : retraits libres (garder 300 € sur un CEL).
 */
const EMERGENCY_TYPES = [
  AccountType.LIVRET_A,
  AccountType.LDDS,
  AccountType.LEP,
  AccountType.LIVRET_BANCAIRE,
  AccountType.CEL,
  AccountType.COMPTE_COURANT,
];
export const DEFAULT_EMERGENCY_MONTHS = 3;

export interface EmergencyFund {
  months: number;
  monthlySpending: number; // charges fixes + argent plaisir
  target: number;
  current: number; // votre part seulement (le capital des parents n'est pas à vous)
  /** Gardé sur le compte courant pour les dépenses du quotidien : pas compté dans `current` (toujours renseigné par computeEmergencyFund). */
  cashBuffer?: number;
  /** Réservé au prêt étudiant (lib/loan, loanReserveOf) : pas compté dans `current` non plus. */
  reserved?: number;
  missing: number;
  pct: number;
  reached: boolean;
  /**
   * Durée de survie (ex-carte du Pilotage, même chiffre) : l'épargne disponible, placements
   * compris (availableSavingsOf, PAS la base de la jauge), en mois de charges fixes seules
   * (virements fixes, abonnements compris), sans revenu. Absente sans charge fixe.
   */
  survival?: { fixedCharges: number; savings: number; months: number };
}

/**
 * Épargne disponible de la durée de survie, comme l'ancienne carte du Pilotage : votre part sur
 * tous les comptes (placements, assurance vie et comptes courants compris), sauf l'immobilier,
 * l'épargne retraite et salariale bloquée (PER, PEE) et les contrats à échéance.
 */
const availableSavingsOf = (accounts: Pick<SavingsAccount, 'type' | 'ownedAmount' | 'contractEndDate'>[]): number =>
  accounts
    .filter(
      a =>
        !a.contractEndDate &&
        ![AccountType.IMMOBILIER, AccountType.PER, AccountType.PEE, AccountType.A_RECUPERER].includes(a.type),
    )
    .reduce((s, a) => s + a.ownedAmount, 0);

/**
 * Épargne de précaution disponible (votre part) : livrets et comptes sans délai, plus ce qui
 * dépasse sur les comptes courants le coussin des dépenses du quotidien (`cashBuffer`, un mois
 * et demi de dépenses, le même que l'alerte « argent qui dort ») : un même euro ne sert pas
 * deux fois, aux dépenses du mois et à l'imprévu.
 */
export const emergencySavingsOf = (
  accounts: Pick<SavingsAccount, 'type' | 'ownedAmount'>[],
  cashBuffer: number,
): number => {
  const current = accounts
    .filter(a => a.type === AccountType.COMPTE_COURANT)
    .reduce((s, a) => s + Math.max(0, a.ownedAmount), 0);
  const others = accounts
    .filter(a => a.type !== AccountType.COMPTE_COURANT && EMERGENCY_TYPES.includes(a.type))
    .reduce((s, a) => s + Math.max(0, a.ownedAmount), 0);
  return others + Math.max(0, current - Math.max(0, cashBuffer));
};

export const computeEmergencyFund = (
  accounts: SavingsAccount[],
  monthlySpending: number,
  months: number = DEFAULT_EMERGENCY_MONTHS,
  /** Charges fixes seules (sans le plaisir) : base de la durée de survie. */
  fixedCharges?: number,
  /** Somme réservée au prêt étudiant : elle a déjà un usage. */
  reserved: number = 0,
): EmergencyFund | null => {
  if (!(monthlySpending > 0) || !(months > 0)) return null;
  const target = Math.round(monthlySpending * months);
  const cashBuffer = currentAccountBuffer(monthlySpending);
  const current = Math.max(0, emergencySavingsOf(accounts, cashBuffer) - reserved);
  const missing = Math.max(0, target - current);
  const savings =
    fixedCharges !== undefined && fixedCharges > 0 ? Math.max(0, availableSavingsOf(accounts) - reserved) : 0;
  const survival =
    fixedCharges !== undefined && fixedCharges > 0
      ? { fixedCharges, savings, months: savings / fixedCharges }
      : undefined;
  return {
    months,
    monthlySpending,
    target,
    current,
    cashBuffer,
    missing,
    pct: Math.min(100, (current / target) * 100),
    reached: missing <= 0,
    ...(reserved > 0 ? { reserved } : {}),
    ...(survival ? { survival } : {}),
  };
};

/** Durée en toutes lettres, au mois entier inférieur : « moins d'un mois », « 7 mois », « 1 an et 2 mois ». */
export const survivalLabel = (months: number): string => {
  if (!Number.isFinite(months)) return 'plus de 10 ans';
  const whole = Math.floor(months);
  if (whole < 1) return "moins d'un mois";
  if (whole >= 120) return 'plus de 10 ans';
  const years = Math.floor(whole / 12);
  const rest = whole % 12;
  if (years === 0) return `${whole} mois`;
  const y = `${years} an${years > 1 ? 's' : ''}`;
  return rest === 0 ? y : `${y} et ${rest} mois`;
};
