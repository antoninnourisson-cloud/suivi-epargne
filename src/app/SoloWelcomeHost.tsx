// Affiche une fois la page « Cette épargne est entièrement la vôtre » (SoloWelcome), à la première
// ouverture qui suit la restitution. Décidé à l'affichage des données, puis plus jamais.
import { useState } from 'react';
import type { ParentalRestitution, SavingsAccount } from '../types';
import { localTodayISO } from '../lib/dates';
import { markSoloWelcomeSeen, soloWelcomePending } from '../components/soloWelcomeGate';
import { Lazy, SoloWelcome } from './screens';

export const SoloWelcomeHost: React.FC<{ restitution?: ParentalRestitution; accounts: SavingsAccount[] }> = ({
  restitution,
  accounts,
}) => {
  const [show, setShow] = useState(() => soloWelcomePending(restitution, accounts, localTodayISO()));
  const done = restitution?.done;
  if (!show || !done) return null;
  return (
    <Lazy>
      <SoloWelcome
        done={done}
        accounts={accounts}
        onClose={() => {
          markSoloWelcomeSeen(done.date);
          setShow(false);
        }}
      />
    </Lazy>
  );
};
