// « Votre paie » : bloc « Compte courant », le solde lu maintenant et ce qui restait avant la paie.
import React from 'react';
import { Wallet } from 'lucide-react';
import { restTone } from '../../../lib/payDraftBalance';
import { Button, MoneyText, TextField } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';

export const CurrentAccountSection: React.FC<{ account: PayForm['account']; ids: string }> = ({ account, ids }) => {
  const { prefill, balanceShown, setBalanceText, includesPay, setIncludesPay } = account;
  const { seen, balanceInvalid, balance, debitLabels, balanceHelp } = account;
  return (
    <section aria-labelledby={`${ids}-current`} className="rounded-2xl border border-outline-variant p-4">
      <h3 id={`${ids}-current`} className="text-sm font-medium text-on-surface flex items-center gap-2">
        <Wallet className="w-4 h-4 text-on-surface-variant" aria-hidden="true" /> Compte courant
        {prefill.account && prefill.account.name !== 'Compte courant' ? ` · ${prefill.account.name}` : ''}
      </h3>
      <div className="mt-3 max-w-xs">
        <TextField
          label="Solde maintenant, paie comprise"
          suffix="€"
          inputMode="decimal"
          className="tabular-nums"
          value={balanceShown}
          onChange={e => setBalanceText(e.target.value)}
          error={balanceInvalid ? 'Montant non reconnu (exemple : 430,50 ou −50).' : undefined}
          supporting={balanceHelp}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="inline-flex items-center gap-2 min-h-12 sm:min-h-10 text-sm text-on-surface cursor-pointer">
          <input
            type="checkbox"
            checked={includesPay}
            onChange={e => setIncludesPay(e.target.checked)}
            className="w-5 h-5 accent-primary"
          />
          Ma paie apparaît déjà dans ce solde
        </label>
        {seen !== undefined && (
          <Button variant="text" size="sm" onClick={() => setBalanceText('')} className="-ml-3 sm:ml-0">
            Je ne sais pas
          </Button>
        )}
      </div>
      <p role="status" className="mt-1 text-sm text-on-surface">
        {seen === undefined || balanceInvalid ? null : restTone(balance.before) === 'left' ? (
          <>
            Il restait <MoneyText value={balance.before} /> du mois dernier.
          </>
        ) : restTone(balance.before) === 'overdraft' ? (
          <>
            Découvert de <MoneyText value={-balance.before} /> avant la paie.
          </>
        ) : (
          'Rien ne restait du mois dernier.'
        )}
      </p>
      {seen !== undefined && !balanceInvalid && !!balance.debited && (
        <p className="mt-1 text-sm text-on-surface-variant">
          <MoneyText value={balance.debited} /> déjà prélevés depuis votre paie
          {debitLabels.length > 0 ? ` (${debitLabels.join(', ')})` : ''} : ils comptent dans ses virements fixes, pas
          dans ce reste.
        </p>
      )}
    </section>
  );
};
