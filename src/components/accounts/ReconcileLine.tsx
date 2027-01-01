// Fiche d'un compte : ses mouvements expliquent-ils le solde lu à la banque ? « Expliqué au centime », ou
// l'écart le plus récent et d'où il peut venir, une question à la fois (lib/reconcile).
import React, { useRef } from 'react';
import { CheckCheck, Scale } from 'lucide-react';
import type { SavingsAccount } from '../../types';
import { clockDate } from '../../lib/clock';
import type { CommandResult, CommandState } from '../../lib/commands';
import { explainGaps } from '../../lib/commands/reconcile';
import { formatISODay } from '../../lib/dates';
import { tracksDeposits } from '../../lib/finance';
import { formatEUR, longDay } from '../../lib/format';
import { explanationsFor, reconcile, type Explanation, type Unexplained } from '../../lib/reconcile';
import { Button, Notice } from '../ui';

const answerLabel = (answer: Explanation, gap: Unexplained): string =>
  answer === 'interest'
    ? 'Des intérêts'
    : answer === 'correction'
      ? 'Une correction'
      : gap.amount > 0
        ? 'Un versement oublié'
        : 'Un retrait oublié';

const whatHappened = (gap: Unexplained): string => {
  const more = gap.amount > 0 ? 'de plus' : 'de moins';
  return gap.from === 'reading' && gap.date
    ? `Le ${longDay(gap.date)}, la banque affichait ${formatEUR(Math.abs(gap.amount), 2)} ${more} que vos mouvements. D’où vient cet écart ? Sans réponse, il compte comme un ${gap.amount > 0 ? 'versement' : 'retrait'}.`
    : `Le solde a ${formatEUR(Math.abs(gap.amount), 2)} ${more} que l’historique${gap.part === 'parental' ? ' de la part des parents' : ''}. D’où vient cet écart ? Votre réponse ne change pas le solde.`;
};

export const ReconcileLine: React.FC<{
  account: SavingsAccount;
  onExplain: (explain: (state: CommandState) => CommandResult) => boolean;
}> = ({ account, onExplain }) => {
  const box = useRef<HTMLDivElement>(null);
  const today = formatISODay(clockDate());
  const state = reconcile(account, today);
  if (!state) return null;
  const [gap, ...others] = state.gaps;
  const readings = state.gaps.filter(g => g.from === 'reading');
  const explain = (keys: string[], answer: Explanation) => {
    // Le bouton touché disparaît avec la question : la lecture reprend ici, sur ce qui la remplace.
    if (onExplain(s => explainGaps(s, { accountId: account.id, keys, answer, today }))) box.current?.focus();
  };
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      {!gap ? (
        <p className="flex items-center gap-1 text-xs text-on-surface-variant">
          <CheckCheck className="w-3.5 h-3.5 shrink-0 text-primary" aria-hidden="true" />
          Expliqué au centime jusqu’au {longDay(state.until ?? today)}
        </p>
      ) : (
        <Notice
          icon={Scale}
          title={`${formatEUR(Math.abs(gap.amount), 2)} sans explication`}
          action={
            <>
              {explanationsFor(gap, tracksDeposits(account.type)).map(answer => (
                <Button key={answer} variant="tonal" onClick={() => explain([gap.key], answer)}>
                  {answerLabel(answer, gap)}
                </Button>
              ))}
              {gap.from === 'reading' && readings.length > 1 && (
                <Button
                  variant="text"
                  onClick={() =>
                    explain(
                      readings.map(g => g.key),
                      'forgotten',
                    )
                  }
                >
                  Tous des versements ou retraits ({readings.length})
                </Button>
              )}
            </>
          }
        >
          {whatHappened(gap)}
          {others.length > 0 &&
            ` Il y a ${others.length} autre${others.length > 1 ? 's' : ''} écart${others.length > 1 ? 's' : ''} après celui-ci.`}
        </Notice>
      )}
    </div>
  );
};
