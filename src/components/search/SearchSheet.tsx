// Loupe de l'en-tête : un mot ouvre directement le bon écran, le bon réglage, un compte ou un
// mouvement (lib/searchIndex, lib/movementSearch). Rien n'est envoyé : tout se cherche ici.
import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, Wallet, X } from 'lucide-react';
import type { SavingsAccount } from '../../types';
import { frenchDay } from '../../lib/format';
import { parseISODate } from '../../lib/dates';
import { normalizeSearch, searchMovements } from '../../lib/movementSearch';
import { movementTone } from '../../lib/movementTone';
import { SEARCH_ENTRIES, searchEntries, type SearchTarget } from '../../lib/searchIndex';
import { Modal } from '../Modal';
import { IconButton, MoneyText } from '../ui';

interface SearchSheetProps {
  accounts: SavingsAccount[];
  hasParental: boolean;
  onClose: () => void;
  onGo: (target: SearchTarget) => void;
  onOpenAccount: (account: SavingsAccount) => void;
}
const MAX_MOVEMENTS = 20;
/** Avant de taper : ce qui se cherche le plus. */
const SUGGESTED = [
  "J'ai reçu ma paie",
  'Actualiser les soldes',
  'Abonnements',
  'Notifications',
  "Verrou de l'appareil",
  'Affichage',
];

const Row: React.FC<{
  icon?: React.ReactNode;
  title: React.ReactNode;
  detail: React.ReactNode;
  trailing?: React.ReactNode;
  onClick: () => void;
}> = ({ icon, title, detail, trailing, onClick }) => (
  <li>
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-14 px-2 py-2 flex items-center gap-3 rounded-xl text-left hover:bg-on-surface/8"
    >
      {icon}
      <span className="flex-1 min-w-0">
        <span className="block text-base text-on-surface break-words">{title}</span>
        <span className="block text-sm text-on-surface-variant">{detail}</span>
      </span>
      {trailing}
    </button>
  </li>
);
const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section aria-label={title}>
    <h3 className="px-2 pt-3 pb-1 text-sm font-medium text-on-surface-variant">{title}</h3>
    <ul>{children}</ul>
  </section>
);
const go = <ArrowRight className="w-5 h-5 shrink-0 text-on-surface-variant" aria-hidden="true" />;

export const SearchSheet: React.FC<SearchSheetProps> = ({ accounts, hasParental, onClose, onGo, onOpenAccount }) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // Les résultats suivent la frappe sans la retenir, même avec des milliers de mouvements.
  const asked = useDeferredValue(query);
  const text = normalizeSearch(asked);
  const entries = useMemo(
    () => (text ? searchEntries(asked, hasParental) : SEARCH_ENTRIES.filter(e => SUGGESTED.includes(e.label))),
    [asked, text, hasParental],
  );
  const foundAccounts = useMemo(
    () =>
      text
        ? accounts.filter(a => normalizeSearch(`${a.name} ${a.institution} ${(a.tags ?? []).join(' ')}`).includes(text))
        : [],
    [accounts, text],
  );
  const movements = useMemo(() => searchMovements(accounts, asked), [accounts, asked]);
  const count = entries.length + foundAccounts.length + movements.length;

  return (
    <Modal open onClose={onClose} label="Rechercher" variant="page" className="max-w-xl p-4" initialFocusRef={inputRef}>
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 px-4 py-4 bg-surface-container-high flex items-center gap-1">
        <label className="flex-1 min-w-0 h-14 flex items-center gap-2 pl-4 pr-1 rounded-full bg-surface-container-lowest focus-within:outline-2 focus-within:outline-primary">
          <Search className="w-5 h-5 text-on-surface-variant shrink-0" aria-hidden="true" />
          <span className="sr-only">Rechercher dans Pécule</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Écran, réglage, compte, montant…"
            enterKeyHint="search"
            autoComplete="off"
            className="flex-1 min-w-0 h-full bg-transparent outline-hidden focus-visible:outline-none! text-base text-on-surface placeholder:text-on-surface-variant [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <IconButton
              icon={X}
              label="Effacer"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            />
          )}
        </label>
        <button
          type="button"
          onClick={onClose}
          className="h-12 px-3 rounded-full text-sm font-medium text-primary hover:bg-primary/8"
        >
          Fermer
        </button>
      </div>
      <p role="status" className="sr-only">
        {text ? `${count} résultat${count > 1 ? 's' : ''}` : ''}
      </p>
      {text && count === 0 && (
        <p className="px-2 py-6 text-sm text-on-surface-variant">
          Rien ne correspond. Essayez un autre mot, un montant (« 250 ») ou un mois (« 09/2026 »).
        </p>
      )}
      {entries.length > 0 && (
        <Group title={text ? "Dans l'app" : 'Raccourcis'}>
          {entries.slice(0, 8).map(e => (
            <Row key={e.label} title={e.label} detail={e.where} trailing={go} onClick={() => onGo(e.target)} />
          ))}
        </Group>
      )}
      {foundAccounts.length > 0 && (
        <Group title="Comptes">
          {foundAccounts.map(a => (
            <Row
              key={a.id}
              icon={<Wallet className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />}
              title={a.name}
              detail={a.institution}
              trailing={<MoneyText value={a.ownedAmount} className="text-sm font-medium" />}
              onClick={() => onOpenAccount(a)}
            />
          ))}
        </Group>
      )}
      {movements.length > 0 && (
        <Group
          title={
            movements.length > MAX_MOVEMENTS
              ? `Mouvements (${MAX_MOVEMENTS} plus récents sur ${movements.length})`
              : 'Mouvements'
          }
        >
          {movements.slice(0, MAX_MOVEMENTS).map(({ account, m }) => (
            <Row
              key={`${account.id}-${m.id}`}
              title={m.label}
              detail={`${frenchDay(parseISODate(m.date))} ${m.date.slice(0, 4)} · ${account.name}`}
              trailing={
                <MoneyText
                  value={m.type === 'IN' ? m.amount : -m.amount}
                  signed
                  tone={movementTone(m)}
                  className="text-sm font-medium"
                />
              }
              onClick={() => onOpenAccount(account)}
            />
          ))}
        </Group>
      )}
    </Modal>
  );
};
