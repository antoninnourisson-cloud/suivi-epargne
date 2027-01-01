// Le nom affiché d'un type de compte. La valeur enregistrée dans le fichier (`AccountType`) ne s'affiche jamais.
import { AccountType } from '../types';

/** Nom affiché dans la liste « Type » (la valeur enregistrée reste celle de l'enum). */
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  [AccountType.LIVRET_A]: 'Livret A',
  [AccountType.LDDS]: 'LDDS',
  [AccountType.LEP]: 'LEP',
  [AccountType.LIVRET_BANCAIRE]: 'Livret bancaire (imposé)',
  [AccountType.CEL]: 'CEL (compte épargne logement)',
  [AccountType.PEL]: 'PEL (plan épargne logement)',
  [AccountType.COMPTE_A_TERME]: 'Compte à terme',
  [AccountType.COMPTE_COURANT]: 'Compte courant',
  [AccountType.PEA]: 'PEA',
  [AccountType.CTO]: 'Compte-titres (CTO)',
  [AccountType.PER]: 'PER (épargne retraite)',
  [AccountType.ASSURANCE_VIE]: 'Assurance vie',
  [AccountType.PEE]: 'PEE (épargne salariale)',
  [AccountType.CRYPTO]: 'Crypto',
  [AccountType.IMMOBILIER]: 'Immobilier',
  [AccountType.A_RECUPERER]: 'Argent à récupérer (dépôt, caution)',
  [AccountType.AUTRE]: 'Autre',
};

/** Le type sans sa précision entre parenthèses : « PEE », « Compte courant ». */
export const shortTypeLabel = (type: AccountType): string => ACCOUNT_TYPE_LABELS[type].replace(/ \(.*\)$/, '');

/** Nom d'un compte laissé sans nom, et exemple du champ : « Compte courant - Ma banque ». */
export const defaultAccountName = (type: AccountType, institution: string): string =>
  [shortTypeLabel(type), institution.trim()].filter(Boolean).join(' - ');

const plainWords = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Le type à écrire près du nom d'un compte ; rien quand le nom le dit déjà (« Livret A », « Assurance-Vie »). */
export const typeBesideName = ({ name, type }: { name: string; type: AccountType }): string | undefined =>
  ` ${plainWords(name)} `.includes(` ${plainWords(shortTypeLabel(type))} `) ? undefined : ACCOUNT_TYPE_LABELS[type];
