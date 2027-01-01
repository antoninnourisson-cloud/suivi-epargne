// Performance des placements : valeur, versements, gain et rendement annuel mesuré.
import React from 'react';
import { formatRate, monthYear } from '../../lib/format';
import { round2 } from '../../lib/money';
import { Disclosure } from '../pilot/Disclosure';
import { DataTable, MoneyText, type Column, Section } from '../ui';
import { TypeLine } from './TypeLine';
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
          <TypeLine account={a} />
        </>
      ),
    },
    {
      key: 'value',
      header: 'Valeur',
      numeric: true,
      className: '@max-xl:hidden',
      amount: r => r.account.totalAmount,
      cell: ({ account: a }) => <MoneyText value={a.totalAmount} />,
    },
    {
      key: 'deposits',
      header: 'Versé',
      numeric: true,
      className: '@max-xl:hidden',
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
      <Disclosure title="Comment c'est calculé" appearance="inline" headingLevel={4}>
        <p className="text-sm text-on-surface-variant">
          Rendement : le gain moyen par an, avant impôt, depuis le premier mouvement noté dans Pécule. Il tient compte
          de la date de chaque versement et retrait. Il apparaît dès qu'une valeur est actualisée, et se donne par an
          après douze mois.
          {performance.some(r => r.livretA) &&
            " Sous chaque rendement : ce qu'aurait rapporté le Livret A sur la même période, sans impôt, d'après les taux notés sur votre Livret A."}
        </p>
      </Disclosure>
    </Section>
  );
};
