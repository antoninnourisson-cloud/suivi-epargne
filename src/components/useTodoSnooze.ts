// Reports « Plus tard » de la liste « À faire », gardés sur l'appareil (clé de la tâche → fin).
import { clockMs } from '../lib/clock';
import { useCallback, useState } from 'react';
import { lsGetJSON, lsSetJSON } from '../lib/storage';
import { pruneSnoozed, storageKey } from '../lib/storageKeys';

const SNOOZE_KEY = storageKey('todoSnoozed');
const readSnoozed = (): Record<string, number> =>
  lsGetJSON<Record<string, number>>(
    SNOOZE_KEY,
    {},
    (v): v is Record<string, number> => !!v && typeof v === 'object' && !Array.isArray(v),
  );

export interface TodoSnooze {
  isSnoozed: (key: string) => boolean;
  snooze: (key: string, until: number) => void;
  /** « Annuler » : la tâche revient tout de suite. */
  wake: (key: string) => void;
}

export const useTodoSnooze = (): TodoSnooze => {
  const [snoozed, setSnoozed] = useState(readSnoozed);
  return {
    isSnoozed: key => {
      const until = snoozed[key];
      return until !== undefined && until > clockMs();
    },
    snooze: useCallback((key, until) => {
      // Les reports finis sont retirés au passage : la liste ne grossit plus sans fin.
      const next = { ...pruneSnoozed(readSnoozed(), clockMs()), [key]: until };
      setSnoozed(next);
      lsSetJSON(SNOOZE_KEY, next);
    }, []),
    wake: useCallback(key => {
      const next = readSnoozed();
      delete next[key];
      setSnoozed(next);
      lsSetJSON(SNOOZE_KEY, next);
    }, []),
  };
};
