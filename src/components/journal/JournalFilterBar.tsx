// Recherche et filtres du journal : un seul champ, le type en puces, le compte et la période côte à côte.
// Tout se cumule.
import React from 'react';
import { localTodayISO, shiftMonth } from '../../lib/dates';
import type { SavingsAccount } from '../../types';
import { Chip, SearchField, TextField } from '../ui';
import type { JournalFilters, JournalType } from './journalEntries';

const TYPES: { value: JournalType; label: string }[] = [
  { value: 'all', label: 'Tout' },
  { value: 'in', label: 'Entrées' },
  { value: 'out', label: 'Sorties' },
  { value: 'own', label: 'Votre part' },
  { value: 'parental', label: 'Parents' },
  { value: 'valuation', label: 'Valorisation' },
  { value: 'rates', label: 'Taux' },
];

interface JournalFilterBarProps {
  searchId: string;
  filters: JournalFilters;
  onChange: (next: JournalFilters) => void;
  accounts: SavingsAccount[];
  /** Années présentes dans le journal. */
  years: string[];
  withParents: boolean;
}

export const JournalFilterBar: React.FC<JournalFilterBarProps> = ({
  searchId,
  filters,
  onChange,
  accounts,
  years,
  withParents,
}) => {
  const set = (patch: Partial<JournalFilters>) => onChange({ ...filters, ...patch });
  const month = localTodayISO().slice(0, 7);
  return (
    <search className="block space-y-3">
      <SearchField
        id={searchId}
        label="Rechercher un mouvement"
        value={filters.query}
        onChange={query => set({ query })}
        placeholder="Libellé, montant, 09/2026…"
      />
      <div role="group" aria-label="Filtrer par type" className="flex flex-wrap gap-2">
        {TYPES.filter(t => withParents || t.value !== 'parental').map(t => (
          <Chip key={t.value} selected={filters.type === t.value} onClick={() => set({ type: t.value })}>
            {t.label}
          </Chip>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-xl">
        <TextField
          label="Compte"
          render={p => (
            <select
              id={p.id}
              className={p.className}
              value={filters.accountId}
              onChange={e => set({ accountId: e.target.value })}
            >
              <option value="">Tous</option>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        />
        <TextField
          label="Période"
          render={p => (
            <select
              id={p.id}
              className={p.className}
              value={filters.period}
              onChange={e => set({ period: e.target.value })}
            >
              <option value="">Toutes</option>
              <option value={month}>Ce mois-ci</option>
              <option value={shiftMonth(month, -1)}>Le mois dernier</option>
              {years.map(y => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        />
      </div>
    </search>
  );
};
