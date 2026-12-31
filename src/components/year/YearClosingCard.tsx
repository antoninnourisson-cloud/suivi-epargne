// « Clôture de l'année » (Historique) : où en est la clôture de l'année écoulée (étapes faites,
// année clôturée), et le bouton qui ouvre la feuille de clôture (year/YearClosingSheet), où
// l'on saisit et coche tout. En décembre, elle annonce la clôture qui vient. Aucun calcul ici :
// lib/yearClosing.
import { useTodayDate } from '../../hooks/useToday';
import React, { useMemo } from 'react';
import { CalendarCheck } from 'lucide-react';
import type { GlobalAppData } from '../../types';
import {
  buildYearClosing,
  closingApplies,
  closingProgress,
  closingYearOf,
  upcomingClosing,
} from '../../lib/yearClosing';
import { Button } from '../ui';

interface YearClosingCardProps {
  /** Données complètes (comptes, dons, restitution, réglages). */
  data: GlobalAppData;
  /** Ouvre la feuille de clôture. */
  onOpen: () => void;
  /** Date du jour (tests). */
  now?: Date;
}

const CARD =
  'rounded-2xl p-5 sm:p-6 bg-surface-container-lowest dark:bg-surface-container-low border border-outline-variant text-on-surface';

export const YearClosingCard: React.FC<YearClosingCardProps> = ({ data, onOpen, now: nowProp }) => {
  const today = useTodayDate();
  const now = nowProp ?? today;
  const year = closingYearOf(now);
  const closing = useMemo(() => buildYearClosing(data, year, now), [data, year, now]);

  const applies = closingApplies(data, year);
  const upcoming = upcomingClosing(data, now);

  if (upcoming !== null)
    return (
      <section id="year-closing" aria-labelledby="year-closing-title" className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="year-closing-title" className="text-base font-medium flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" /> Clôture de l'année{' '}
              {upcoming}
            </h3>
            <p className="mt-1 text-sm text-on-surface-variant">
              Elle s'ouvre le 1er janvier, une fois l'année finie. Rien à saisir d'ici là.
            </p>
          </div>
          {applies && (
            <Button variant="text" className="max-sm:h-12" onClick={onOpen}>
              Revoir {year}
            </Button>
          )}
        </div>
      </section>
    );

  // Rien à clôturer (aucun compte suivi l'an dernier : tout premier usage) : pas de carte.
  if (!applies) return null;

  // Comme dans la feuille : l'étape « Clôturer » est comptée.
  const { done, total } = closingProgress(closing);
  const summary = closing.closedOn
    ? 'Année clôturée : plus de rappel de clôture.'
    : `${done} étape${done > 1 ? 's' : ''} sur ${total} faite${done > 1 ? 's' : ''}`;

  return (
    <section id="year-closing" aria-labelledby="year-closing-title" className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="year-closing-title" className="text-base font-medium flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" /> Clôture de l'année {year}
          </h3>
          <p className="mt-1 text-sm text-on-surface-variant" aria-live="polite">
            {summary}
          </p>
        </div>
        <Button variant={closing.closedOn ? 'text' : 'tonal'} className="max-sm:h-12" onClick={onOpen}>
          {closing.closedOn ? 'Voir la clôture' : 'Ouvrir la clôture'}
        </Button>
      </div>
      {!closing.closedOn && total > 0 && (
        <div className="mt-3 h-1.5 rounded-full bg-surface-container-highest overflow-hidden" aria-hidden="true">
          <div className="h-full bg-primary rounded-full" style={{ width: `${Math.round((done / total) * 100)}%` }} />
        </div>
      )}
    </section>
  );
};
