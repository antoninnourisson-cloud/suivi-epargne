// Réglages de la paie › Plaisir : le solde de départ du mois et son minimum.
import { Coins } from 'lucide-react';
import { NumberInput } from '../NumberInput';
import { formatEUR } from '../../lib/format';
import { leisureFloorOf } from '../../lib/payDistribution';
import { TextField } from '../ui';
import { Disclosure } from './Disclosure';

export const LeisureCard = ({
  leisureBudget,
  onChange,
}: {
  leisureBudget: number;
  onChange: (leisureBudget: number) => void;
}) => {
  const floor = leisureFloorOf(leisureBudget);

  return (
    <Disclosure
      appearance="plain"
      headingLevel={4}
      title="Plaisir"
      icon={Coins}
      summary={`${formatEUR(leisureBudget, 0)} au départ · minimum ${formatEUR(floor, 0)}`}
    >
      <TextField
        className="max-w-md"
        label="Solde de départ du mois"
        supporting={`Ce que vous voulez sur le compte courant juste après la paie. Ce qui reste du mois dernier est compté : la paie complète jusqu'à ce montant, le surplus va à l'épargne. Un mois court, il baisse d'abord, jamais sous les 2/3 (${formatEUR(floor, 0)}).`}
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            invalid={p.invalid}
            value={leisureBudget}
            onChange={onChange}
            min={0}
            suffix="€"
            className={`${p.className} tabular-nums`}
          />
        )}
      />
    </Disclosure>
  );
};
