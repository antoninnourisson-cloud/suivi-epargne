// Ouvrir « Votre année » depuis ailleurs (clôture de l'année, notification de janvier app ouverte) : la
// demande attend en mémoire que la carte (écran chargé à la demande) soit montée, ou lui parvient tout de
// suite si elle est affichée. Jamais par l'adresse : fermer une fenêtre revient à l'entrée d'historique
// d'avant, et y perdrait l'année. Seul un lien extérieur (`?view=history&year=2026`) passe par l'adresse.
import { ignore } from '../../lib/ignore';

export const OPEN_YEAR_EVENT = 'pecule:open-year';

let pending: number | null = null;

/** Demande l'ouverture de cette année (puis afficher Analyses › Évolution). */
export const requestYearReview = (year: number) => {
  pending = year;
  window.dispatchEvent(new CustomEvent<number>(OPEN_YEAR_EVENT, { detail: year }));
};

const urlYear = (): number | null => {
  try {
    const raw = new URLSearchParams(window.location.search).get('year');
    return raw && /^\d{4}$/.test(raw) ? Number(raw) : null;
  } catch (e) {
    return ignore('adresse illisible : année par défaut', null)(e);
  }
};

/** Année demandée (dans l'app, sinon `?year=` de l'adresse), sans la consommer. */
export const peekRequestedYear = (): number | null => pending ?? urlYear();

/** La demande a été servie : on l'oublie, et un rechargement ne rouvre pas la feuille. */
export const clearRequestedYear = () => {
  pending = null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('year')) return;
  params.delete('year');
  const rest = params.toString();
  window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : ''));
};
