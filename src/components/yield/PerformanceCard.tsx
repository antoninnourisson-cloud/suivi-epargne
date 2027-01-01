// Performance des placements : valeur, versements, gain et rendement annuel mesuré.
import React from 'react';
import { Info } from 'lucide-react';
import { ACCOUNT_TYPE_LABELS } from '../../lib/accountTypes';
import { formatRate, monthYear } from '../../lib/format';
import { round2 } from '../../lib/money';
import { DataTable, MoneyText, type Column, Section } from '../ui';
import { signedPct } from './yieldText';
import type { PerfRow } from './placementModel';

export const PerformanceCard: React.FC<{ performance: PerfRow[] }> = ({ performance }) => {
  const perfColumns: Column<PerfRow>[] = [
    {
      key: 'name',
      header: 'Placement',
      cell: ({ account: a }) => (
        <>
          <span className="block">{a.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">{ACCOUNT_TYPE_LABELS[a.type]}</span>
        </>
      ),
    },
    {
      key: 'value',
      header: 'Valeur',
      numeric: true,
      className: 'max-sm:hidden',
      amount: r => r.account.totalAmount,
      cell: ({ account: a }) => <MoneyText value={a.totalAmount} />,
    },
    {
      key: 'deposits',
      header: 'Versé',
      numeric: true,
      className: 'max-sm:hidden',
      amount: r => r.account.totalDeposits ?? r.perf?.contributions,
      cell: ({ account: a, perf }) =>
        a.totalDeposits !== undefined ? (
          <MoneyText value={a.totalDeposits} />
        ) : perf ? (
          <>
            <MoneyText value={perf.contributions} />
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}</span>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'gain',
      header: 'Gain',
      numeric: true,
      amount: r => r.perf?.gain,
      cell: ({ account: a, perf }) =>
        perf && (perf.measured || a.totalDeposits !== undefined) ? (
          <MoneyText value={perf.gain} signed tone="auto" className="font-medium" />
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
    {
      // Téléphone : « depuis … » passe à la ligne entre les mots, le taux reste d'un bloc.
      key: 'perf',
      header: 'Rendement',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: ({ perf, livretA }) =>
        !perf || !perf.measured || perf.periodReturn === null ? (
          <span className="text-xs text-on-surface-variant whitespace-nowrap">à mesurer</span>
        ) : perf.annualized !== null ? (
          <>
            <span className="block font-medium">
              <span className="whitespace-nowrap">{signedPct(perf.annualized * 100)}</span>{' '}
              <span className="whitespace-nowrap">/ an</span>
            </span>
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}</span>
            {livretA && (
              <span className="block text-xs text-on-surface-variant">
                Livret A : {formatRate(round2(livretA.annualRate))} / an
              </span>
            )}
          </>
        ) : (
          <>
            <span className="block font-medium whitespace-nowrap">{signedPct(perf.periodReturn * 100)}</span>
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}, moins d'un an</span>
            {livretA && (
              <span className="block text-xs text-on-surface-variant">
                Livret A : {signedPct(livretA.periodReturn * 100)}
              </span>
            )}
          </>
        ),
    },
  ];

  return (
    <Section title="Performance de vos placements">
      <DataTable
        caption="Valeur, versements, gain et rendement annuel de chaque placement"
        columns={perfColumns}
        rows={performance}
        rowKey={r => r.account.id}
      />
      <p className="py-4 text-xs text-on-surface-variant flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
        <span>
          Rendement : gain annuel moyen tenant compte de la date de chaque versement et retrait (taux de rendement
          interne), mesuré depuis le premier mouvement noté dans Pécule, avant impôt. Il se mesure dès qu'une valeur est
          actualisée ; il n'est annualisé qu'après un an.
          {performance.some(r => r.livretA) &&
            " Sous chaque rendement : ce qu'aurait rapporté le Livret A sur la même période, sans impôt, d'après les taux notés sur votre Livret A."}
        </span>
      </p>
    </Section>
  );
};
