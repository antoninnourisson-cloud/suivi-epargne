// Réglages de la paie › Épargne projets.
import { Target } from 'lucide-react';
import { NumberInput } from '../NumberInput';
import { formatEUR } from '../../lib/format';
import { TextField } from '../ui';
import { Disclosure } from './Disclosure';

export const ProjectSavingsCard = ({
  projectSavings,
  onChange,
}: {
  projectSavings: number;
  onChange: (projectSavings: number) => void;
}) => {
  return (
    <Disclosure
      appearance="plain"
      headingLevel={4}
      title="Épargne projets"
      icon={Target}
      summary={`${formatEUR(projectSavings, 0)} par mois`}
    >
      <TextField
        className="max-w-md"
        label="Épargne projets"
        supporting="Argent qui part vers un compte hors de Pécule : il ne compte pas comme épargne. Pour suivre un projet, placez-le plutôt sur un compte de Pécule avec une étiquette (voyage, apport…) : « Mes comptes » en affiche le total."
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            invalid={p.invalid}
            value={projectSavings}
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
