// Frais de la banque notés : relus à chaque ouverture, donc à part de la lecture des relevés, qui n'est
// chargée qu'à l'usage.
import type { BankFee } from '../types';
import { isRealDay } from './dates';
import { round2 } from './money';

/** Total des frais d'une année. */
export const feesOfYear = (fees: Pick<BankFee, 'date' | 'amount'>[], year: number): number =>
  round2(fees.filter(f => f.date.startsWith(`${year}-`)).reduce((s, f) => s + f.amount, 0));

/** Frais relus du fichier : une ligne illisible est écartée, les autres restent. */
export const sanitizeBankFees = (raw: unknown): BankFee[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  return raw.flatMap((e): BankFee[] => {
    const f = e as Partial<BankFee> | null;
    if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id || seen.has(f.id) || !isRealDay(f.date))
      return [];
    if (typeof f.amount !== 'number' || !Number.isFinite(f.amount) || !(f.amount > 0)) return [];
    seen.add(f.id);
    return [
      {
        ...f,
        id: f.id,
        date: f.date,
        amount: round2(f.amount),
        label: typeof f.label === 'string' && f.label.trim() ? f.label.trim() : 'Frais',
      },
    ];
  });
};
