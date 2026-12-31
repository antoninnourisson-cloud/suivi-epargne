// Le grand chiffre de l'Accueil : l'épargne nette, sa tendance, et ce qui est disponible.
import { type AvailabilitySegment, AvailabilityBar } from './AvailabilityBar';
import { useCountUp } from '../../hooks/useCountUp';
import { availabilitySlices } from '../../lib/home';
import { Card, StatTile, DeltaBadge, MoneyText, Sparkline } from '../ui';
import { formatEUR, slashDay } from '../../lib/format';
import { AlertTriangle } from 'lucide-react';
import type { HomeFigures } from './useHomeFigures';

// L'or (rôle « parents », même teinte que le tertiaire) est réservé à la part des parents dans
// toute l'app : la part « avec impôt » prend le vert secondaire, hachuré.
const SLICE_STYLE: Record<'available' | 'tax' | 'locked', Pick<AvailabilitySegment, 'color' | 'hatch'>> = {
  available: { color: 'bg-primary' },
  tax: { color: 'bg-secondary', hatch: 'light' },
  locked: { color: 'bg-outline', hatch: 'dense' },
};

/** Le montant qui monte, seul : ni la carte ni le reste de l'Accueil ne sont redessinés pendant qu'il défile. */
const CountUpAmount = ({ amount }: { amount: number }) => {
  const { value, counting } = useCountUp(amount);
  if (!counting) return formatEUR(amount, 0);
  return (
    <>
      <span aria-hidden="true">{formatEUR(value, 0)}</span>
      <span className="sr-only">{formatEUR(amount, 0)}</span>
    </>
  );
};

interface HeroCardProps {
  figures: HomeFigures;
  /** Une part appartient aux parents : la phrase le dit. */
  hasParentalCapital: boolean;
  /** Phrase du moment (lib/homeMoment). */
  moment?: string | null;
}

export const HeroCard = ({ figures, hasParentalCapital, moment }: HeroCardProps) => {
  const { mySavings, delta30, monthDelta, spark, availability, unlockCost } = figures;
  const segments: AvailabilitySegment[] = availabilitySlices(availability).map(s => ({ ...s, ...SLICE_STYLE[s.key] }));
  const showUnlockDetails =
    availability.taxLocked > 0 &&
    (unlockCost.extraTax >= 1 || unlockCost.closesPea || !!unlockCost.nextFree || unlockCost.unknown.length > 0);

  return (
    <Card variant="elevated" aria-label="Mon épargne nette">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <StatTile
          size="hero"
          label="Mon épargne nette"
          value={<CountUpAmount amount={mySavings} />}
          delta={<DeltaBadge value={delta30} period="sur 30 jours" />}
          hint={
            <>
              {/* Mode solo (après la restitution) : plus de mention des parents. */}
              {hasParentalCapital ? 'Votre part, hors capital de vos parents' : 'Le total de vos comptes'}
              {monthDelta !== null && (
                <>
                  {' '}
                  · <MoneyText value={monthDelta} signed decimals={0} tone="auto" className="font-medium" /> depuis le
                  début du mois
                </>
              )}
              {moment && <span className="block mt-1 text-sm font-medium text-on-surface">{moment}</span>}
            </>
          }
        />
        {spark.length >= 2 && (
          <div className="shrink-0 flex flex-col items-start sm:items-end gap-1">
            <Sparkline values={spark} width={200} height={56} className="max-w-full" />
            <p className="text-xs text-on-surface-variant">Tendance sur {spark.length} mois</p>
          </div>
        )}
      </div>
      <div className="mt-6 pt-5 border-t border-outline-variant">
        <AvailabilityBar segments={segments}>
          {showUnlockDetails && (
            <div className="mt-4 rounded-xl bg-surface-container p-3 text-sm text-on-surface-variant space-y-1">
              {unlockCost.extraTax >= 1 && (
                <p>
                  Tout retirer aujourd'hui :{' '}
                  <span className="font-medium text-on-surface tabular-nums">
                    ≈ {formatEUR(unlockCost.extraTax, 0)}
                  </span>{' '}
                  d'impôt en plus qu'après la maturité.
                </p>
              )}
              {unlockCost.closesPea && (
                <p className="flex items-center gap-1.5 text-error font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> Un retrait clôturerait votre PEA.
                </p>
              )}
              {unlockCost.nextFree && (
                <p>
                  Libre de surcoût le{' '}
                  <span className="font-medium text-on-surface tabular-nums">{slashDay(unlockCost.nextFree.date)}</span>{' '}
                  ({unlockCost.nextFree.name}).
                </p>
              )}
              {unlockCost.unknown.length > 0 && (
                <p>Versements à renseigner pour chiffrer : {unlockCost.unknown.join(', ')}.</p>
              )}
            </div>
          )}
        </AvailabilityBar>
      </div>
    </Card>
  );
};
