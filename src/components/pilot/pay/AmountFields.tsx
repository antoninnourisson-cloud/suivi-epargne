// « Votre paie » : montant reçu, date, et prime ou exceptionnel.
import React from 'react';
import { Button, MoneyText, TextField } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';

export const AmountFields: React.FC<{ pay: PayForm['pay']; moment: PayForm['moment'] }> = ({ pay, moment }) => {
  const { amount, amountText, setAmountText, kind, expected } = pay;
  const { receivedOn, setReceivedOn, dateOk } = moment;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <TextField
        label="Montant reçu"
        suffix="€"
        inputMode="decimal"
        className="tabular-nums"
        value={amountText}
        onChange={e => setAmountText(e.target.value)}
        error={amount === null && amountText.trim() !== '' ? 'Montant non reconnu (exemple : 2 512,40).' : undefined}
        supporting={
          kind === 'extra' ? (
            'Le montant arrivé sur votre compte courant.'
          ) : (
            <>
              Net arrivé sur votre compte, prime comprise. Paie estimée : <MoneyText value={expected} decimals={0} />.
            </>
          )
        }
      />
      <TextField
        label="Reçue le"
        type="date"
        value={receivedOn}
        onChange={e => setReceivedOn(e.target.value)}
        error={!dateOk ? 'Date non reconnue.' : undefined}
      />
    </div>
  );
};

export const BonusField: React.FC<{ pay: PayForm['pay']; ids: string }> = ({ pay, ids }) => {
  const { bonusOpen, setBonusOpen, bonusText, setBonusText, bonusRaw, bonusTooHigh } = pay;
  return (
    <div>
      <Button
        variant="text"
        size="sm"
        onClick={() => setBonusOpen(o => !o)}
        aria-expanded={bonusOpen}
        aria-controls={`${ids}-bonus`}
        className="-ml-3"
      >
        {bonusOpen ? 'Masquer la prime' : 'Dont prime ou exceptionnel'}
      </Button>
      <div id={`${ids}-bonus`} hidden={!bonusOpen} className="mt-2 max-w-xs">
        <TextField
          label="Dont prime ou exceptionnel"
          suffix="€"
          inputMode="decimal"
          className="tabular-nums"
          value={bonusText}
          onChange={e => setBonusText(e.target.value)}
          error={
            bonusRaw === null
              ? 'Montant non reconnu.'
              : bonusTooHigh
                ? 'La prime ne peut pas dépasser le montant reçu.'
                : undefined
          }
          supporting="Placée en entier, en plus de l'épargne habituelle."
        />
      </div>
    </div>
  );
};
