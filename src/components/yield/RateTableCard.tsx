// Tableau des taux de vos comptes, bruts, nets et après inflation.
import React from 'react';
import { ExternalLink } from 'lucide-react';
import { ESTIMATED_NOTE } from '../../lib/finance';
import { formatRate } from '../../lib/format';
import { isInflationOutdated, type inflationOf } from '../../lib/inflation';
import { round2 } from '../../lib/money';
import { nextRateText } from '../../lib/rateChanges';
import { Term } from '../glossary/Term';
import { Disclosure } from '../pilot/Disclosure';
import { DataTable, MoneyText, type Column, Section } from '../ui';
import { TypeLine } from './TypeLine';
import { signedPct } from './yieldText';
import type { RateRow } from './interestModel';

const linkClass =
  'inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:no-underline';

interface Props {
  rows: RateRow[];
  today: Date;
  currentYear: number;
  inflation: ReturnType<typeof inflationOf>;
}

export const RateTableCard: React.FC<Props> = ({ rows, today, currentYear, inflation }) => {
  const rateColumns: Column<RateRow>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: r => (
        <>
          <span className="block">{r.name}</span>
          <TypeLine account={r} />
        </>
      ),
    },
    {
      // Téléphone (320 px) : les lignes de détail passent à la ligne entre les mots, jamais
      // au milieu d'un taux, pour que le tableau tienne sans glisser de côté.
      key: 'rate',
      header: 'Taux',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: r => (
        <>
          <span className="block whitespace-nowrap">{formatRate(r.rate)}</span>
          {r.next && <span className="block text-xs text-on-surface-variant">puis {nextRateText(r.next, today)}</span>}
          {Math.abs(r.net - r.rate) > 0.005 && (
            <span className="block text-xs text-on-surface-variant">
              net <span className="whitespace-nowrap">{formatRate(round2(r.net))}</span>
            </span>
          )}
          <span className={`block text-xs font-medium ${r.real < 0 ? 'text-loss' : 'text-gain'}`}>
            après inflation <span className="whitespace-nowrap">{signedPct(r.real)}</span>
          </span>
          {r.hasRateHistory && Math.abs(r.weightedRate - r.rate) > 0.01 && (
            <span className="block text-xs text-on-surface-variant">
              <span className="whitespace-nowrap">≈ {formatRate(round2(r.weightedRate))}</span> sur l'année
            </span>
          )}
        </>
      ),
    },
    {
      key: 'base',
      header: 'Solde',
      numeric: true,
      className: '@max-xl:hidden',
      amount: r => r.base,
      cell: r => <MoneyText value={r.base} />,
    },
    {
      // Téléphone : l'attendu au 31/12 passe sous l'acquis (sa propre colonne est masquée).
      key: 'accrued',
      header: `Acquis ${currentYear}`,
      numeric: true,
      className: 'max-sm:whitespace-normal',
      amount: r => [r.accrued, r.expected],
      cell: r => (
        <>
          <MoneyText value={r.accrued} className="block font-medium text-gain" />
          <span className="@xl:hidden block text-xs text-on-surface-variant">
            attendu <MoneyText value={r.expected} />
            {r.estimated && ESTIMATED_NOTE}
          </span>
        </>
      ),
    },
    {
      key: 'expected',
      header: 'Attendu 31/12',
      numeric: true,
      className: '@max-xl:hidden',
      amount: r => r.expected,
      cell: r => (
        <>
          <MoneyText value={r.expected} />
          {r.estimated && <span className="block text-xs text-on-surface-variant">{ESTIMATED_NOTE.trim()}</span>}
        </>
      ),
    },
    {
      key: 'annual',
      header: 'Rythme / an',
      numeric: true,
      className: '@max-xl:hidden',
      amount: r => r.annual,
      cell: r => <MoneyText value={r.annual} className="text-on-surface-variant" />,
    },
  ];

  return (
    <Section title="Taux de vos comptes">
      {rows.length > 0 ? (
        <DataTable
          caption="Taux brut, net et après inflation de chaque compte rémunéré"
          columns={rateColumns}
          rows={rows}
          rowKey={r => r.id}
        />
      ) : (
        <p className="pb-4 text-sm text-on-surface-variant">
          Aucun compte rémunéré : renseignez un taux d'intérêt sur vos comptes.
        </p>
      )}
      <Disclosure title="Comment lire ce tableau" appearance="inline" headingLevel={4}>
        <div className="space-y-2 text-sm text-on-surface-variant">
          <p>
            Acquis : gagné depuis le 1er janvier, par <Term id="quinzaine">quinzaine</Term> pour les livrets. Attendu :
            l'année complète, si vos soldes ne bougent plus.
          </p>
          <p>
            Net : après frais, impôt et <Term id="prelevements-sociaux">prélèvements sociaux</Term>.
          </p>
          <p>
            Après <Term id="inflation">inflation</Term> : taux net corrigé de la hausse des prix de {inflation.year},{' '}
            {formatRate(inflation.rate)} selon l'INSEE
            {inflation.source && (
              <>
                {' '}
                (
                <a href={inflation.source} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  source
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
                )
              </>
            )}
            . Négatif : l'épargne perd du pouvoir d'achat.
            {isInflationOutdated(inflation) &&
              ` Le chiffre de ${currentYear - 1} est attendu : la veille fiscale vous le proposera.`}
          </p>
        </div>
      </Disclosure>
    </Section>
  );
};
