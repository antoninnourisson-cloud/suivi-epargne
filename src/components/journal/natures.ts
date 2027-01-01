// Ce que compte une ligne du journal, en un mot (liste) et en clair (détail). L'or (« parents ») ne parle
// que de l'argent des parents. Votre part n'a pas de pastille : c'est le cas de presque toutes les lignes.
import type { BadgeTone } from '../ui';
import type { EntryKind } from './journalEntries';

export const NATURE: Record<
  EntryKind,
  { label: string; tone: BadgeTone; detail: string } | { label?: undefined; detail: string }
> = {
  own: { detail: 'Votre épargne' },
  interest: { label: 'Intérêts', tone: 'neutral', detail: "Intérêts, hors de l'épargne" },
  parental: { label: 'Parents', tone: 'parents', detail: 'Part de vos parents' },
  valuation: { label: 'Valorisation', tone: 'outline', detail: 'Variation de valeur, sans argent versé ni retiré' },
  adjustment: { label: 'Hors épargne', tone: 'neutral', detail: "Dans le solde, mais pas dans l'épargne" },
  initial: { label: 'Solde initial', tone: 'neutral', detail: "Solde à l'ajout du compte" },
  rate: { label: 'Taux', tone: 'outline', detail: 'Changement de taux' },
  restitution: { label: 'Restitution', tone: 'parents', detail: 'Part de vos parents' },
};
