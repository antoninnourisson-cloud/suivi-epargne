// Ce que raconte la courbe d'Évolution : des repères datés sur les mois où quelque chose l'a fait
// bouger (capital rendu, gros retrait, livret plein, palier, prime, cours), et « il y a un an ».
// Un point de la courbe vaut la fin de son mois (lib/monthlyPoints). Fonctions pures.
import { AccountType, type GlobalAppData, type PortfolioSnapshot } from '../types';
import { withClosedAccounts } from './closedAccounts';
import { formatISODay } from './dates';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import {
  accountCeiling,
  balanceAt,
  ceilingsOn,
  existedAt,
  internalTransfers,
  isSavingsAccount,
  isWithdrawalFlow,
  settledMovements,
} from './finance';
import { formatEUR, formatSignedEUR } from './format';
import { SAVINGS_TIERS } from './motivation';
import { must } from './must';

export interface CurveMark {
  /** 'YYYY-MM' : mois du point marqué. */
  month: string;
  /** Numéro écrit sur la courbe et devant l'explication. */
  n: number;
  texts: string[];
}
type StoryData = Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'pays' | 'parentalRestitution' | 'fiscalConfig'>;

/** Au-delà, les numéros se chevauchent sur un téléphone. */
const MAX_MARKS = 6;
const MAX_TEXTS = 3;
const BIG_WITHDRAWAL = 1000;
const BIG_BONUS = 300;
const LIVRETS = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];
const eur = (n: number) => formatEUR(n, 0);

/** Dernier jour d'un mois, pour comparer des textes AAAA-MM-JJ : « 31 » les couvre tous. */
const endOf = (month: string) => `${month}-31`;

export const curveMarks = (history: PortfolioSnapshot[], data: StoryData): CurveMark[] => {
  const points = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const months = points.map(p => p.date.slice(0, 7));
  // Le premier point n'a pas de saut à expliquer.
  const shown = new Set(months.slice(1));
  const found: { month: string; text: string; rank: number; weight: number }[] = [];
  const add = (month: string, rank: number, weight: number, text: string) => {
    if (shown.has(month)) found.push({ month, rank, weight, text });
  };

  const done = data.parentalRestitution?.done;
  if (done) {
    const given = done.accounts.reduce((s, a) => s + a.amount, 0);
    add(
      done.date.slice(0, 7),
      0,
      given,
      done.kept
        ? `Vos parents vous laissent leur capital${given > 0 ? ` (${eur(given)})` : ''} : votre part monte d'autant, sans compter comme de l'épargne.`
        : `Capital rendu à vos parents${given > 0 ? ` (${eur(given)})` : ''}. Votre part, elle, n'a pas baissé.`,
    );
  }
  const market = new Map<string, number>();
  const accounts = withClosedAccounts(data);
  const internal = internalTransfers(accounts);
  for (const a of accounts) {
    for (const m of settledMovements(a.movements)) {
      const month = m.date.slice(0, 7);
      if (m.kind === 'valuation')
        market.set(month, (market.get(month) ?? 0) + (m.type === 'IN' ? m.amount : -m.amount));
      else if (
        isSavingsAccount(a.type) &&
        isWithdrawalFlow(m) &&
        !(m.linkId && internal.has(m.linkId)) &&
        m.amount >= BIG_WITHDRAWAL
      )
        add(month, 1, m.amount, `Retrait de ${eur(m.amount)} : ${m.label} (${a.name}).`);
    }
    if (LIVRETS.includes(a.type)) {
      // Le plafond de chaque mois : un livret plein avant une hausse l'était vraiment (AUDIT-FIN-36).
      const ceilings = months.map(month =>
        accountCeiling(a, ceilingsOn(data.fiscalConfig ?? DEFAULT_FISCAL_CONFIG, endOf(month))),
      );
      const full = months.map((month, i) => balanceAt(a, endOf(month), 'total') >= (ceilings[i] ?? Infinity) - 0.5);
      // Ajouté à Pécule déjà plein : il ne s'est pas rempli ce mois-là.
      const at = full.findIndex((f, i) => {
        const previous = months[i - 1];
        return previous !== undefined && f && !full[i - 1] && existedAt(a, endOf(previous));
      });
      if (at > 0) {
        const ceiling = must(ceilings[at], 'plafond de ce mois');
        add(must(months[at], 'mois du plafond atteint'), 2, ceiling, `${a.name} plein (${eur(ceiling)}).`);
      }
    }
  }
  for (const tier of SAVINGS_TIERS) {
    const at = points.findIndex((p, i) => {
      const previous = points[i - 1];
      return previous !== undefined && p.ownedAmount >= tier && previous.ownedAmount < tier;
    });
    if (at > 0) add(must(months[at], 'mois du palier'), 3, tier, `${eur(tier)} à vous, pour la première fois.`);
  }
  for (const p of data.pays ?? []) {
    const extra = p.kind === 'extra' ? p.amount : (p.bonus ?? 0);
    if (extra >= BIG_BONUS)
      add(
        p.receivedOn.slice(0, 7),
        4,
        extra,
        p.kind === 'extra' ? `Versement en plus de ${eur(extra)}.` : `Prime de ${eur(extra)}.`,
      );
  }
  for (const [month, change] of market) {
    const owned = points.find(p => p.date.startsWith(month))?.ownedAmount ?? 0;
    if (Math.abs(change) >= 300 && Math.abs(change) >= owned * 0.03)
      add(month, 5, Math.abs(change), `Cours de vos placements : ${formatSignedEUR(change, 0)}.`);
  }

  found.sort((a, b) => a.rank - b.rank || b.weight - a.weight);
  const kept = new Map<string, string[]>();
  for (const f of found) {
    const texts = kept.get(f.month);
    if (texts) {
      if (texts.length < MAX_TEXTS) texts.push(f.text);
    } else if (kept.size < MAX_MARKS) kept.set(f.month, [f.text]);
  }
  return [...kept].sort(([a], [b]) => a.localeCompare(b)).map(([month, texts], i) => ({ month, n: i + 1, texts }));
};

/** Votre part il y a un an et aujourd'hui (sans le capital des parents) ; null si elle n'a pas grandi. */
export const yearAgo = (history: PortfolioSnapshot[], today: Date): { then: number; now: number } | null => {
  const points = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const last = points[points.length - 1];
  const target = formatISODay(new Date(today.getFullYear() - 1, today.getMonth(), 1)).slice(0, 7);
  const before = points.find(p => p.date.startsWith(target));
  if (!last || !before || before.ownedAmount < 1 || last.ownedAmount < before.ownedAmount + 1) return null;
  return { then: before.ownedAmount, now: last.ownedAmount };
};
