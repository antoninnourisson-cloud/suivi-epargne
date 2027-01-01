// Plus-values latentes : valeur moins versements, et ce qu'il en resterait en retirant tout.
import React from 'react';
import { Info } from 'lucide-react';
import { AccountType, type FiscalConfig, type SavingsAccount } from '../../types';
import { typeBesideName } from '../../lib/accountTypeNames';
import { Disclosure } from '../pilot/Disclosure';
import { DataTable, MoneyText, type Column, Section } from '../ui';
import { cryptoThresholdNote, fmt } from './yieldText';
import { peaRoom, type LatentRow } from './placementModel';

interface Props {
  latentRows: LatentRow[];
  missingDeposits: SavingsAccount[];
  fiscalConfig: FiscalConfig;
}

export const LatentGainsCard: React.FC<Props> = ({ latentRows, missingDeposits, fiscalConfig }) => {
  const latentColumns: Column<LatentRow>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: ({ account: a }) => (
        <>
          <span className="block">{a.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">
            {[typeBesideName(a), `valeur ${fmt(a.totalAmount)}`].filter(Boolean).join(' · ')}
          </span>
          {a.type === AccountType.PEA && a.totalDeposits !== undefined && <PeaRoomLine {...peaRoom(a, fiscalConfig)} />}
        </>
      ),
    },
    {
      key: 'deposits',
      header: 'Versé',
      numeric: true,
      className: '@max-xl:hidden',
      amount: r => r.account.totalDeposits,
      cell: ({ account: a }) => <MoneyText value={a.totalDeposits || 0} />,
    },
    {
      key: 'gain',
      header: 'Plus-value',
      numeric: true,
      amount: r => r.gain,
      cell: ({ gain }) => <MoneyText value={gain} signed tone="auto" className="font-medium" />,
    },
    {
      key: 'net',
      header: 'Gain net si tout retiré',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      amount: r => (r.tax.known ? r.netGain : null),
      cell: ({ account: a, netGain, totalTax, tax }) =>
        tax.known ? (
          <>
            <MoneyText value={netGain} className="block font-medium" />
            <span className="block text-xs text-on-surface-variant">
              impôt {fmt(totalTax)}
              {tax.closesPea ? ` · ferme le PEA${a.openingDate ? '' : " (date d'ouverture à renseigner)"}` : ''}
              {cryptoThresholdNote(tax.cryptoThreshold)}
            </span>
          </>
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
  ];

  return (
    <Section title="Plus-values latentes">
      {latentRows.length > 0 && (
        <DataTable
          caption="Plus-values latentes et net si tout était retiré"
          columns={latentColumns}
          rows={latentRows}
          rowKey={r => r.account.id}
        />
      )}
      <Disclosure title="Comment c'est calculé" appearance="inline" headingLevel={4}>
        <p className="text-sm text-on-surface-variant">
          Plus-value : la valeur moins vos versements. En cas de retrait, seule cette part est imposée. « Gain net si
          tout retiré » : ce qu'il en resterait en vidant le compte aujourd'hui, en plus de vos versements.
        </p>
      </Disclosure>
      {missingDeposits.length > 0 && (
        <p className="py-4 text-xs text-on-surface-variant flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
          Versements cumulés à renseigner (fiche du compte ou Actualiser) :{' '}
          {missingDeposits.map(a => a.name).join(', ')}.
        </p>
      )}
    </Section>
  );
};

const PeaRoomLine: React.FC<{ room: number; low: boolean }> = ({ room, low }) => (
  <span className={`block text-xs ${low ? 'font-medium text-attention' : 'font-normal text-on-surface-variant'}`}>
    Plafond de versements : {fmt(room)} restants
  </span>
);
