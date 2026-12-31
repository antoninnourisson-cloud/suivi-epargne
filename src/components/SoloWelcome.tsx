// « Cette épargne est entièrement la vôtre » : une page à lire, une fois, après la restitution du
// capital des parents. Rien à saisir ni à décider ici (l'enregistrement est dans Comptes › Parents).
import React from 'react';
import { Sprout } from 'lucide-react';
import type { ParentalRestitution, SavingsAccount } from '../types';
import { round2 } from '../lib/money';
import { frenchDay } from '../lib/format';
import { parseISODate } from '../lib/dates';
import { Modal } from './Modal';
import { Button, MoneyText, StatTile } from './ui';

interface Props {
  done: NonNullable<ParentalRestitution['done']>;
  accounts: SavingsAccount[];
  onClose: () => void;
}

export const SoloWelcome: React.FC<Props> = ({ done, accounts, onClose }) => {
  const returned = round2(done.accounts.reduce((s, a) => s + a.amount, 0));
  const total = round2(accounts.reduce((s, a) => s + a.totalAmount, 0));
  const offered = done.interestsOffered.filter(i => i.amount >= 0.005).sort((a, b) => a.year - b.year);
  return (
    <Modal
      open
      onClose={onClose}
      label="Cette épargne est entièrement la vôtre"
      variant="sheet"
      className="max-w-md p-6"
    >
      <Sprout className="w-8 h-8 text-primary" aria-hidden="true" />
      <h2 className="mt-3 text-[28px] leading-9 font-normal text-on-surface">Cette épargne est entièrement la vôtre</h2>
      <div className="mt-5 rounded-2xl bg-secondary-container p-5">
        <StatTile size="hero" label="Votre épargne aujourd'hui" value={<MoneyText value={total} decimals={0} />} />
      </div>
      <div className="mt-5 space-y-3 text-sm text-on-surface-variant">
        <p>
          Le {frenchDay(parseISODate(done.date))},{' '}
          {done.kept ? (
            <>
              vos parents vous ont laissé <MoneyText value={returned} className="font-medium text-on-surface" />.
            </>
          ) : (
            <>
              vous avez rendu <MoneyText value={returned} className="font-medium text-on-surface" /> à vos parents.
            </>
          )}
          {offered.length > 0 && (
            <>
              {' '}
              Les intérêts de leur capital en {offered.map(i => i.year).join(' et ')},{' '}
              <MoneyText
                value={round2(offered.reduce((s, i) => s + i.amount, 0))}
                className="font-medium text-on-surface"
              />
              , vous restent.
            </>
          )}
        </p>
        <p>
          À partir de maintenant, chaque montant affiché dans Pécule est à vous : plus de part à mettre de côté pour eux
          {done.kept ? '' : ', et leur place sur vos livrets est libre'}.
        </p>
      </div>
      <Button className="mt-6 w-full max-sm:h-12" onClick={onClose}>
        C'est parti
      </Button>
    </Modal>
  );
};
