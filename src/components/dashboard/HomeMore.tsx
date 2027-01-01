// Section « Plus de détails » de l'Accueil : taux d'épargne, série et jalons, projection,
// répartition par établissement et courbe d'épargne sur une période choisie. Montée seulement quand la section est ouverte :
// la courbe (une boucle par jour, jusqu'à cinq ans) n'est pas recalculée à chaque saisie
// tant qu'elle est repliée.
import { withClosedAccounts } from '../../lib/closedAccounts';
import { clockDate } from '../../lib/clock';
import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Download, TrendingDown, TrendingUp } from 'lucide-react';
import type { SavingsAccount } from '../../types';
import { Button, Card, MoneyText, StatTile, Notice } from '../ui';
import { lazyWithRetry } from '../ErrorBoundary';
import { accountColor } from '../../lib/chartTheme';
import { groupByInstitution } from '../../lib/chartData';
import { formatEUR } from '../../lib/format';
import { localTodayISO } from '../../lib/dates';
import { lsGetJSON, lsSetJSON } from '../../lib/storage';
import { storageKey } from '../../lib/storageKeys';
import { currentBalance } from '../../lib/finance';
import { hasParentalCapital } from '../../lib/parentalMode';
import {
  buildStackedSeries,
  dateRangeProblem,
  defaultDateRange,
  isConstrainedAccount,
  isDateRange,
  periodCsvExport,
  type DateRange,
  type SavingsProjection,
} from '../../lib/home';
import { downloadCsv } from '../../services/fileDownload';

// Graphiques chargés à part (recharts) : les cartes s'affichent sans les attendre.
const StackedSavingsChart = lazyWithRetry(() =>
  import('../DashboardCharts').then(m => ({ default: m.StackedSavingsChart })),
);
const InstitutionChart = lazyWithRetry(() => import('../DashboardCharts').then(m => ({ default: m.InstitutionChart })));

const RANGE_KEY = storageKey('dashboardDateRange');
const fmtEUR = (v: number) => formatEUR(v, 0);
const dateFieldClass =
  'h-12 sm:h-10 px-3 rounded-xs border border-outline bg-transparent text-sm text-on-surface tabular-nums hover:border-on-surface focus:border-primary outline-none dark:[color-scheme:dark]';
const chartFallback = <div className="h-full w-full rounded-xl bg-surface-container animate-pulse" aria-hidden />;

interface HomeMoreProps {
  accounts: SavingsAccount[];
  /** Comptes supprimés : sur la courbe, tant qu'ils contenaient de l'argent pendant la période. */
  closedAccounts?: SavingsAccount[];
  projection: SavingsProjection | null;
  /** Épargne de précaution (manquante, elle a aussi sa ligne dans « À faire »). */
  emergency?: React.ReactNode;
  /** Taux d'épargne, une barre par mois d'épargne. */
  savingsRate?: React.ReactNode;
  /** Série, joker, répit et jalons. */
  goodMonths?: React.ReactNode;
  /** Variation de votre part depuis le 1er du mois ; `null` : inconnue. */
  monthDelta?: number | null;
}

export const HomeMore: React.FC<HomeMoreProps> = ({
  accounts,
  closedAccounts,
  projection,
  emergency,
  savingsRate,
  goodMonths,
  monthDelta = null,
}) => {
  // Période du graphique, mémorisée sur l'appareil (une valeur abîmée est ignorée).
  const [range, setRange] = useState<DateRange>(() => lsGetJSON(RANGE_KEY, defaultDateRange(clockDate()), isDateRange));
  useEffect(() => {
    lsSetJSON(RANGE_KEY, range);
  }, [range]);

  // La courbe raconte le passé : un compte supprimé y reste, sous son nom, là où il comptait.
  const { charted, series } = useMemo(() => {
    const all = withClosedAccounts({
      accounts,
      closedAccounts: closedAccounts?.map(a => ({ ...a, name: `${a.name} (supprimé)` })),
    });
    const points = buildStackedSeries(all, range);
    return { charted: all.filter((a, i) => i < accounts.length || points.some(p => p[a.id] !== 0)), series: points };
  }, [accounts, closedAccounts, range]);
  // Par établissement, avec la même convention « à ce jour » que les cartes.
  const byInstitution = useMemo(() => {
    const today = localTodayISO();
    return groupByInstitution(accounts, a => currentBalance(a, today));
  }, [accounts]);
  // Couleur par compte : rang de son identifiant (trié), stable quand l'ordre d'affichage change.
  const sortedIds = useMemo(
    () =>
      withClosedAccounts({ accounts, closedAccounts })
        .map(a => a.id)
        .sort(),
    [accounts, closedAccounts],
  );
  const getAccountColor = (id: string) => accountColor(sortedIds, id);

  // Export de la période choisie, un jour par ligne (votre part, comme la courbe).
  const rangeProblem = dateRangeProblem(range);
  const rangeValid = rangeProblem === null;
  const exportCsv = () => {
    const out = periodCsvExport(charted, range);
    if (out) downloadCsv(out.fileName, out.rows);
  };

  return (
    <div id="home-more" className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {savingsRate}
      {goodMonths}
      {emergency}
      {projection && (
        <Card title="Projection de trajectoire">
          <p className="text-sm text-on-surface-variant -mt-2 mb-4">
            Votre part d'aujourd'hui, plus ce que vous avez placé ces trois derniers mois (
            {projection.monthlyRate >= 0 ? '+' : ''}
            {fmtEUR(projection.monthlyRate)} par mois, hors intérêts et variations de valeur) : une estimation, pas une
            garantie.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <StatTile
              className="p-4 rounded-xl bg-surface-container"
              label="Dans 6 mois"
              value={fmtEUR(projection.in6)}
            />
            <StatTile
              className="p-4 rounded-xl bg-surface-container"
              label="Dans 12 mois"
              value={fmtEUR(projection.in12)}
            />
          </div>
          {projection.drift && (
            <Notice
              className="mt-4"
              tone={projection.drift.changeRatio < 0 ? 'attention' : 'good'}
              icon={projection.drift.changeRatio < 0 ? TrendingDown : TrendingUp}
            >
              <p>
                Votre rythme d'épargne a {projection.drift.changeRatio < 0 ? 'ralenti' : 'accéléré'} de{' '}
                {Math.abs(Math.round(projection.drift.changeRatio * 100))} % par rapport aux trois mois d'avant (
                {fmtEUR(projection.drift.previousMonthlyRate)} par mois → {fmtEUR(projection.monthlyRate)} par mois).
              </p>
            </Notice>
          )}
        </Card>
      )}

      <Card title="Par établissement">
        <div style={{ height: Math.max(190, byInstitution.length * 44 + 70) }}>
          <Suspense fallback={chartFallback}>
            <InstitutionChart data={byInstitution} withParents={hasParentalCapital(accounts)} />
          </Suspense>
        </div>
      </Card>

      <Card className="lg:col-span-2" title="Évolution de mon épargne nette">
        <div className="flex flex-col gap-3 -mt-2 mb-4">
          <p className="text-sm text-on-surface-variant">
            {accounts.some(a => isConstrainedAccount(a.type))
              ? 'Zones hachurées : épargne disponible seulement avec impôt ou bloquée.'
              : 'Votre part, compte par compte.'}
            {monthDelta !== null && (
              <>
                {' '}
                <MoneyText value={monthDelta} signed decimals={0} tone="auto" className="font-medium" /> depuis le début
                du mois.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
            <span className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={range.start}
                onChange={e => setRange(prev => ({ ...prev, start: e.target.value }))}
                aria-label="Début de la période"
                className={dateFieldClass}
              />
              <span className="text-on-surface-variant text-sm">au</span>
              <input
                type="date"
                value={range.end}
                onChange={e => setRange(prev => ({ ...prev, end: e.target.value }))}
                aria-label="Fin de la période"
                className={dateFieldClass}
              />
            </span>
            {/* Exporte la période choisie (ce que montre la courbe), pas une sauvegarde. */}
            <Button
              variant="outlined"
              onClick={exportCsv}
              disabled={!rangeValid}
              aria-describedby={rangeValid ? undefined : 'home-range-error'}
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Exporter la période (CSV)
            </Button>
          </div>
          {!rangeValid && (
            <p id="home-range-error" role="alert" className="text-sm text-error">
              {rangeProblem === 'missing'
                ? 'Choisissez une date de début et une date de fin.'
                : 'La date de début doit précéder la date de fin.'}
            </p>
          )}
        </div>
        <div className="h-80">
          <Suspense fallback={chartFallback}>
            <StackedSavingsChart
              stackedData={series}
              accounts={charted}
              getAccountColor={getAccountColor}
              isConstrainedAccount={isConstrainedAccount}
            />
          </Suspense>
        </div>
      </Card>
    </div>
  );
};
