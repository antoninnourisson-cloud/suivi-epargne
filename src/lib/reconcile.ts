// Rapprocher un compte de sa banque (AUDIT-PROD-03) : les mouvements notés expliquent-ils son solde ? Ce qui
// reste sans explication : l'écart d'un solde relu, enregistré comme une « Actualisation » sans que l'on ait dit
// d'où il vient, et l'écart que trouve « Vérifier mes données ». Fonctions pures.
import type { AccountMovement, SavingsAccount } from '../types';
import { auditAccounts, type BalancePart } from './audit/auditDocument';
import { fromCents, plus, signedCents, toCents } from './cents';
import { isBalanceReading, isSavingsAccount } from './finance';
import { lastBalanceCheck } from './freshness';

export interface Unexplained {
  /** Id du mouvement (solde relu), ou clé de l'écart (historique). */
  key: string;
  from: 'reading' | 'history';
  part: BalancePart;
  /** Ce que la banque a de plus (+) ou de moins (−) que les mouvements. */
  amount: number;
  /** Jour où le solde a été lu. */
  date?: string;
}

export interface Reconciliation {
  /** Dernier solde lu à la banque. */
  until?: string;
  /** Le plus récent d'abord. */
  gaps: Unexplained[];
  total: number;
}

/**
 * Écart d'un solde relu dont on n'a pas dit l'origine : il compte comme un versement ou un retrait. Une
 * variation de valeur (placement), une ligne « Pas de l'épargne » ou reprise par la clôture ont déjà la leur.
 */
export const isUnexplainedReading = (movements: AccountMovement[], m: AccountMovement): boolean =>
  isBalanceReading(m) &&
  !m.kind &&
  !m.groupId &&
  m.tag !== 'reread' &&
  !movements.some(x => x.rereadOf?.includes(m.id));

/**
 * `null` : rien à rapprocher. Le compte courant bouge tous les jours sans que chaque dépense soit notée, un bien
 * n'a pas de banque, et un compte jamais vérifié ne prouve rien.
 */
export const reconcile = (account: SavingsAccount, todayISO: string): Reconciliation | null => {
  if (!isSavingsAccount(account.type)) return null;
  const history = auditAccounts({ accounts: [account] }).gaps.flatMap((g): Unexplained[] =>
    g.kind === 'balance' ? [{ key: g.key, from: 'history', part: g.part, amount: g.amount }] : [],
  );
  const readings = account.movements
    .filter(m => isUnexplainedReading(account.movements, m))
    .map((m): Unexplained => ({
      key: m.id,
      from: 'reading',
      part: 'own',
      amount: fromCents(signedCents(m)),
      date: m.date,
    }))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const gaps = [...history, ...readings];
  const until = lastBalanceCheck(account, todayISO);
  if (gaps.length === 0 && !until) return null;
  return { until, gaps, total: fromCents(plus(...gaps.map(g => toCents(g.amount)))) };
};

export type Explanation = 'interest' | 'forgotten' | 'correction';

/**
 * Réponses possibles. Des intérêts ne font que monter un solde. Ce qui manque à l'historique de la part des
 * parents ou d'un placement n'est ni un versement ni des intérêts que l'on saurait dater : une correction.
 */
export const explanationsFor = (gap: Unexplained, tracked: boolean): Explanation[] =>
  gap.from === 'history' && (gap.part === 'parental' || tracked)
    ? ['correction']
    : gap.amount > 0
      ? ['interest', 'forgotten', 'correction']
      : ['forgotten', 'correction'];
