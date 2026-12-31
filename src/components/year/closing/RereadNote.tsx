// Solde déjà relu à la banque depuis le 31 décembre : on le dit.
import React from 'react';
import { parseISODate } from '../../../lib/dates';
import { frenchDay } from '../../../lib/format';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';

/** Solde relu depuis le 31 décembre : on le dit dès que quelque chose est saisi pour ce compte. */
export const RereadNote: React.FC<{
  line: ClosingValueLine | undefined;
  shown: boolean;
  text: (day: string) => string;
}> = ({ line: l, shown, text }) =>
  shown && l?.reread ? (
    <p className="text-sm text-on-surface-variant" data-reread={l.accountId}>
      {text(frenchDay(parseISODate(l.reread.date)))}
    </p>
  ) : null;
