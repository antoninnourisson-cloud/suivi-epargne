// Carte « Épargne de novembre » de l'Accueil : LE chiffre du mois en cours. Une seule fenêtre
// (le mois d'épargne en cours, de paie en paie, sinon le mois civil) pour la jauge, le seuil
// « bon mois » et le taux d'épargne ; une seule jauge avec deux repères (objectif du Pilotage,
// seuil « bon mois »). La paie attendue est dans « À faire », les barres du taux d'épargne dans
// « Plus de détails » (SavingsRateCard). Les calculs sont dans lib/home (payPeriodSavings, savingsGauge).
import React, { useState } from 'react';
import { Percent, Target } from 'lucide-react';
import { Card } from '../ui';
import {
  approxEUR,
  formatEUR,
  formatRate,
  formatSignedEUR,
  progressPct,
  formatMonth,
  capitalize,
} from '../../lib/format';
import type { PayPeriodSavings, SavingsGauge } from '../../lib/home';
import type { YearGoalProgress } from '../../lib/yearGoal';
import { shareOfPay, signedBars } from '../../lib/chartGeometry';
import { must } from '../../lib/must';
import { deMonth } from '../motivation/text';

const fmtEUR = (v: number) => formatEUR(v, 0);
/** 499,60 € pour un seuil de 500 € : écrit 500 €, le seuil aurait l'air atteint. */
const savedText = (g: SavingsGauge, saved: number): string => {
  const looksReached = [g.hasPlan && !g.done ? g.plan : 0, g.good ? 0 : g.threshold].some(
    goal => goal > 0 && saved < goal && Math.round(saved) >= Math.round(goal),
  );
  return saved < 0 ? formatSignedEUR(saved, 0) : formatEUR(saved, looksReached ? 'auto' : 0);
};
const MONTH_INITIALS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const days = (n: number) => `${n} jour${n > 1 ? 's' : ''}`;
// Hachures du mois en cours : il n'est pas fini (comme sur la courbe de l'Accueil).
const CURRENT_HATCH = 'repeating-linear-gradient(45deg, transparent 0 3px, rgba(255,255,255,.4) 3px 5px)';

interface SavingsCardProps {
  gauge: SavingsGauge;
  period: PayPeriodSavings;
  /** Objectif de l'année (fixé à la clôture) et mis de côté depuis le 1er janvier. */
  yearGoal?: YearGoalProgress;
}

/** Phrases sous la jauge : ce qui reste pour l'objectif, puis pour le « bon mois ». `kind` : le montant dont elles parlent. */
const gaugeSentences = (g: SavingsGauge, saved: number): { kind?: 'goal' | 'threshold'; text: string }[] => {
  const left = g.daysLeft > 0 ? ` en ${days(g.daysLeft)}` : '';
  const out: { kind?: 'goal' | 'threshold'; text: string }[] = [];
  if (saved < 0) out.push({ text: `Vous avez plus retiré que versé (${formatSignedEUR(saved, 0)}).` });
  if (g.hasPlan) {
    out.push({
      kind: 'goal',
      text: g.done
        ? 'Objectif atteint.'
        : `Reste ${approxEUR(g.plan - saved)}${left} pour l'objectif de ${fmtEUR(g.plan)}.`,
    });
  }
  const loan = g.loan > 0 ? `, avec ${fmtEUR(g.loan)} de prêt remboursés` : '';
  if (g.good)
    out.push({
      kind: 'threshold',
      text: loan ? `Bon mois acquis${loan}.` : `Bon mois acquis : ${fmtEUR(g.threshold)} dépassés.`,
    });
  else if (g.threshold > 0) {
    out.push({
      kind: 'threshold',
      text: `Bon mois dès ${fmtEUR(g.threshold)}${loan} : encore ${approxEUR(g.threshold - saved)}${g.hasPlan ? '' : left}.`,
    });
  }
  return out;
};

/** « Objectif 2027 : 1 200 € sur 9 000 € ». */
export const yearGoalLine = (g: YearGoalProgress): string =>
  `Objectif ${g.year} : ${fmtEUR(Math.max(0, g.saved))} sur ${fmtEUR(g.goal)}`;

export const SavingsCard: React.FC<SavingsCardProps> = ({ gauge, period, yearGoal }) => {
  const { title, max, pct, tick, done, good } = gauge;
  const { saved, rate } = period;
  const valueText = [
    `${savedText(gauge, saved)} placés`,
    gauge.hasPlan && `objectif ${fmtEUR(gauge.plan)}`,
    gauge.threshold > 0 && `bon mois dès ${fmtEUR(gauge.threshold)}`,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Card
      title={title}
      action={
        <p className="text-base font-medium text-on-surface tabular-nums whitespace-nowrap">
          {savedText(gauge, saved)}
          {max > 0 && <span className="text-on-surface-variant font-normal"> / {fmtEUR(max)}</span>}
        </p>
      }
    >
      {gauge.since && <p className="-mt-3 mb-3 text-sm text-on-surface-variant">{gauge.since}</p>}
      {max > 0 && (
        <>
          <div className="relative">
            <div
              className="h-2 rounded-full bg-surface-container-highest overflow-hidden"
              role="progressbar"
              aria-label={title}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct(pct / 100)}
              aria-valuetext={valueText}
            >
              <div
                className={`h-full rounded-full ${done || (good && !gauge.hasPlan) ? 'bg-gain' : 'bg-primary'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {/* Repère du plus petit des deux montants (le plus grand est le bout de la barre). */}
            {tick && (
              <span
                aria-hidden="true"
                className="absolute -top-1 h-4 w-0.5 rounded-full bg-on-surface"
                style={{ left: `calc(${tick.pct}% - 1px)` }}
              />
            )}
          </div>
          <ul className="mt-3 space-y-1 text-sm text-on-surface-variant">
            {gaugeSentences(gauge, saved).map(({ kind, text }) => (
              <li key={text}>
                {/* Le même trait que sur la jauge, devant la phrase qui parle de ce montant. */}
                {tick && tick.kind === kind && (
                  <span
                    aria-hidden="true"
                    className="inline-block w-0.5 h-3 mr-2 rounded-full bg-on-surface align-baseline"
                  />
                )}
                {text}
              </li>
            ))}
          </ul>
        </>
      )}
      {yearGoal && (
        <p className={`${max > 0 ? 'mt-3' : ''} text-sm text-on-surface flex items-center gap-1.5`} data-year-goal>
          <Target className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="tabular-nums">{yearGoalLine(yearGoal)}</span>
        </p>
      )}
      {rate !== null && (
        <p className={`${max > 0 || yearGoal ? 'mt-3' : ''} text-sm text-on-surface flex items-center gap-1.5`}>
          <Percent className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
          <RateLine period={period} />
        </p>
      )}
    </Card>
  );
};

/** « Taux d'épargne : 16 % · moyenne 31 % » (sur combien de paies : carte du détail). */
const RateLine: React.FC<{ period: PayPeriodSavings }> = ({ period }) => {
  const { rate, avgRate } = period;
  return (
    <span>
      Taux d'épargne : <span className="font-medium tabular-nums whitespace-nowrap">{formatRate(rate ?? 0, 0)}</span>
      {avgRate !== null && (
        <span className="text-on-surface-variant">
          {' '}
          · moyenne <span className="tabular-nums whitespace-nowrap">{formatRate(avgRate, 0)}</span>
        </span>
      )}
    </span>
  );
};

/** « Plus de détails » : le taux d'épargne, une barre par mois d'épargne. */
export const SavingsRateCard: React.FC<{
  period: PayPeriodSavings;
  monthlyPay: number;
  /** Objectif du mois, en euros ; 0 : la ligne montre la moyenne. */
  goal?: number;
}> = ({ period, monthlyPay, goal = 0 }) => {
  const [rateMonth, setRateMonth] = useState<string | null>(null);
  const { history, byPay, avgRate, avgCount } = period;
  const target =
    goal > 0 && monthlyPay > 0
      ? { name: 'Objectif', rate: shareOfPay(goal, monthlyPay) }
      : avgRate !== null && avgRate > 0
        ? { name: 'Moyenne', rate: avgRate }
        : null;
  const shape = signedBars(
    history.map(m => m.rate),
    target && target.rate,
  );
  const selected = history.find(m => m.month === rateMonth);
  // De paie en paie, chaque barre est un mois d'épargne (« Épargne de novembre »).
  const label = (month: string, withYear: boolean) =>
    byPay ? `Épargne ${deMonth(formatMonth(month, withYear))}` : capitalize(formatMonth(month, withYear));
  return (
    <Card title="Taux d'épargne">
      {avgRate !== null && (
        <p className="-mt-2 mb-3 text-sm text-on-surface-variant">
          Moyenne sur {avgCount} {byPay ? (avgCount > 1 ? 'paies' : 'paie') : 'mois'} :{' '}
          <span className="font-medium text-on-surface tabular-nums whitespace-nowrap">{formatRate(avgRate, 0)}</span>
        </p>
      )}
      <div className="relative pt-5">
        {/* Chaque mois occupe sa part entière de la largeur, sans vide ni recouvrement : le doigt tombe
            toujours sur la barre la plus proche. */}
        <div data-rate-bars className="flex">
          {history.map((m, i) => {
            const bar = must(shape.bars[i], 'barre du mois');
            const last = i === history.length - 1;
            const chosen = rateMonth === m.month;
            return (
              <button
                type="button"
                key={m.month}
                onClick={() => setRateMonth(chosen ? null : m.month)}
                aria-pressed={chosen}
                aria-label={`${label(m.month, true)}${last ? ' (en cours)' : ''} : ${formatRate(m.rate, 0)}, ${fmtEUR(m.saved)}${m.rate < 0 ? ', retrait net' : ''}`}
                className="flex-1 min-w-0 px-0.5 rounded-xs"
              >
                <span className="relative block h-20">
                  <span
                    data-bar={bar.down ? 'down' : 'up'}
                    className={`absolute inset-x-0 ${bar.down ? 'rounded-b-xs bg-loss' : 'rounded-t-xs bg-primary'} ${chosen ? 'ring-2 ring-on-surface ring-offset-1 ring-offset-surface-container-lowest' : ''}`}
                    style={{
                      top: `${bar.top}%`,
                      height: `${bar.height}%`,
                      backgroundImage: last ? CURRENT_HATCH : undefined,
                      opacity: last ? 0.7 : undefined,
                    }}
                  />
                  {(chosen || (last && !selected)) && (
                    <span
                      data-bar-label
                      aria-hidden="true"
                      className={`absolute z-10 -translate-y-full px-1 rounded-xs bg-surface-container-lowest/85 text-xs leading-4 font-medium text-on-surface tabular-nums whitespace-nowrap ${i < history.length / 2 ? 'left-0' : 'right-0'}`}
                      style={{ top: `${bar.down ? shape.zero : bar.top}%` }}
                    >
                      {formatRate(m.rate, 0)}
                    </span>
                  )}
                </span>
                <span
                  className={`block mt-1 text-xs font-medium ${last ? 'text-on-surface underline' : 'text-on-surface-variant'}`}
                >
                  {MONTH_INITIALS[Number(m.month.slice(5)) - 1]}
                </span>
              </button>
            );
          })}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-5 h-20">
          <span
            data-zero-line
            className="absolute inset-x-0 border-t border-outline"
            style={{ top: `${shape.zero}%` }}
          />
          {shape.target !== null && (
            <span
              data-target-line
              className="absolute inset-x-0 border-t border-dashed border-on-surface"
              style={{ top: `${shape.target}%` }}
            />
          )}
        </div>
      </div>
      {target && (
        <p className="mt-2 flex items-center gap-2 text-xs text-on-surface-variant">
          <span aria-hidden="true" className="w-4 border-t border-dashed border-on-surface" />
          {target.name} : {formatRate(target.rate, 0)} de la paie
        </p>
      )}
      <p className="text-xs text-on-surface-variant mt-1 min-h-5" aria-live="polite">
        {selected
          ? `${label(selected.month, false)} : ${formatRate(selected.rate, 0)} de la paie, ${formatSignedEUR(selected.saved, 0)}.`
          : 'Touchez un mois. Sous la ligne : plus retiré que versé.'}
      </p>
    </Card>
  );
};
