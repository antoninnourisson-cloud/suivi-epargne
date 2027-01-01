// Tête de « Rendement » : intérêts attendus sur l'année et part offerte par les parents.
import React from 'react';
import { listFr } from '../../lib/format';
import { Disclosure } from '../pilot/Disclosure';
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
  <div className="@container">
    <div className="grid grid-cols-1 @lg:grid-cols-2 gap-4">
      <HeroCard
        regionLabel={`Intérêts attendus sur ${currentYear}`}
        label={`Intérêts attendus sur ${currentYear}`}
        value={<MoneyText value={expected.total} className="text-gain" />}
        hint={<>Dont {fmt(accruedTotal)} déjà acquis ; le reste, si vos soldes ne bougent plus.</>}
      >
        <Disclosure title="Comment c'est calculé" appearance="inline" headingLevel={4}>
          <div className="space-y-2 text-sm text-on-surface-variant">
            <p>
              C'est ce qui sera crédité au 31 décembre (versé début janvier pour les livrets)
              {taxedAtCredit
                ? ", après l'impôt et les prélèvements sociaux que la banque ou l'assureur retient sur certains comptes"
                : ''}
              {showParental ? ', capital de vos parents compris' : ''}
              {closedTotal >= 0.005 ? `, et ${fmt(closedTotal)} sur des comptes supprimés depuis` : ''}.
            </p>
            {beforeCharges.length > 0 && (
              <p>
                {listFr(beforeCharges)} : avant prélèvements sociaux, sa part en fonds euros n'est pas notée dans sa
                fiche.
              </p>
            )}
            <p>Sur une année entière, à vos soldes et taux d'aujourd'hui : {fmt(totalAnnual)}.</p>
          </div>
        </Disclosure>
      </HeroCard>
      {showParental && (
        <Card>
          <StatTile
            label="Dont offerts par vos parents"
            value={<MoneyText value={expected.parental} className="text-parents" />}
            hint={<>Gagnés grâce à leur capital. Le reste, {fmt(expected.own)}, vient de votre part.</>}
          />
        </Card>
      )}
    </div>
  </div>
);
