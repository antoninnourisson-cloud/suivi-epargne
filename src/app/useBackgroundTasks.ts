// Tâches de fond qui suivent les données : pastille sur l'icône de l'app installée,
// sauvegarde de secours chiffrée sur le serveur et stockage « persistant » de l'appareil.
import { useEffect } from 'react';
import { computeBadgeCount } from '../lib/projection';
import { isBackendEnabled } from '../services/backendService';
import { requestPersistOnce } from '../services/persistentStorage';
import { useTodayDate } from '../hooks/useToday';
import type { AppDoc } from '../types';
import { ignore } from '../lib/ignore';

/**
 * Stockage protégé (services/persistentStorage) demandé une fois les données affichées après
 * la connexion : la clé des copies locales et les saisies pas encore envoyées existent alors.
 * Jamais bloquant, une fois par session.
 */
export const usePersistentStorage = (enabled: boolean) => {
  useEffect(() => {
    if (enabled) requestPersistOnce();
  }, [enabled]);
};

/**
 * Pastille sur l'icône de l'app installée : nombre de choses à faire aujourd'hui (`shown` : données
 * affichées), recalculé au changement de jour. Effacée quand personne n'est connecté (`signedOut`) ;
 * pendant une ouverture, elle reste telle quelle jusqu'aux données.
 */
export const useAppBadge = (fullData: AppDoc, shown: boolean, signedOut: boolean) => {
  const today = useTodayDate();
  useEffect(() => {
    if (!shown && !signedOut) return;
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const n = shown ? computeBadgeCount(fullData, today) : 0;
    (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(ignore("pastille de l'icône non prise en charge"));
  }, [fullData, shown, signedOut, today]);
};

/**
 * Sauvegarde de secours chiffrée (serveur) : au plus une fois par semaine, si les données ont
 * changé. Attend 30 s de calme après le chargement ou la dernière modification, ne bloque
 * jamais l'écran, et ne part que de données chargées de Drive sans rien en suspens (`ready`,
 * voir isSettledOnDrive). Code chargé à ce moment-là.
 */
export const useCloudBackup = (fullData: AppDoc, ready: boolean) => {
  useEffect(() => {
    if (!ready || !isBackendEnabled()) return;
    const t = setTimeout(() => {
      import('../services/cloudBackup')
        .then(async m => {
          if (!(await m.maybeAutoUpload(fullData))) await m.checkServerCopy();
        })
        .catch(ignore("l'échec d'envoi est noté par cloudBackup et dit sur l'Accueil"));
    }, 30_000);
    return () => clearTimeout(t);
  }, [ready, fullData]);
};
