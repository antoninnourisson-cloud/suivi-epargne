// Étape « Restitution » : le capital des parents compte par compte.
import React from 'react';
import type { ClosingSheetModel } from '../../../lib/yearClosingSheet';
import { eur0, showsParentalInterest } from './closingFields';

export const RestitutionStep: React.FC<{ model: ClosingSheetModel }> = ({ model }) => {
  const { year } = model;
  return model.restitution ? (
    <div className="mt-2 space-y-1 text-sm">
      <p className="text-on-surface" data-restitution-accounts>
        {model.restitution.accounts.map(a => `${a.name} : ${eur0(a.amount)}`).join(' · ')}
      </p>
      <p className="text-on-surface">
        Total à rendre : <span className="font-medium tabular-nums">{eur0(model.restitution.total)}</span>
      </p>
      {showsParentalInterest(model.restitution.parentalInterest) && (
        <p className="text-on-surface-variant">
          Les intérêts {year} vous restent, y compris les {eur0(model.restitution.parentalInterest)} produits par le
          capital de vos parents.
        </p>
      )}
    </div>
  ) : null;
};
