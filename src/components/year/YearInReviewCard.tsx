// Entrée « Votre année <Y> » de l'Historique : le chiffre d'ouverture du récapitulatif
// annuel et un bouton qui ouvre la feuille des pages. Lien direct possible depuis la
// notification de début janvier (`?view=history&year=2026`).
import { useTodayDate } from '../../hooks/useToday';
import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { GlobalAppData } from '../../types';
import { buildYearInReview, defaultReviewYear, yearsWithData } from '../../lib/yearReview';
import { shareLines } from '../../lib/yearShare';
import { Badge, Button, HeroCard, Section } from '../ui';
import { YearInReviewSheet } from './YearInReviewSheet';
import { YearShareSheet } from './YearShareSheet';
import { YearStory } from './YearStory';
import { ignore } from '../../lib/ignore';
import { isPhoneWidth } from '../../lib/viewport';

/** Année demandée par un lien direct (`?year=2026`), à ouvrir une seule fois. */
const readLinkedYear = (): number | null => {
  try {
    const raw = new URLSearchParams(window.location.search).get('year');
    const y = raw && /^\d{4}$/.test(raw) ? Number(raw) : null;
    return y;
  } catch (e) {
    return ignore('adresse illisible : année par défaut', null)(e);
  }
};

export const YearInReviewCard: React.FC<{ data: GlobalAppData }> = ({ data }) => {
  const today = useTodayDate();
  const years = useMemo(() => yearsWithData(data, today), [data, today]);
  const [linked] = useState(readLinkedYear);
  const [year, setYear] = useState(() =>
    linked !== null && linked <= today.getFullYear() ? linked : defaultReviewYear(years, today),
  );
  const [view, setView] = useState<'review' | 'share' | null>(() =>
    linked !== null && linked <= today.getFullYear() ? 'review' : null,
  );
  const story = useMemo(() => buildYearInReview(data, year, today), [data, year, today]);
  const options = years.includes(year) ? years : [...years, year].sort((a, b) => b - a);

  // Notification cliquée alors qu'Historique est déjà affiché (voir App).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const y = (e as CustomEvent<number>).detail;
      if (!Number.isInteger(y) || y > today.getFullYear()) return;
      setYear(y);
      setView('review');
      const params = new URLSearchParams(window.location.search);
      params.delete('year');
      const rest = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : ''));
    };
    window.addEventListener('pecule:open-year', onOpen);
    return () => window.removeEventListener('pecule:open-year', onOpen);
  }, [today]);

  // Lien consommé : retiré de l'adresse pour qu'un rechargement ne rouvre pas la feuille. Effet de
  // mise en page (avant les effets ordinaires) : la feuille, qui pose ensuite son entrée d'historique
  // pour le geste Retour, n'y recopie pas `year`. Jamais pendant le rendu : un rendu abandonné
  // (chargement à la demande) relirait l'adresse déjà nettoyée.
  useLayoutEffect(() => {
    if (linked === null) return;
    const params = new URLSearchParams(window.location.search);
    params.delete('year');
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : ''));
  }, [linked]);

  const shareable = shareLines(story).length > 0;
  // Une seule histoire, une seule entrée : plein écran sur téléphone, feuille ailleurs. Une année encore
  // vide n'a pas de pages à feuilleter.
  const fullScreen = !story.empty && isPhoneWidth();
  const close = () => setView(null);
  const share = shareable ? () => setView('share') : undefined;
  return (
    <Section
      title={
        // flex-wrap : à 320 px, la pastille « année en cours » passe dessous au lieu de couper
        // « Votre année 2026 » sur trois lignes.
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="whitespace-nowrap">Votre année {year}</span>
          {!story.complete && <Badge className="whitespace-nowrap">année en cours</Badge>}
        </span>
      }
      action={
        options.length > 1 && (
          <select
            value={year}
            onChange={e => setYear(Number(e.target.value))}
            aria-label="Année du récapitulatif"
            className="h-12 sm:h-10 px-3 rounded-xs bg-surface-container-lowest text-on-surface border border-outline text-sm font-medium"
          >
            {options.map(y => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )
      }
    >
      <HeroCard
        className="mt-2"
        regionLabel={`Le chiffre de ${year}`}
        label={story.headline.label}
        value={story.headline.value}
        hint={story.empty ? 'Votre année se racontera au fil des mois.' : story.headline.text}
      >
        <Button variant="tonal" className="mt-4" onClick={() => setView('review')} aria-haspopup="dialog">
          Voir votre année {year}
        </Button>
      </HeroCard>
      <YearInReviewSheet open={view === 'review' && !fullScreen} onClose={close} story={story} onShare={share} />
      <YearStory open={view === 'review' && fullScreen} story={story} onClose={close} onShare={share} />
      <YearShareSheet open={view === 'share'} story={story} onClose={close} />
    </Section>
  );
};
