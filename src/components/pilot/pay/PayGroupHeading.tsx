// Titre d'un groupe de la répartition : pastille de la barre, nom, total et note.
import React from 'react';
import type { PayBarKey } from '../../../lib/pilotView';
import { MoneyText } from '../../ui';
import { PartSwatch } from '../PayBar';

export const PayGroupHeading: React.FC<{
  ids: string;
  part: PayBarKey;
  label: string;
  amount: number;
  note?: string;
}> = ({ ids, part, label, amount, note }) => (
  <div className="mt-6 border-b border-outline-variant pb-2">
    <h3
      id={`${ids}-g-${part}`}
      className="flex items-baseline justify-between gap-3 text-sm font-medium text-on-surface"
    >
      <span className="flex items-center gap-2 min-w-0">
        <PartSwatch part={part} />
        {label}
      </span>
      <MoneyText value={amount} />
    </h3>
    {note && <p className="mt-0.5 ml-5 text-xs text-on-surface-variant">{note}</p>}
  </div>
);
