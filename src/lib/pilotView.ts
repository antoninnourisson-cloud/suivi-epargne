// Mise en forme de l'écran Pilotage : barre de la paie, lignes de « Comment c'est calculé »
// et phrases, construites à partir du résultat de la règle de la paie (lib/payDistribution,
// allocatePay) : aucun nouveau calcul financier ici.
import type { PlacementStep } from './finance';
import type { PayAllocation } from './payDistribution';
import { AccountType } from '../types';
import { formatEUR } from './format';
import { isRoundEuros } from './money';
import { ZERO, atLeastZero, fromCents, minus, opposite, smallest, toCents } from './cents';
import { EXTRA_NATURE_TITLE } from './extraNature';

// ---------------------------------------------------------------------------
// La barre de la paie : quatre parts, dans l'ordre des priorités
// ---------------------------------------------------------------------------

export type PayBarKey = 'fixed' | 'savings' | 'projects' | 'leisure';

export interface PayBarPart {
  key: PayBarKey;
  label: string;
  /** Montant de la part (le plaisir n'est jamais négatif sur la barre). */
  amount: number;
  /** Montant prévu, quand la part a été coupée. */
  planned?: number;
}

export interface PayBar {
  parts: PayBarPart[];
  /** Argent réparti : paie reçue + reste du compte courant. */
  total: number;
  /** > 0 : il manque cette somme pour les virements fixes (le plaisir vaut alors 0 sur la barre). */
  missingFixed: number;
  /** > 0 : on place cette somme de plus que l'argent disponible, virements fixes couverts. */
  over: number;
  /** Texte complet de la barre (role="img"). */
  label: string;
}

/**
 * Parts de la barre : virements fixes, épargne, épargne projets (si prévue), plaisir. Un
 * versement en plus n'a que l'épargne (et ce qui reste éventuellement sur le compte courant).
 */
export const payBarParts = (a: PayAllocation): PayBar => {
  const cutOf = (amount: number, planned: number) => (planned - amount >= 0.005 ? { planned } : {});
  const parts: PayBarPart[] =
    a.kind === 'extra'
      ? [
          { key: 'savings', label: 'Épargne', amount: a.savings },
          ...(a.leisure > 0
            ? [{ key: 'leisure' as const, label: 'Reste sur le compte courant', amount: a.leisure }]
            : []),
        ]
      : [
          { key: 'fixed', label: 'Virements fixes', amount: a.fixed },
          { key: 'savings', label: 'Épargne', amount: a.savings, ...cutOf(a.savings - a.surplus, a.target + a.bonus) },
          ...(a.plannedProjects > 0
            ? [
                {
                  key: 'projects' as const,
                  label: 'Épargne projets',
                  amount: a.projects,
                  ...cutOf(a.projects, a.plannedProjects),
                },
              ]
            : []),
          {
            key: 'leisure',
            label: 'Plaisir',
            amount: Math.max(0, a.leisure),
            ...cutOf(Math.max(0, a.leisure), a.plannedLeisure),
          },
        ];
  return {
    parts,
    total: a.available,
    missingFixed: a.missingFixed,
    over: 0,
    label: barLabel(parts, a.available, a.missingFixed),
  };
};

const barLabel = (parts: PayBarPart[], total: number, missingFixed: number): string => {
  const described = parts.map(
    p =>
      `${p.label.toLowerCase()} ${formatEUR(p.amount)}${p.planned !== undefined ? ` (prévu ${formatEUR(p.planned)})` : ''}`,
  );
  return (
    `Répartition de ${formatEUR(total)} : ${described.join(', ')}.` +
    (missingFixed > 0 ? ` Il manque ${formatEUR(missingFixed)} pour les virements fixes.` : '')
  );
};

/**
 * La barre du rituel pendant qu'on modifie les montants : chaque part prend son montant saisi
 * (le plaisir, ligne d'équilibre, ce qui reste). Négatif, deux causes à ne pas confondre : les
 * virements fixes dépassent à eux seuls l'argent disponible, ou l'épargne saisie est trop haute.
 * Une part sous son objectif (le prévu de la règle, sinon le conseil) le montre « (prévu …) ».
 */
export const livePayBar = (advised: PayBar, amounts: Partial<Record<PayBarKey, number>>): PayBar => {
  const leisure = amounts.leisure;
  const short = leisure !== undefined ? atLeastZero(opposite(toCents(leisure))) : ZERO;
  const fixed = amounts.fixed ?? advised.parts.find(p => p.key === 'fixed')?.amount ?? 0;
  const missing = smallest(short, atLeastZero(minus(toCents(fixed), toCents(advised.total))));
  const missingFixed = fromCents(missing);
  const over = fromCents(minus(short, missing));
  const parts = advised.parts.map(p => {
    const v = amounts[p.key];
    if (v === undefined) return p;
    const amount = atLeastZero(toCents(v));
    const target = p.planned ?? p.amount;
    const { planned: _p, ...rest } = p;
    return { ...rest, amount: fromCents(amount), ...(toCents(target) > amount ? { planned: target } : {}) };
  });
  // Versement en plus dont une partie reste sur le compte courant.
  if (leisure !== undefined && toCents(leisure) > ZERO && !parts.some(p => p.key === 'leisure')) {
    parts.push({ key: 'leisure', label: 'Reste sur le compte courant', amount: fromCents(toCents(leisure)) });
  }
  return { parts, total: advised.total, missingFixed, over, label: barLabel(parts, advised.total, missingFixed) };
};

/** Trop réparti : la phrase, ou rien. `settled` : tout est déjà viré, il n'y a plus rien à baisser. */
export const overSentence = (
  bar: Pick<PayBar, 'total' | 'over' | 'missingFixed'>,
  settled = false,
): string | undefined => {
  if (bar.over <= 0) return undefined;
  if (settled) return `Vous avez placé ${formatEUR(bar.over)} de plus que l'argent disponible.`;
  if (bar.missingFixed > 0) return `Rien ne reste pour l'épargne : baissez-la de ${formatEUR(bar.over)}.`;
  return `Vous répartissez ${formatEUR(bar.over)} de plus que les ${formatEUR(bar.total)} disponibles : baissez l'épargne.`;
};

/**
 * L'épargne ramenée au maximum possible : `over` euros retirés en partant de la dernière ligne (la
 * première est le compte à remplir d'abord). Rend les nouveaux montants des seules lignes changées.
 */
export const lowerSavings = (
  rows: readonly { key: string; amount: number }[],
  over: number,
): Record<string, number> => {
  let left = toCents(over);
  const out: Record<string, number> = {};
  for (const r of [...rows].reverse()) {
    const amount = toCents(r.amount);
    const cut = smallest(left, atLeastZero(amount));
    if (cut > ZERO) {
      out[r.key] = fromCents(minus(amount, cut));
      left = minus(left, cut);
    }
  }
  return out;
};

/**
 * Précision de la légende : à l'euro si tous les montants sont ronds, sinon au centime partout
 * (les parts tombent juste de tête sur le total).
 */
export const barDecimals = (bar: Pick<PayBar, 'parts' | 'total'>): 0 | 2 =>
  [bar.total, ...bar.parts.flatMap(p => [p.amount, p.planned ?? 0])].every(isRoundEuros) ? 0 : 2;

/**
 * Ce que l'épargne contient de plus que l'épargne visée, calculé sur le résultat : reste du
 * mois dernier (ou paie plus haute), et la prime, placée en entier (ou en partie quand la paie
 * ne couvre même pas les virements fixes). Rien pour un versement en plus.
 */
export const savingsNoteOf = (a: PayAllocation): string | undefined => {
  if (a.kind === 'extra') return undefined;
  return (
    [
      ...(a.surplus >= 0.5
        ? [
            Math.abs(a.surplus - a.before) < 0.5
              ? `dont ${formatEUR(a.surplus)} de reste du mois dernier`
              : `dont ${formatEUR(a.surplus)} en plus de l'épargne visée`,
          ]
        : []),
      ...(a.bonus > 0
        ? [
            a.cuts.bonus > 0
              ? `prime placée en partie (${formatEUR(a.bonusPlaced)} sur ${formatEUR(a.bonus)})`
              : `dont prime ${formatEUR(a.bonus)}`,
          ]
        : []),
    ].join(', ') || undefined
  );
};

/**
 * Montant fixe d'épargne (Réglages de la paie › Épargne) : ce qu'il change sur une paie
 * habituelle, en euros. Rien quand il vaut le calcul.
 */
export const fixedSavingsNote = (a: PayAllocation): string | undefined => {
  if (a.kind === 'extra' || a.fixedSavings === undefined) return undefined;
  const computed = Math.max(0, a.computedTarget);
  if (Math.abs(a.fixedSavings - computed) < 0.5) return undefined;
  if (a.fixedSavings < computed) {
    return `Plus bas que le calcul (${formatEUR(computed, 0)}) : il resterait ${formatEUR(a.plannedLeisure)} de plaisir au lieu de ${formatEUR(a.startBalance)}.`;
  }
  const L = Math.max(0, a.leisure);
  const effects = [`il resterait ${formatEUR(L)} de plaisir au lieu de ${formatEUR(a.startBalance)}`];
  if (a.cuts.projects > 0)
    effects.push(`l'épargne projets serait réduite de ${formatEUR(a.cuts.projects)} chaque mois`);
  if (a.cuts.savings > 0) effects.push(`seuls ${formatEUR(a.savings)} seraient placés`);
  const floor =
    a.cuts.projects > 0 || a.cuts.savings > 0 ? ` (le plaisir ne descend pas sous ${formatEUR(a.floor)})` : '';
  return `Plus haut que le calcul (${formatEUR(computed, 0)}) : ${effects.join(', ')}${floor}.`;
};

// ---------------------------------------------------------------------------
// « Comment c'est calculé »
// ---------------------------------------------------------------------------

export type WaterfallKind = 'start' | 'minus' | 'subtotal' | 'replace' | 'adjust' | 'total';

export interface WaterfallRow {
  key: string;
  label: string;
  amount: number;
  kind: WaterfallKind;
  note?: string;
}

const EPS = 0.005;

/**
 * Lignes de « Comment c'est calculé » : paie habituelle − virements fixes − épargne projets
 * − solde de départ du mois = épargne visée (ou le montant fixe qui la remplace), puis, pour
 * une paie déclarée ou un mois qui s'écarte du plan, ce qui la fait bouger (reste du mois
 * dernier, prime, écart de paie) et l'épargne de cette paie. Les lignes à zéro sont omises,
 * sauf la paie, les virements fixes et l'épargne visée.
 */
export const howItsComputed = (a: PayAllocation, payLabel = 'Paie habituelle'): WaterfallRow[] => {
  if (a.kind === 'extra') {
    return [
      {
        key: 'received',
        label: a.nature ? EXTRA_NATURE_TITLE[a.nature] : 'Versement en plus',
        amount: a.received,
        kind: 'start',
        note:
          a.nature === 'refund'
            ? "Il reste sur le compte courant : c'est de l'argent plaisir."
            : "Rien à virer : tout va à l'épargne.",
      },
      { key: 'total', label: 'Épargne de ce versement', amount: a.savings, kind: 'total' },
    ];
  }
  const rows: WaterfallRow[] = [
    { key: 'pay', label: payLabel, amount: a.expectedPay, kind: 'start' },
    {
      key: 'fixed',
      label: 'Virements fixes',
      amount: a.fixed,
      kind: 'minus',
      note: a.loan ? 'Charges, commun, abonnements et prêt étudiant.' : 'Charges, commun et abonnements.',
    },
  ];
  if (a.plannedProjects !== 0)
    rows.push({ key: 'projects', label: 'Épargne projets', amount: a.plannedProjects, kind: 'minus' });
  if (a.startBalance !== 0)
    rows.push({ key: 'start', label: 'Solde de départ du mois', amount: a.startBalance, kind: 'minus' });
  rows.push({
    key: 'target',
    label: 'Épargne visée',
    amount: Math.max(0, a.computedTarget),
    kind: 'subtotal',
    note: a.computedTarget < 0 ? `Ramenée à 0 € : il manque ${formatEUR(-a.computedTarget)}.` : undefined,
  });
  if (a.fixedSavings !== undefined) {
    rows.push({
      key: 'fixedSavings',
      label: 'Épargne visée : montant fixe',
      amount: a.fixedSavings,
      kind: 'replace',
      note: `Remplace le calcul (${formatEUR(Math.max(0, a.computedTarget))}).`,
    });
  }
  const declared = Math.abs(a.received - a.expectedPay) >= EPS || a.before !== 0 || a.bonus !== 0;
  if (!declared && Math.abs(a.savings - a.target) < EPS) return rows;
  if (a.before !== 0)
    rows.push({
      key: 'before',
      label: a.before > 0 ? 'Reste du mois dernier' : 'Découvert avant la paie',
      amount: a.before,
      kind: 'adjust',
    });
  if (a.bonus !== 0)
    rows.push({
      key: 'bonus',
      label: 'Prime',
      amount: a.bonus,
      kind: 'adjust',
      note: a.cuts.bonus > 0 ? undefined : 'Placée en entier.',
    });
  if (Math.abs(a.gap) >= EPS) rows.push({ key: 'gap', label: 'Écart de paie', amount: a.gap, kind: 'adjust' });
  // Ce que le plaisir (puis les projets) absorbe ou rend : les lignes tombent juste.
  const base = a.fixedSavings ?? Math.max(0, a.computedTarget);
  const balance = fromCents(
    minus(toCents(a.savings), toCents(base), toCents(a.before), toCents(a.bonus), toCents(a.gap)),
  );
  if (Math.abs(balance) >= EPS) {
    rows.push(
      a.missingFixed > 0
        ? {
            key: 'leisure',
            label: 'Plaisir et projets à zéro',
            amount: balance,
            kind: 'adjust',
            note: `Il manque ${formatEUR(a.missingFixed)} pour les virements fixes.`,
          }
        : {
            key: 'leisure',
            label:
              balance > 0
                ? a.cuts.projects > 0
                  ? 'Pris sur le plaisir et les projets'
                  : 'Pris sur le plaisir'
                : 'Laissé au plaisir',
            amount: balance,
            kind: 'adjust',
          },
    );
  }
  rows.push({
    key: 'total',
    label: declared ? 'Épargne de cette paie' : 'Épargne de la paie',
    amount: a.savings,
    kind: 'total',
  });
  return rows;
};

/** La règle des coupes, dite une fois sous « Comment c'est calculé » (le minimum en euros). */
export const payRuleSentence = (a: Pick<PayAllocation, 'floor'>): string =>
  `Si la paie ne suffit pas, le plaisir baisse d'abord, jamais sous les 2/3 du solde de départ du mois (${formatEUR(a.floor)}), puis l'épargne projets, puis l'épargne. Les virements fixes ne bougent jamais, et une prime est placée en entier. Ce qui dépasse va à l'épargne.`;

/** D'où vient l'épargne du plan habituel, en une phrase. */
export const planSentence = (a: PayAllocation): string => {
  if (a.fixedSavings !== undefined)
    return `Votre montant fixe d'épargne (le calcul donne ${formatEUR(Math.max(0, a.computedTarget), 0)}).`;
  if (a.savings <= 0 && a.computedTarget < 0) {
    return `Rien à placer ce mois-ci : vos virements fixes, l'épargne projets et le solde de départ du mois dépassent votre paie de ${formatEUR(-a.computedTarget, 0)}.`;
  }
  return `Ce qui reste de votre paie de ${formatEUR(a.expectedPay, 0)} une fois les virements fixes, l'épargne projets et le solde de départ du mois (${formatEUR(a.startBalance, 0)}) mis de côté.`;
};

// ---------------------------------------------------------------------------
// Comptes d'épargne
// ---------------------------------------------------------------------------

/** Pourquoi ce compte reçoit ce montant, en une phrase courte (le taux est affiché à part). */
export const placementReason = (step: PlacementStep, custom: boolean): string => {
  if (custom) {
    return step.isLiquid && step.isFullAfter
      ? "Selon votre répartition, jusqu'au plafond du livret"
      : 'Selon votre répartition personnalisée';
  }
  if (step.isLiquid && (step.type === AccountType.CEL || step.type === AccountType.LIVRET_BANCAIRE)) {
    return `Vos livrets réglementés sont pleins : disponible à tout moment, intérêts imposés${step.isFullAfter ? " ; rempli jusqu'au plafond" : ''}`;
  }
  if (step.isLiquid) {
    return `Disponible à tout moment et sans impôt${step.isFullAfter ? " : rempli jusqu'au plafond" : ''}`;
  }
  return 'Vos livrets sont pleins : le reste va sur ce placement à plus long terme';
};
