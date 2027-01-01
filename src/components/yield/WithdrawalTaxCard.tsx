// « Si vous retiriez vos gains » : brut, net, régime de chaque compte et export CSV.
import React from 'react';
import { FileDown } from 'lucide-react';
import { AccountType, type FiscalConfig } from '../../types';
import { typeBesideName } from '../../lib/accountTypeNames';
import { AV_ANNUAL_ALLOWANCE } from '../../lib/finance';
import { legalEUR } from '../../lib/format';
import { downloadCsv } from '../../services/fileDownload';
import { Term } from '../glossary/Term';
import { Disclosure } from '../pilot/Disclosure';
import { Button, DataTable, MoneyText, StatTile, type Column, Section } from '../ui';
import { ProgressiveOptionNote } from './ProgressiveOptionNote';
import { cryptoThresholdNote } from './yieldText';
import { REGIME_LABEL, fiscalCsvRows, flatRate, type TaxRow } from './taxModel';
import type { YieldModel } from './useYieldModel';

type Props = Pick<YieldModel, 'today' | 'currentYear' | 'taxableRows' | 'netRows' | 'totals' | 'progressiveOption'> & {
  fiscalConfig: FiscalConfig;
};

export const WithdrawalTaxCard: React.FC<Props> = ({
  today,
  currentYear,
  fiscalConfig,
  taxableRows,
  netRows,
  totals,
  progressiveOption,
}) => {
  // Format d'Excel en français (voir lib/csv).
  const exportFiscalCsv = () =>
    downloadCsv(`gains-nets-si-retrait-${currentYear}.csv`, fiscalCsvRows(taxableRows, currentYear));

  const taxColumns: Column<TaxRow>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: r => (
        <>
          <span className="block">{r.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">
            {[r.institution, typeBesideName(r)].filter(Boolean).join(' · ')}
          </span>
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
      key: 'gross',
      header: `Brut acquis ${currentYear}`,
      numeric: true,
      amount: r => r.estimatedAnnualInterest,
      cell: r => <MoneyText value={r.estimatedAnnualInterest} className="text-on-surface-variant" />,
    },
    {
      key: 'net',
      header: 'Net si retiré',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      amount: r => (r.tax.closesPea || r.tax.regime === 'NON_MODELISE' ? null : r.tax.netInterest),
      cell: r =>
        r.tax.closesPea ? (
          <>
            <span className="block font-medium">Ferme le PEA</span>
            <span className="block text-xs text-on-surface-variant">
              {r.tax.closesPea.tax === null ? (
                "versements à renseigner pour chiffrer l'impôt"
              ) : (
                <>
                  impôt <MoneyText value={r.tax.closesPea.tax} /> sur tout son gain
                </>
              )}
            </span>
          </>
        ) : (
          <>
            <span className="block font-medium">
              {r.tax.regime === 'NON_MODELISE' ? '—' : <MoneyText value={r.tax.netInterest} />}
            </span>
            <span className="block text-xs text-on-surface-variant">
              {REGIME_LABEL[r.tax.regime]}
              {cryptoThresholdNote(r.tax.cryptoThreshold)}
            </span>
          </>
        ),
    },
  ];

  return (
    <Section
      title={`Si vous retiriez vos gains de ${currentYear}`}
      action={
        <Button variant="tonal" onClick={exportFiscalCsv}>
          <FileDown className="w-4 h-4" aria-hidden="true" /> Exporter (CSV)
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-on-surface-variant">
          <b className="font-medium text-on-surface">Rien à déclarer tant que vous ne retirez rien.</b>
        </p>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <StatTile
            label={`Brut acquis ${currentYear}`}
            value={<MoneyText value={totals.gross} className="text-on-surface-variant" />}
          />
          <StatTile
            label="Net si retiré maintenant"
            value={netRows.length > 0 ? <MoneyText value={totals.net} className="text-gain" /> : '—'}
          />
        </div>
        <Disclosure title="Comment c'est calculé" appearance="inline" headingLevel={4}>
          <div className="space-y-2 text-sm text-on-surface-variant">
            <p>
              Le PEA, l'assurance vie et le compte-titres ne sont imposés qu'au moment d'un retrait ou d'une vente ; les
              prélèvements sociaux du fonds euros sont déjà retenus chaque année par l'assureur. Le net est ce que vous
              toucheriez en retirant maintenant les gains de l'année.
            </p>
            <p>
              <Term id="pfu">Taux forfaitaire</Term> ({flatRate(AccountType.CTO, fiscalConfig, today)} prélèvements
              sociaux compris, {flatRate(AccountType.ASSURANCE_VIE, fiscalConfig, today)} sur l'assurance vie) ou régime
              réduit selon l'ancienneté du compte.
              {totals.hasProRata
                ? ` Quand vos versements cumulés sont connus, c'est un vrai retrait de ce montant : seule sa part de gains est imposée, avec l'abattement annuel de ${legalEUR(AV_ANNUAL_ALLOWANCE)} après ${fiscalConfig.legalMaturity.assuranceVie} ans pour l'assurance vie, et sans les prélèvements sociaux du fonds euros, déjà payés chaque année. Sinon, tout le montant compte comme un gain : le vrai net peut être meilleur.`
                : " Tout le montant compte ici comme un gain : lors d'un vrai retrait, seule la part de gains qu'il contient est imposée. Renseignez vos versements cumulés (fiche du compte) pour un calcul plus juste."}
              {totals.hasClosing &&
                ` Avant ${fiscalConfig.legalMaturity.pea} ans, tout retrait d'un PEA, même petit, le ferme : tout son gain devient imposable. Il est exclu du total net.`}
              {totals.hasUnmodeled &&
                ' Certains comptes (immobilier, PER…) ont un régime trop particulier pour être calculé ici : ils sont exclus du total net.'}
            </p>
          </div>
        </Disclosure>
        {progressiveOption && <ProgressiveOptionNote progressiveOption={progressiveOption} />}
      </div>
      <DataTable
        caption={`Gains ${currentYear} bruts et nets si retirés`}
        columns={taxColumns}
        rows={taxableRows}
        rowKey={r => r.id}
        className="mt-3"
      />
    </Section>
  );
};
