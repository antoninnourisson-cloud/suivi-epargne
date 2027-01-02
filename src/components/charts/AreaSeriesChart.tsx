// Courbe en aires Material 3 pour les séries mensuelles (Historique, Fiches de paie) :
// dégradé doux, trait de 2 px, quadrillage horizontal discret, graduations en euros
// (k€ sur les grandes échelles), infobulle en carte qui écrit chaque série.
// Animation coupée si l'utilisateur a demandé moins de mouvement.
import React, { useDeferredValue, useId, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceDot,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { formatEUR } from '../../lib/format';
import { useIsDark, chartTheme, usePrefersReducedMotion, axisTick } from '../../lib/chartTheme';
import { axisLabels, formatAxisEUR, maxAbs, niceTicks } from '../../lib/chartData';
import { endLabelTops } from '../../lib/chartGeometry';
import { ChartTooltipCard } from './ChartParts';

export interface AreaSeries {
  key: string;
  label: string;
  color: string;
}

export interface AreaRow {
  /** Graduation courte de l'axe horizontal (« oct. 26 »). */
  label: string;
  /** Titre de l'infobulle (« octobre 2026 »). */
  title: string;
  [key: string]: string | number;
}

interface EndLabel {
  label: string;
  value: string;
  y: number;
}
/** Hauteur d'une étiquette, en pour cent du tracé au téléphone (16 px sur environ 250). */
const END_LABEL_GAP = 8;
const NO_LABELS: EndLabel[] = [];

interface AreaSeriesChartProps {
  data: AreaRow[];
  series: AreaSeries[];
  /** Aires empilées (les séries s'additionnent). */
  stacked?: boolean;
  /** Ligne de total dans l'infobulle (somme des séries). */
  totalLabel?: string;
  /** Points numérotés (`label` : graduation du point) ; leur explication s'écrit sous la courbe. */
  marks?: { label: string; n: number }[];
  /** Ce que vaut chaque courbe au dernier point, écrit à son extrémité ; `y` : sa hauteur sur l'axe. */
  endLabels?: EndLabel[];
}

const value = (row: AreaRow, key: string): number => {
  const v = row[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

/** Les axes d'abord, le tracé juste après : en un seul bloc, le premier dessin figeait l'écran. */
const AfterAxes: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  useDeferredValue(true, false) ? children : null;

export const AreaSeriesChart: React.FC<AreaSeriesChartProps> = ({
  data,
  series,
  stacked = false,
  totalLabel,
  marks = [],
  endLabels = NO_LABELS,
}) => {
  const t = chartTheme(useIsDark());
  const reduced = usePrefersReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const scaleMax = useMemo(
    () =>
      maxAbs(
        data.map(r =>
          stacked ? series.reduce((s, x) => s + value(r, x.key), 0) : Math.max(...series.map(x => value(r, x.key))),
        ),
      ),
    [data, series, stacked],
  );
  // Graduations rondes depuis 0, sauf valeur négative (l'échelle automatique la montre alors).
  const hasNegative = data.some(r => series.some(x => value(r, x.key) < 0));
  const labels = useMemo(() => axisLabels(data.map(r => r.label)), [data]);
  const ticks = useMemo(() => niceTicks(scaleMax), [scaleMax]);
  const yScale = hasNegative ? {} : { ticks, domain: [0, Math.max(0, ...ticks)] };
  const endTops = endLabelTops(
    endLabels.map(l => l.y),
    Math.max(0, ...ticks),
    END_LABEL_GAP,
  );
  // Un seul trait : un léger voile ; empilé : un peu plus dense pour distinguer les couches.
  const [top, bottom] = stacked ? [0.4, 0.14] : [0.28, 0.02];

  return (
    <div className="relative h-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: marks.length > 0 ? 14 : 8, right: marks.length > 0 ? 14 : 8, left: 0, bottom: 0 }}
          accessibilityLayer={false}
        >
          <defs>
            {series.map(s => (
              <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={top} />
                <stop offset="100%" stopColor={s.color} stopOpacity={bottom} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke={t.grid} strokeWidth={1} />
          <XAxis
            dataKey="label"
            ticks={labels}
            tick={axisTick(t)}
            tickLine={false}
            axisLine={{ stroke: t.grid }}
            minTickGap={24}
            tickMargin={6}
          />
          <YAxis
            {...yScale}
            tickFormatter={(v: number) => formatAxisEUR(v, scaleMax)}
            tick={axisTick(t)}
            tickLine={false}
            axisLine={false}
            width={scaleMax >= 10_000 ? 56 : 64}
          />
          <RechartsTooltip
            cursor={{ stroke: t.cursor, strokeWidth: 1 }}
            wrapperStyle={{ outline: 'none' }}
            isAnimationActive={!reduced}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as AreaRow | undefined;
              if (!active || !row) return null;
              return (
                <ChartTooltipCard
                  title={row.title}
                  rows={series.map(s => ({
                    key: s.key,
                    label: s.label,
                    value: formatEUR(value(row, s.key), 0),
                    color: s.color,
                  }))}
                  total={
                    totalLabel
                      ? {
                          label: totalLabel,
                          value: formatEUR(
                            series.reduce((sum, s) => sum + value(row, s.key), 0),
                            0,
                          ),
                        }
                      : undefined
                  }
                />
              );
            }}
          />
          <AfterAxes>
            {series.map(s => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stackId={stacked ? 'stack' : undefined}
                stroke={s.color}
                strokeWidth={2}
                fill={`url(#${uid}-${s.key})`}
                fillOpacity={1}
                dot={data.length <= 12 ? { r: 4, fill: s.color, stroke: t.surface, strokeWidth: 2 } : false}
                activeDot={{ r: 6, fill: s.color, stroke: t.surface, strokeWidth: 2 }}
                isAnimationActive={!reduced}
                animationDuration={700}
                animationEasing="ease-out"
              />
            ))}
            {marks.map(m => {
              const row = data.find(r => r.label === m.label);
              if (!row) return null;
              const values = series.map(s => value(row, s.key));
              return (
                <ReferenceDot
                  key={m.label}
                  x={m.label}
                  y={stacked ? values.reduce((a, b) => a + b, 0) : Math.max(...values)}
                  r={10}
                  fill={t.surface}
                  stroke={t.text}
                  strokeWidth={2}
                  ifOverflow="visible"
                  label={{ value: m.n, position: 'center', fontSize: 12, fontWeight: 500, fill: t.text }}
                />
              );
            })}
          </AfterAxes>
        </AreaChart>
      </ResponsiveContainer>
      {/* Posées sur le bout de leur courbe, au-dessus du trait : la dernière valeur se lit sans l'axe. */}
      <div className="pointer-events-none absolute inset-x-0 top-2 bottom-[30px]">
        {endLabels.map((l, i) => (
          <span
            key={l.label}
            data-curve-end={l.label}
            className="absolute right-2 -translate-y-full pb-1.5 text-xs leading-4 whitespace-nowrap text-on-surface tabular-nums"
            style={{ top: `${endTops[i] ?? 0}%` }}
          >
            <span className="rounded-xs bg-surface-container-lowest/85 px-1">
              {l.label} <span className="font-medium">{l.value}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
};
