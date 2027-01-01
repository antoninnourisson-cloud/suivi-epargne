// ================================================
// FILE: src/components/MovementSearch.tsx
// Recherche dans les mouvements de tous les comptes (lib/movementSearch), avec le sens et le
// solde net : Comptes › Mouvements. La loupe de l'en-tête cherche partout (search/SearchSheet).
// ================================================
import React, { memo, useDeferredValue, useMemo, useState } from 'react';
import { SavingsAccount } from '../types';
import { Search, X } from 'lucide-react';
import { formatSignedEUR, slashDay } from '../lib/format';
import { ownNet, searchMovements, type MovementDirection } from '../lib/movementSearch';
import { movementTone } from '../lib/movementTone';
import { Card, IconButton, ListItem, MoneyText, SegmentedButton } from './ui';

interface MovementSearchProps {
  accounts: SavingsAccount[];
}

const DIRECTIONS: { value: MovementDirection; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'IN', label: 'Entrées' },
  { value: 'OUT', label: 'Sorties' },
];

const MAX_RESULTS = 100;

const Results = memo(
  ({ accounts, query, direction }: MovementSearchProps & { query: string; direction: MovementDirection }) => {
    const results = useMemo(() => searchMovements(accounts, query, direction), [accounts, query, direction]);

    return results.length === 0 ? (
      <p role="status" className="text-sm text-on-surface-variant">
        Aucun mouvement ne correspond.
      </p>
    ) : (
      <>
        <p role="status" className="text-sm text-on-surface-variant">
          {results.length} mouvement{results.length > 1 ? 's' : ''} · solde net{' '}
          <b className="font-medium text-on-surface whitespace-nowrap">{formatSignedEUR(ownNet(results))}</b>
          {results.length > MAX_RESULTS && ` · ${MAX_RESULTS} premiers affichés`}
        </p>
        <ul className="divide-y divide-outline-variant max-h-96 overflow-y-auto" aria-label="Mouvements trouvés">
          {results.slice(0, MAX_RESULTS).map(({ account, m }) => (
            <ListItem
              key={`${account.id}-${m.id}`}
              headline={
                <>
                  {m.label}
                  {m.kind === 'valuation' && (
                    <span className="ml-1 text-xs font-normal text-on-surface-variant">(valorisation)</span>
                  )}
                </>
              }
              supporting={
                <>
                  <time dateTime={m.date}>{slashDay(m.date)}</time> · {account.name}
                </>
              }
              trailing={<MoneyText value={m.type === 'IN' ? m.amount : -m.amount} signed tone={movementTone(m)} />}
            />
          ))}
        </ul>
      </>
    );
  },
);

export const MovementSearch: React.FC<MovementSearchProps> = ({ accounts }) => {
  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<MovementDirection>('all');

  // La liste suit la frappe sans la retenir : chaque lettre s'affiche d'abord, les résultats juste après.
  const asked = useDeferredValue(query);

  return (
    <Card padding="sm" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {/* Barre de recherche Material 3 : pilule teintée, loupe à gauche, effacement à droite. */}
        <label className="flex-1 min-w-0 basis-56 h-14 flex items-center gap-2 pl-4 pr-1 rounded-full bg-surface-container-high focus-within:outline-2 focus-within:outline-primary">
          <Search className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
          <span className="sr-only">Rechercher un mouvement</span>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Libellé, montant, 09/2026…"
            // Contour de focus porté par la pilule (focus-within), pas un second cadre sur le champ :
            // le « ! » l'emporte sur la règle globale `html :focus-visible` (index.css), hors couche.
            className="flex-1 min-w-0 h-full bg-transparent outline-hidden focus-visible:outline-none! text-base text-on-surface placeholder:text-on-surface-variant [&::-webkit-search-cancel-button]:hidden"
          />
          {query && <IconButton icon={X} label="Effacer la recherche" onClick={() => setQuery('')} />}
        </label>
        {/* Le sens ne trie que des résultats : rien à choisir avant de chercher. */}
        {query.trim() && (
          <SegmentedButton
            label="Sens du mouvement"
            options={DIRECTIONS}
            value={direction}
            onChange={setDirection}
            className="w-full sm:w-auto [&>button]:whitespace-nowrap max-sm:[&>button]:flex-1 max-sm:[&>button]:h-12 max-sm:[&>button]:px-1 max-sm:[&>button]:gap-1"
          />
        )}
      </div>

      {asked.trim() && <Results accounts={accounts} query={asked} direction={direction} />}
    </Card>
  );
};
