// ================================================
// FILE: src/components/History.tsx
// Analyses › Évolution (ex-Historique) : au choix (bouton segmenté, pas d'onglets dans
// l'onglet), l'évolution du patrimoine (un relevé par mois) ou celle des charges fixes, puis
// « Votre année » (le seul bilan annuel) et la clôture, qui passent devant en janvier-février.
// ================================================
import { useTodayDate } from '../hooks/useToday';
import React, { useMemo, useState } from 'react';
import { PortfolioSnapshot, ExpenseSnapshot } from '../types';
import { formatISODay, parseISODate } from '../lib/dates';
import { LineChart as LineChartIcon, Wallet, Receipt } from 'lucide-react';
import { elideDe, formatEUR, formatMonth, shortMonthYear, monthYear } from '../lib/format';
import { loanStatus } from '../lib/loan';
import { round2 } from '../lib/money';
import { YearInReviewCard } from './year/YearInReviewCard';
import type { GlobalAppData } from '../types';
import { useIsDark, chartTheme } from '../lib/chartTheme';
import { describeEvolution } from '../lib/chartData';
import { hasSnapshotParents, snapshotDeltas, snapshotParentalAmount, splitMonthlyRows } from '../lib/wealthRows';
import { curveMarks, yearAgo } from '../lib/curveStory';
import { CurveStory } from './history/CurveStory';
import { AreaSeriesChart, type AreaRow, type AreaSeries } from './charts/AreaSeriesChart';
import { ChartFrame } from './charts/ChartFrame';
import { ChartLegend } from './charts/ChartParts';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  MoneyText,
  PageHeader,
  Section,
  SegmentedButton,
  type Column,
} from './ui';

interface HistoryProps {
  history: PortfolioSnapshot[];
  expensesHistory: ExpenseSnapshot[];
  // Données complètes, pour le bilan annuel (facultatif).
  reviewData?: GlobalAppData;
  // Clôture de l'année écoulée (year/YearClosingCard), avec « Votre année ».
  closingSlot?: React.ReactNode;
}

type Tab = 'patrimoine' | 'charges';
const TABS: { value: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'patrimoine', label: 'Patrimoine', icon: Wallet },
  { value: 'charges', label: 'Charges fixes', icon: Receipt },
];

interface DeltaRow {
  date: string;
  total: number;
  owned: number;
  deltaTotal: number | null;
  deltaOwned: number | null;
  monthsGap: number;
}

// Centimes comme partout dans l'app : affichés seulement quand il y en a.
const fmt = (n: number) => formatEUR(n);
// parse LOCAL : new Date('YYYY-MM-DD') est minuit UTC et décale le mois affiché.

/** Variation d'un mois (« — » pour le premier point), précisée quand elle couvre plusieurs mois. */
const deltaCell = (value: number | null, monthsGap: number) =>
  value === null ? (
    <span className="text-on-surface-variant">—</span>
  ) : (
    <>
      <MoneyText value={value} signed tone="auto" />
      {monthsGap > 1 && <span className="block text-xs text-on-surface-variant">sur {monthsGap} mois</span>}
    </>
  );

// Tableau « mois par mois » : le total est masqué sur téléphone (quatre colonnes ne tiennent
// pas dans 320 px). La variation suit la colonne visible : celle de votre part sur téléphone,
// celle du total (parents compris) sur ordinateur, à côté de la colonne Total. Sinon, le mois
// de la restitution, −9 500 € s'afficheraient à côté d'une « Votre part » stable.
const DELTA_COLUMNS: Column<DeltaRow>[] = [
  { key: 'date', header: 'Mois', cell: r => <span className="whitespace-nowrap">{shortMonthYear(r.date)}</span> },
  {
    key: 'total',
    header: 'Total',
    numeric: true,
    className: 'max-sm:hidden',
    amount: r => r.total,
    cell: r => <MoneyText value={r.total} />,
  },
  { key: 'owned', header: 'Votre part', numeric: true, amount: r => r.owned, cell: r => <MoneyText value={r.owned} /> },
  {
    key: 'deltaOwned',
    header: 'Variation tout compris',
    numeric: true,
    className: 'sm:hidden',
    amount: r => r.deltaOwned,
    cell: r => deltaCell(r.deltaOwned, r.monthsGap),
  },
  {
    key: 'delta',
    header: 'Variation du total, tout compris',
    numeric: true,
    className: 'max-sm:hidden',
    amount: r => r.deltaTotal,
    cell: r => deltaCell(r.deltaTotal, r.monthsGap),
  },
];

/** Aucun capital des parents : le total serait la même colonne, écrite deux fois. */
const DELTA_COLUMNS_OWNED_ONLY: Column<DeltaRow>[] = DELTA_COLUMNS.filter(c => !/^(total|delta)$/.test(c.key)).map(
  c => ({
    ...c,
    className: undefined,
  }),
);
/** Chiffre de synthèse serré : deux ou trois tiennent sur une ligne de téléphone, avant la courbe. */
const Figure: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium text-on-surface-variant">{label}</dt>
    <dd className="mt-0.5 text-base sm:text-2xl text-on-surface tabular-nums">{children}</dd>
  </div>
);

export const History: React.FC<HistoryProps> = ({ history, expensesHistory, reviewData, closingSlot }) => {
  const t = chartTheme(useIsDark());
  const [tab, setTab] = useState<Tab>('patrimoine');
  const [showOlder, setShowOlder] = useState(false);
  const sorted = useMemo(() => [...history].sort((a, b) => a.date.localeCompare(b.date)), [history]);
  // Votre part (sapin) + capital de vos parents (or), empilés : leur somme est le total.
  const chartData = useMemo<AreaRow[]>(
    () =>
      sorted.map(s => ({
        label: shortMonthYear(s.date),
        title: monthYear(s.date),
        date: s.date,
        owned: s.ownedAmount,
        parents: snapshotParentalAmount(s),
      })),
    [sorted],
  );
  const wealthSeries: AreaSeries[] = [
    { key: 'owned', label: 'Votre part', color: t.brand },
    { key: 'parents', label: 'dont vos parents', color: t.gold },
  ];
  const showParents = sorted.some(hasSnapshotParents);
  const wealthColumns: Column<PortfolioSnapshot>[] = [
    { key: 'date', header: 'Mois', cell: r => monthYear(r.date) },
    {
      key: 'owned',
      header: 'Votre part',
      numeric: true,
      amount: r => r.ownedAmount,
      cell: r => <MoneyText value={r.ownedAmount} />,
    },
    ...(showParents
      ? [
          {
            key: 'parents',
            header: 'Capital de vos parents',
            numeric: true,
            amount: snapshotParentalAmount,
            cell: (r: PortfolioSnapshot) => <MoneyText value={snapshotParentalAmount(r)} />,
          },
          {
            key: 'total',
            header: 'Total',
            numeric: true,
            amount: (r: PortfolioSnapshot) => r.totalAmount,
            cell: (r: PortfolioSnapshot) => <MoneyText value={r.totalAmount} />,
          },
        ]
      : []),
  ];

  const expensesSorted = useMemo(
    () => [...expensesHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [expensesHistory],
  );
  const expensesChartData = useMemo<AreaRow[]>(
    () => expensesSorted.map(s => ({ label: shortMonthYear(s.date), title: monthYear(s.date), total: s.total })),
    [expensesSorted],
  );
  const expensesColumns: Column<ExpenseSnapshot>[] = [
    { key: 'date', header: 'Mois', cell: r => monthYear(r.date) },
    {
      key: 'total',
      header: 'Charges fixes',
      numeric: true,
      amount: r => r.total,
      cell: r => <MoneyText value={r.total} />,
    },
  ];

  const deltas = useMemo(() => {
    const rows: DeltaRow[] = [];
    sorted.forEach((s, i) => {
      const prev = i > 0 ? sorted[i - 1] : null;
      // Écart réel en mois avec le point précédent : un trou dans la série (app non
      // ouverte pendant un trimestre) n'est pas la variation d'UN mois.
      const monthsGap = prev
        ? Math.max(
            1,
            Math.round(
              (parseISODate(s.date).getTime() - parseISODate(prev.date).getTime()) / (1000 * 3600 * 24 * 30.4375),
            ),
          )
        : 1;
      const { deltaTotal, deltaOwned } = snapshotDeltas(s, prev ?? null);
      rows.push({
        date: s.date,
        total: s.totalAmount,
        owned: s.ownedAmount,
        deltaTotal,
        deltaOwned,
        monthsGap,
      });
    });
    return rows.reverse();
  }, [sorted]);

  // Repères numérotés : ce qui a fait bouger la courbe (lib/curveStory).
  const marks = useMemo(() => (reviewData ? curveMarks(sorted, reviewData) : []), [sorted, reviewData]);
  const chartMarks = useMemo(() => marks.map(m => ({ label: shortMonthYear(`${m.month}-01`), n: m.n })), [marks]);
  const today = useTodayDate();
  const lastYear = useMemo(() => yearAgo(sorted, today), [sorted, today]);

  const latest = sorted[sorted.length - 1];
  const first = sorted[0];
  const [oldestExpense] = expensesSorted;
  const newestExpense = expensesSorted.at(-1);
  // Votre part, jamais le total : l'argent rendu aux parents n'est pas une perte.
  const ownGrowth = latest && first ? round2(latest.ownedAmount - first.ownedAmount) : 0;
  // Prêt étudiant : ce qui reste à prélever, vos parents compris, à côté de votre patrimoine.
  const loan = useMemo(() => reviewData?.loan && loanStatus(reviewData.loan, formatISODay(today)), [reviewData, today]);
  const parentsNow = !!latest && hasSnapshotParents(latest);
  const deltaColumns = showParents ? DELTA_COLUMNS : DELTA_COLUMNS_OWNED_ONLY;
  const { recent: recentDeltas, olderByYear, olderCount } = useMemo(() => splitMonthlyRows(deltas), [deltas]);

  // Clôture et bilan annuel : en tête tant que l'année vient de finir, sous la courbe ensuite.
  const yearFirst = today.getMonth() < 2;
  const yearCards = (
    <>
      {closingSlot}
      {/* Un seul bilan annuel : « Votre année » (ses pages de motivation disparaissent quand
        « Bons mois et jalons » est désactivé). */}
      {reviewData && <YearInReviewCard data={reviewData} />}
    </>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Évolution"
        subtitle="L'évolution de votre patrimoine et de vos charges fixes. Un point est enregistré automatiquement chaque mois."
      />

      {yearFirst && yearCards}

      <SegmentedButton label="Évolution affichée" width="wrap" options={TABS} value={tab} onChange={setTab} />
      <div className="space-y-6">
        {tab === 'patrimoine' && (
          <div className="space-y-6">
            {/* Un seul point : les chiffres de synthèse sont déjà justes ; seuls la courbe et
                le tableau exigent au moins deux points. */}
            {latest && first && (
              <dl className="flex flex-wrap justify-between gap-x-4 gap-y-3">
                {/* Votre part en tête ; sans capital des parents, le total est votre part : un seul chiffre. */}
                <Figure label={parentsNow ? 'Votre part' : 'Votre patrimoine'}>{fmt(latest.ownedAmount)}</Figure>
                {parentsNow && <Figure label="Total actuel">{fmt(latest.totalAmount)}</Figure>}
                <Figure label={`${showParents ? 'Votre part depuis' : 'Depuis'} ${shortMonthYear(first.date)}`}>
                  <MoneyText value={ownGrowth} signed tone="auto" />
                </Figure>
              </dl>
            )}
            {loan && loan.ahead.length > 0 && (
              <p className="text-base text-on-surface">
                Prêt étudiant : encore{' '}
                <b className="font-medium">
                  <MoneyText value={loan.toPay} />
                </b>{' '}
                à prélever, jusqu'en {formatMonth(loan.endsOn.slice(0, 7), true)}.
              </p>
            )}
            {lastYear && (
              <p className="text-base text-on-surface">
                Il y a un an, <MoneyText value={lastYear.then} decimals={0} /> à vous. Aujourd'hui,{' '}
                <b className="font-medium">
                  <MoneyText value={lastYear.now} decimals={0} />
                </b>
                .
              </p>
            )}
            {sorted.length < 2 || !first || !latest ? (
              <Card>
                <EmptyState icon={LineChartIcon} title="L'historique se construit au fil des mois">
                  Revenez après quelques actualisations pour voir la courbe évoluer.
                </EmptyState>
              </Card>
            ) : (
              <>
                <Card title="Évolution de votre patrimoine">
                  <ChartFrame
                    chartClassName="h-72 sm:h-80"
                    summary={
                      <>
                        {describeEvolution(
                          'Votre part',
                          first.ownedAmount,
                          latest.ownedAmount,
                          first.date,
                          latest.date,
                        )}
                        {parentsNow && ` Avec le capital de vos parents, le total atteint ${fmt(latest.totalAmount)}.`}
                      </>
                    }
                    legend={
                      showParents ? (
                        <ChartLegend
                          label={`Valeurs ${elideDe(monthYear(latest.date))}`}
                          items={[
                            {
                              key: 'owned',
                              label: 'Votre part',
                              color: t.brand,
                              shape: 'line',
                              value: fmt(latest.ownedAmount),
                            },
                            {
                              key: 'total',
                              label: 'Total',
                              color: t.gold,
                              shape: 'line',
                              value: fmt(latest.totalAmount),
                            },
                            {
                              key: 'parents',
                              label: 'dont vos parents',
                              color: t.gold,
                              shape: 'band',
                              value: fmt(snapshotParentalAmount(latest)),
                            },
                          ]}
                        />
                      ) : undefined
                    }
                    table={
                      <DataTable
                        caption="Votre patrimoine mois par mois"
                        columns={wealthColumns}
                        rows={sorted}
                        rowKey={r => r.date}
                      />
                    }
                  >
                    <AreaSeriesChart
                      data={chartData}
                      series={showParents ? wealthSeries : wealthSeries.slice(0, 1)}
                      stacked={showParents}
                      totalLabel={showParents ? 'Total' : undefined}
                      marks={chartMarks}
                      endLabels={[
                        ...(parentsNow
                          ? [{ label: 'Total', value: fmt(latest.totalAmount), y: latest.totalAmount }]
                          : []),
                        { label: 'Votre part', value: fmt(latest.ownedAmount), y: latest.ownedAmount },
                      ]}
                    />
                  </ChartFrame>
                  {marks.length > 0 && <CurveStory marks={marks} />}
                </Card>

                <Section title="Mois par mois">
                  <p className="mb-3 text-sm text-on-surface-variant">
                    Épargne, intérêts, cours et retraits réunis ; l'Accueil, lui, ne compte que l'épargne.
                  </p>
                  <DataTable
                    caption="Variation de votre patrimoine mois par mois"
                    columns={deltaColumns}
                    rows={recentDeltas}
                    rowKey={r => r.date}
                  />
                  {olderCount > 0 && (
                    <Button
                      variant="text"
                      className="mt-2 -ml-3"
                      aria-expanded={showOlder}
                      onClick={() => setShowOlder(open => !open)}
                    >
                      {showOlder ? 'Masquer les mois plus anciens' : `Voir les mois plus anciens (${olderCount})`}
                    </Button>
                  )}
                  {showOlder &&
                    olderByYear.map(({ year, rows }) => (
                      <div key={year} className="mt-4">
                        <h4 className="mb-2 text-base font-medium text-on-surface">{year}</h4>
                        <DataTable
                          caption={`Variation de votre patrimoine en ${year}`}
                          columns={deltaColumns}
                          rows={rows}
                          rowKey={r => r.date}
                        />
                      </div>
                    ))}
                </Section>
              </>
            )}
          </div>
        )}

        {tab === 'charges' &&
          (expensesSorted.length < 2 || !oldestExpense || !newestExpense ? (
            <Card>
              <EmptyState icon={Receipt} title="L'historique des charges se construit au fil des mois">
                Il se remplit à mesure que vous ajustez vos dépenses fixes dans le Pilotage.
              </EmptyState>
            </Card>
          ) : (
            <Card title="Évolution de vos charges fixes">
              <ChartFrame
                chartClassName="h-72 sm:h-80"
                summary={describeEvolution(
                  'Vos charges fixes',
                  oldestExpense.total,
                  newestExpense.total,
                  oldestExpense.date,
                  newestExpense.date,
                  'fp',
                )}
                table={
                  <DataTable
                    caption="Vos charges fixes mois par mois"
                    columns={expensesColumns}
                    rows={expensesSorted}
                    rowKey={r => r.date}
                  />
                }
              >
                <AreaSeriesChart
                  data={expensesChartData}
                  series={[{ key: 'total', label: 'Charges fixes', color: t.terracotta }]}
                  endLabels={[{ label: 'Charges fixes', value: fmt(newestExpense.total), y: newestExpense.total }]}
                />
              </ChartFrame>
            </Card>
          ))}
      </div>

      {!yearFirst && yearCards}
    </div>
  );
};
