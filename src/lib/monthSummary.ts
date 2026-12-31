// « En bref », sous le bilan du mois : quatre lignes écrites par Pécule, sans IA. La cinquième
// est le total mis de côté, déjà en grand sur la carte. Fonction pure.
import type { FiscalConfig, SavingsAccount } from '../types';
import type { AgendaEvent, AgendaKind } from './agenda';
import {
  INTEREST_CREDITED_DEC31_TYPES,
  computeCreditedInterest,
  internalTransfers,
  isSavingsAccount,
  isWithdrawalFlow,
  settledMovements,
} from './finance';
import { parseISODate } from './dates';
import { plainEUR } from './format';
import type { PayReview } from './motivation';

export interface MonthLine {
  id: 'usual' | 'interest' | 'withdrawal' | 'next';
  label: string;
  text: string;
}

/** Rendez-vous qui méritent une ligne : ni la paie ni les prélèvements, qui reviennent chaque mois. */
const NOTABLE: readonly AgendaKind[] = [
  'rates',
  'restitution',
  'fiscal',
  'statement',
  'donations',
  'review',
  'maturity',
  'lep',
];

const day = (iso: string): string => {
  const d = parseISODate(iso);
  return `${d.getDate() === 1 ? '1er' : d.getDate()} ${d.toLocaleDateString('fr-FR', { month: 'long' })}`;
};

/** Intérêts gagnés entre deux dates (livrets : quinzaines terminées), après ce que la banque retient, à cheval sur deux années s'il le faut. */
export const interestBetween = (
  account: SavingsAccount,
  startISO: string,
  endISO: string,
  fiscal: FiscalConfig,
): number => {
  const start = parseISODate(startISO),
    end = parseISODate(endISO);
  let sum = 0;
  for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
    sum +=
      computeCreditedInterest(account, year, fiscal, end).amount -
      (year === start.getFullYear() ? computeCreditedInterest(account, year, fiscal, start).amount : 0);
  }
  return Math.max(0, sum);
};

/** Ceux de tous les comptes que la banque crédite le 31 décembre : l'écran et la notification disent le même montant. */
export const bookletInterestBetween = (
  accounts: readonly SavingsAccount[],
  startISO: string,
  endISO: string,
  fiscal: FiscalConfig,
): number =>
  accounts
    .filter(a => INTEREST_CREDITED_DEC31_TYPES.includes(a.type))
    .reduce((s, a) => s + interestBetween(a, startISO, endISO, fiscal), 0);

export const monthSummary = ({
  review,
  accounts,
  fiscal,
  events = [],
  trackingStartISO,
}: {
  review: Pick<PayReview, 'start' | 'end' | 'saved' | 'usual'>;
  accounts: SavingsAccount[];
  fiscal: FiscalConfig;
  events?: AgendaEvent[];
  trackingStartISO?: string;
}): MonthLine[] => {
  const lines: MonthLine[] = [];
  if (review.usual) {
    const gap = Math.round(review.saved - review.usual.average);
    lines.push({
      id: 'usual',
      label: "D'habitude",
      text: `${plainEUR(review.usual.average)} par mois sur les ${review.usual.months} mois d'avant${Math.abs(gap) < 1 ? '' : gap > 0 ? `, soit ${plainEUR(gap)} de plus cette fois` : `, soit ${plainEUR(-gap)} de moins cette fois`}.`,
    });
  }
  const interest = bookletInterestBetween(accounts, review.start, review.end, fiscal);
  if (interest >= 1)
    lines.push({
      id: 'interest',
      label: 'Intérêts',
      text: `environ ${plainEUR(interest)} gagnés par vos livrets, versés le 31 décembre.`,
    });
  // Ni un virement entre deux comptes d'épargne, ni une écriture de la clôture, ni la baisse d'un
  // compte courant ne sont un retrait ; un virement de l'épargne vers le compte courant en est un.
  const internal = internalTransfers(accounts);
  const out = accounts
    .filter(a => isSavingsAccount(a.type))
    .flatMap(a =>
      settledMovements(a.movements)
        .filter(
          m =>
            !(m.linkId && internal.has(m.linkId)) &&
            isWithdrawalFlow(m, trackingStartISO) &&
            m.date >= review.start &&
            m.date < review.end,
        )
        .map(m => ({ m, name: a.name })),
    )
    .sort((x, z) => z.m.amount - x.m.amount)[0];
  lines.push({
    id: 'withdrawal',
    label: 'Plus gros retrait',
    text: out
      ? `${plainEUR(out.m.amount)} le ${day(out.m.date)} (${out.m.label.trim() || 'sans libellé'}, ${out.name}).`
      : 'aucun.',
  });
  const next = events.find(e => NOTABLE.includes(e.kind));
  if (next) lines.push({ id: 'next', label: 'À venir', text: `${next.title}, le ${day(next.date)}.` });
  return lines;
};
