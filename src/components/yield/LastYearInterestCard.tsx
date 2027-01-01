// Intérêts de l'année passée, compte par compte (premier trimestre).
import React from 'react';
import { Card, MoneyText, SameDecimals } from '../ui';
import type { LastYearRow } from './interestModel';

export const LastYearInterestCard: React.FC<{ lastYear: number; rows: LastYearRow[]; total: number }> = ({
  lastYear,
  rows,
  total,
}) => (
  <Card title={`Intérêts de ${lastYear}`}>
    <SameDecimals amounts={[...rows.map(r => r.amount), total]}>
      <ul aria-label={`Intérêts de ${lastYear} par compte`} className="divide-y divide-outline-variant">
        {rows.map(r => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 text-on-surface">
              <span className="block break-words">{r.name}</span>
              {r.note && <span className="block text-xs text-on-surface-variant">{r.note}</span>}
            </span>
            <MoneyText value={r.amount} className="font-medium" />
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 pt-3 text-sm font-medium text-on-surface">
          <span>Total</span>
          <MoneyText value={total} className="text-gain" />
        </li>
      </ul>
    </SameDecimals>
    <p className="mt-3 text-xs text-on-surface-variant">
      Le montant que vous notez à la clôture de l'année (Analyses › Évolution) ; sinon, un calcul d'après vos soldes et
      les taux de {lastYear}.
    </p>
  </Card>
);
