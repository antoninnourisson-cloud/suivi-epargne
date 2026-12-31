// Liste ou information lue ailleurs (Drive, serveur, stockage protégé) : trois états distincts, pour
// qu'une panne ne s'affiche jamais comme « il n'y a rien ».
import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> = { state: 'loading' } | { state: 'failed'; error: unknown } | { state: 'ready'; value: T };

/** Une lecture à la fois compte : la réponse d'une lecture remplacée par une autre est ignorée. */
const createReader = () => {
  let latest = 0;
  return {
    async read<T>(load: () => Promise<T>, show: (r: Loaded<T>) => void): Promise<Loaded<T>> {
      const mine = ++latest;
      let result: Loaded<T>;
      try {
        result = { state: 'ready', value: await load() };
      } catch (error) {
        result = { state: 'failed', error };
      }
      if (mine === latest) show(result);
      return result;
    },
    stop() {
      latest += 1;
    },
  };
};

/**
 * Lit au montage (si `enabled`), puis à la demande. `load` doit être stable. `reload` garde l'affichage
 * pendant la relecture (après une action) ; `retry` remontre l'attente (bouton « Réessayer »). Les deux
 * renvoient le résultat.
 */
export const useLoaded = <T>(load: () => Promise<T>, enabled = true) => {
  const [result, setResult] = useState<Loaded<T>>({ state: 'loading' });
  const [reader] = useState(createReader);
  const reload = useCallback(() => reader.read(load, setResult), [reader, load]);
  const retry = useCallback(() => {
    setResult({ state: 'loading' });
    return reload();
  }, [reload]);
  useEffect(() => {
    if (enabled) void reload();
    return () => reader.stop();
  }, [enabled, reload, reader]);
  return { result, reload, retry };
};
