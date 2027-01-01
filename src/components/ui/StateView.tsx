// Ce qui est lu ailleurs (Drive, serveur, stockage protégé) et s'affiche ici : quatre rendus distincts,
// attente, erreur avec « Réessayer », vide, contenu. Une panne ne se lit jamais « il n'y a rien ».
import React, { useRef } from 'react';
import type { Loaded } from '../../hooks/useLoaded';
import { LoadFailure } from './LoadFailure';

interface StateViewProps<T> {
  of: Loaded<T>;
  onRetry: () => unknown;
  /** Ce qui n'a pas pu être lu, et ce qui reste vrai. */
  failed: React.ReactNode | ((error: unknown) => React.ReactNode);
  /** Une phrase, ou un `EmptyState` quand la liste est tout l'écran. Absent : le contenu dit lui-même qu'il est vide. */
  empty?: React.ReactNode;
  /** Par défaut : une liste sans élément. */
  isEmpty?: (value: T) => boolean;
  /** Lignes grises de l'attente : autant qu'on en attend d'habitude, pour que la page ne saute pas. */
  rows?: number;
  children: (value: T) => React.ReactNode;
}

const noItem = (value: unknown) => Array.isArray(value) && value.length === 0;

export const StateView = <T,>({
  of,
  onRetry,
  failed,
  empty,
  isEmpty = noItem,
  rows = 2,
  children,
}: StateViewProps<T>) => {
  const box = useRef<HTMLDivElement>(null);
  const content = () => {
    if (of.state === 'loading')
      return (
        <div role="status" aria-busy="true" aria-label="Chargement" className="mt-3 space-y-3 animate-pulse">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="h-10 rounded-xl bg-surface-container-high" />
          ))}
        </div>
      );
    if (of.state === 'failed')
      return (
        <LoadFailure
          onRetry={() => {
            // « Réessayer » disparaît avec l'erreur : sans cela, le clavier repartirait du haut de la page.
            box.current?.focus();
            return onRetry();
          }}
        >
          {typeof failed === 'function' ? failed(of.error) : failed}
        </LoadFailure>
      );
    if (empty !== undefined && isEmpty(of.value))
      return typeof empty === 'string' ? <p className="mt-3 text-sm text-on-surface-variant">{empty}</p> : empty;
    return children(of.value);
  };
  return (
    <div ref={box} tabIndex={-1} className="outline-none" data-state={of.state}>
      {content()}
    </div>
  );
};
