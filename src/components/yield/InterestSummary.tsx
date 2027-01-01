// Tête de « Rendement » : intérêts attendus sur l'année et part offerte par les parents.
import React from 'react';
import { listFr } from '../../lib/format';
import { Card, HeroCard, MoneyText, StatTile } from '../ui';
import { fmt } from './yieldText';
import type { YieldModel } from './useYieldModel';

type Props = Pick<
  YieldModel,
  | 'currentYear'
  | 'expected'
  | 'accruedTotal'
  | 'closedTotal'
  | 'taxedAtCredit'
  | 'beforeCharges'
  | 'totalAnnual'
  | 'showParental'
>;

export const InterestSummary: React.FC<Props> = ({
  currentYear,
  expected,
  accruedTotal,
  closedTotal,
  taxedAtCredit,
  beforeCharges,
  totalAnnual,
  showParental,
}) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
    <HeroCard
      regionLabel={`Intérêts attendus sur ${currentYear}`}
      label={`Intérêts attendus sur ${currentYear}`}
      value={<MoneyText value={expected.total} className="text-gain" />}
      hint={
        <>
          Dont {fmt(accruedTotal)} déjà acquis. Si vos soldes ne bougent plus, c'est ce qui sera crédité au 31 décembre
          (versé début janvier pour les livrets)
          {taxedAtCredit
            ? ", après l'impôt et les prélèvements sociaux que la banque ou l'assureur retient sur certains comptes"
            : ''}
          {beforeCharges.length > 0
            ? `. ${listFr(beforeCharges)} : avant prélèvements sociaux, sa part en fonds euros n'est pas notée dans sa fiche`
            : ''}
          {showParental ? ', capital parental inclus' : ''}
          {closedTotal >= 0.005 ? `, et ${fmt(closedTotal)} sur des comptes supprimés depuis` : ''}. Rythme actuel : ≈{' '}
          {fmt(totalAnnual)}/an.
        </>
      }
    />
    {showParental && (
      <Card>
        <StatTile
          label="Dont offerts par vos parents"
          value={<MoneyText value={expected.parental} className="text-parents" />}
          hint={
            <>
              Intérêts attendus sur {currentYear} grâce à leur capital, qu'ils vous offrent en fin d'année. Le reste (
              {fmt(expected.own)}) vient de votre part propre.
            </>
          }
        />
      </Card>
    )}
  </div>
);
