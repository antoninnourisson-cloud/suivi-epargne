import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { LastSave } from './portfolio/syncContext';

type SaveStatus = 'idle' | 'pending' | 'saved';

/** Dernière écriture Drive confirmée (null : aucune pendant cette session). */
export const LastSaveContext = createContext<LastSave | null>(null);

/**
 * Retour visuel HONNÊTE pour un bouton d'enregistrement.
 *
 * « Enregistré » ne s'affiche ni dès la mise à jour de l'écran (l'envoi peut encore échouer :
 * conflit, session expirée, hors ligne), ni à la réponse d'un envoi PRÉCÉDENT, parti avant cette
 * saisie : il faut une écriture confirmée après le clic, et que rien de plus récent n'attende
 * encore (`complete`).
 *
 * Usage : appeler `markPending()` au clic, puis afficher `status`. La dernière écriture vient du
 * contexte LastSaveContext (fourni par App) : seuls les écrans qui l'utilisent sont re-rendus à
 * chaque écriture, pas tous les écrans.
 */
export const useSaveFeedback = (resetAfterMs = 3000) => {
  const lastSave = useContext(LastSaveContext);
  const [status, setStatus] = useState<SaveStatus>('idle');
  // Dernière écriture connue au moment du clic : elle ne contient pas cette saisie.
  const seenAtClick = useRef<LastSave | null>(null);

  const markPending = () => {
    seenAtClick.current = lastSave;
    setStatus('pending');
  };

  useEffect(() => {
    if (status === 'pending' && lastSave?.complete && lastSave !== seenAtClick.current) setStatus('saved');
  }, [lastSave, status]);

  useEffect(() => {
    if (status !== 'saved') return;
    const timer = setTimeout(() => setStatus('idle'), resetAfterMs);
    return () => clearTimeout(timer);
  }, [status, resetAfterMs]);

  return { status, markPending };
};
