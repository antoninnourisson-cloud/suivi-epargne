// La pousse des bons mois : elle sort de sa pièce, comme sur le logo, et gagne une feuille par bon
// mois. Douze mois d'épargne au plus, du plus ancien au plus récent. Le dessin est un décor : la
// liste lue par les lecteurs d'écran (et l'infobulle) donne chaque mois et son montant.
import React from 'react';
import type { MonthResult } from '../../lib/motivation';
import { formatEUR, monthInitial, capitalize } from '../../lib/format';
import { payMonthName } from './text';

type Status = 'good' | 'joker' | 'respite' | 'missed' | 'pending';
const statusOf = (m: MonthResult): Status =>
  m.good ? 'good' : m.respite ? 'respite' : m.inProgress ? 'pending' : m.joker ? 'joker' : 'missed';
const LABEL: Record<Status, string> = {
  good: 'bon mois',
  joker: 'joker utilisé',
  respite: 'mois de répit',
  missed: 'pas de feuille',
  pending: 'en cours',
};
const ORDER: Status[] = ['good', 'joker', 'respite', 'missed', 'pending'];

const STEP = 28,
  SLOTS = 12;
const LEAF = 'M0 0C0-12 7-20 20-20C20-8 12 0 0 0Z';

/** Ce qui pousse à un nœud de la tige, tourné vers le haut ou vers le bas. */
const Node: React.FC<{ status: Status; down?: boolean }> = ({ status, down }) => {
  if (status === 'good') return <path d={LEAF} transform={down ? 'scale(1 -1)' : undefined} className="fill-primary" />;
  if (status === 'pending')
    return (
      <path
        d={LEAF}
        transform={down ? 'scale(1 -1)' : undefined}
        className="fill-none stroke-primary"
        strokeWidth="1.6"
        strokeDasharray="3 2.5"
      />
    );
  if (status === 'joker')
    return <circle r="5" className="fill-secondary-container stroke-secondary" strokeWidth="1.8" />;
  if (status === 'respite') return <ellipse cy={down ? 6 : -6} rx="4" ry="7" className="fill-secondary" />;
  return <circle r="3.5" className="fill-surface-container-lowest stroke-outline" strokeWidth="1.6" />;
};

export const MonthsSprout: React.FC<{ months: MonthResult[]; year: number; legend?: boolean }> = ({
  months,
  year,
  legend = true,
}) => {
  const shown = months.slice(-SLOTS);
  const at = shown.map((month, i) => ({
    month,
    x: 14 + i * STEP,
    y: Math.round((62 - i * 2.4 + 3 * Math.sin(i * 1.4)) * 10) / 10,
  }));
  const stem = at
    .map((p, i) => {
      const before = at[i - 1];
      return before === undefined
        ? `M14 86V${p.y}`
        : `C${p.x - STEP / 2} ${before.y} ${p.x - STEP / 2} ${p.y} ${p.x} ${p.y}`;
    })
    .join('');
  return (
    <div className={`${legend ? 'mt-4' : ''} max-w-md`}>
      <svg viewBox={`0 12 ${STEP * SLOTS} 88`} className="w-full h-auto" aria-hidden="true" data-testid="months-sprout">
        <path d={stem} fill="none" className="stroke-primary" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="14" cy="88" r="10" className="fill-or" />
        <circle cx="14" cy="88" r="6.5" fill="none" stroke="#b45309" strokeWidth="1.6" />
        {at.map(({ month: m, x, y }, i) => {
          const s = statusOf(m);
          return (
            <g key={m.key} data-status={s} transform={`translate(${x} ${y})`}>
              <Node status={s} down={i % 2 === 1} />
            </g>
          );
        })}
      </svg>
      <ol aria-label="Derniers mois d'épargne" className="grid grid-cols-12">
        {shown.map(m => {
          const name = payMonthName(m.key, year);
          const text = `${capitalize(name)} : ${LABEL[statusOf(m)]}, ${formatEUR(m.saved, 0)}${m.loan ? ` et ${formatEUR(m.loan, 0)} de prêt` : ''}`;
          return (
            <li key={m.key} title={text} className="text-center text-xs text-on-surface-variant">
              <span aria-hidden="true">{monthInitial(m.key)}</span>
              <span className="sr-only">{text}</span>
            </li>
          );
        })}
      </ol>
      {legend && (
        <p className="mt-2 text-xs text-on-surface-variant flex flex-wrap gap-x-3 gap-y-1" aria-hidden="true">
          {ORDER.filter(s => shown.some(m => statusOf(m) === s)).map(s => (
            <span key={s} className="inline-flex items-center gap-1">
              <svg viewBox="-12 -12 24 24" className="w-4 h-4">
                <g
                  transform={
                    s === 'good' || s === 'pending' ? 'translate(-9 9)' : s === 'respite' ? 'translate(0 6)' : undefined
                  }
                >
                  <Node status={s} />
                </g>
              </svg>
              {LABEL[s]}
            </span>
          ))}
        </p>
      )}
    </div>
  );
};
