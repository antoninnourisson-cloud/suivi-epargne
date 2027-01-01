// Bannières de synchronisation en haut de l'écran (hors ligne, version trop ancienne, session
// expirée, choix entre deux versions, fichier en double, erreur, copie locale, copie locale
// illisible), et les toasts
// discrets qui suivent la synchronisation.
import React, { useEffect, useRef } from 'react';
import { WifiOff } from 'lucide-react';
import { Button, Notice } from '../components/ui';
import { syncErrorText } from '../lib/syncErrors';
import { AT_RISK_TEXT } from './SyncStatus';
import { LazyBanner, LocalBackupBanner } from './screens';
import type { PortfolioData } from '../hooks/usePortfolioData';
import type { LastSave } from '../hooks/portfolio/syncContext';
import type { GlobalAppData } from '../types';
import type { AddToast } from './UiProviders';
import { dayAndTime, longDay } from '../lib/format';

type BannerData = Pick<
  PortfolioData,
  | 'offlineDataAt'
  | 'isOffline'
  | 'isLoadingData'
  | 'dataShown'
  | 'appOutdated'
  | 'sessionExpired'
  | 'syncConflict'
  | 'entriesAtRisk'
  | 'duplicateFile'
  | 'syncError'
  | 'syncErrorInfo'
  | 'loadFailed'
  | 'localBackup'
  | 'unreadableLocalCopy'
  | 'retrySync'
  | 'dismissDuplicate'
  | 'compareDuplicate'
  | 'restoreLocalBackup'
  | 'dismissLocalBackup'
  | 'dismissUnreadableCopy'
  | 'recoverSetAside'
>;

interface SyncBannersProps {
  data: BannerData;
  /** Données affichées (le bandeau d'une copie jamais envoyée dit ce qu'elle y change). */
  shown: GlobalAppData;
  onReconnect: () => void;
  /** Ouvre l'écran de choix entre deux versions. */
  onOpenConflict: () => void;
}

export const SyncBanners: React.FC<SyncBannersProps> = ({ data, shown, onReconnect, onOpenConflict }) => (
  <>
    {data.offlineDataAt ? (
      // Démarrage hors ligne : dernière copie connue, saisies gardées sur l'appareil.
      <Notice
        role="status"
        size="lg"
        className="mb-4"
        icon={WifiOff}
        action={
          <Button variant="tonal" isLoading={data.isLoadingData} onClick={data.retrySync}>
            {data.isLoadingData ? 'Connexion à Drive…' : 'Réessayer'}
          </Button>
        }
      >
        <p>
          <strong className="font-bold">Hors ligne : données du {dayAndTime(data.offlineDataAt)}</strong>, la dernière
          fois que Pécule a pu joindre Drive.
          {!data.entriesAtRisk &&
            ' Vos modifications restent sur cet appareil et partiront sur Drive au retour du réseau.'}
        </p>
      </Notice>
    ) : (
      data.isOffline && (
        <Notice
          role="status"
          size="lg"
          className="mb-4"
          icon={WifiOff}
          action={
            <Button variant="tonal" onClick={data.retrySync}>
              Réessayer
            </Button>
          }
        >
          {data.dataShown
            ? data.entriesAtRisk
              ? "Hors ligne ou Drive injoignable : rien ne part sur Drive pour l'instant."
              : 'Hors ligne ou Drive injoignable : vos modifications restent sur cet appareil et partiront sur Drive dès que possible.'
            : "Hors ligne : vos données s'afficheront dès que Drive sera joignable."}
        </Notice>
      )
    )}
    {data.entriesAtRisk && (
      <Notice tone="error" size="lg" className="mb-4">
        {AT_RISK_TEXT}
      </Notice>
    )}
    {data.appOutdated && (
      <Notice
        role="alert"
        tone="attention"
        size="lg"
        className="mb-4"
        action={
          <Button variant="filled" onClick={() => window.location.reload()}>
            Mettre à jour
          </Button>
        }
      >
        Vos données ont été enregistrées par une version plus récente de Pécule. Mettez l'app à jour : rien ne sera
        enregistré d'ici là.
      </Notice>
    )}
    {data.sessionExpired && (
      <Notice
        role="alert"
        tone="attention"
        size="lg"
        className="mb-4"
        action={
          <Button variant="filled" onClick={onReconnect}>
            Se reconnecter
          </Button>
        }
      >
        {data.syncErrorInfo?.reason === 'other-account'
          ? 'Pécule est maintenant connecté à un autre compte Google que celui de ces données : rien ne lui est envoyé. Reconnectez-vous avec le bon compte.'
          : 'Votre session Google a expiré. Reconnectez-vous pour continuer à sauvegarder.'}
      </Notice>
    )}
    {data.syncConflict && (
      <Notice
        role="alert"
        tone="attention"
        size="lg"
        className="mb-4"
        action={
          <Button variant="filled" onClick={onOpenConflict}>
            Comparer et choisir
          </Button>
        }
      >
        Vos données ont changé ici et sur un autre appareil. Rien n'est enregistré tant que vous n'avez pas choisi la
        version à garder.
      </Notice>
    )}
    {data.duplicateFile && !data.syncConflict && (
      <Notice
        role="status"
        size="lg"
        className="mb-4"
        action={
          <>
            <Button variant="text" onClick={data.dismissDuplicate}>
              Ignorer
            </Button>
            <Button
              variant="tonal"
              onClick={() => {
                data.compareDuplicate();
                onOpenConflict();
              }}
            >
              Comparer
            </Button>
          </>
        }
      >
        <p>
          Un autre fichier de données Pécule existe sur votre Drive
          {data.duplicateFile.modifiedTime ? ` (modifié le ${longDay(data.duplicateFile.modifiedTime)})` : ''}.
          Comparez-les pour garder le bon.
        </p>
      </Notice>
    )}
    {data.syncError && !data.sessionExpired && !data.syncConflict && !data.isOffline && (
      <Notice
        tone="error"
        size="lg"
        className="mb-4"
        action={
          // Recharge si le chargement a échoué, sinon réécrit avec contrôle de révision : jamais d'écriture
          // forcée ici.
          <Button variant="danger" onClick={data.retrySync}>
            Réessayer
          </Button>
        }
      >
        {syncErrorText(data.loadFailed ? 'load' : 'save', data.syncErrorInfo?.reason)}
      </Notice>
    )}
    {data.localBackup && (
      <LazyBanner>
        <LocalBackupBanner
          backup={data.localBackup}
          shown={shown}
          onRestore={data.restoreLocalBackup}
          onIgnore={data.dismissLocalBackup}
          undo={data.recoverSetAside}
        />
      </LazyBanner>
    )}
    {data.unreadableLocalCopy && (
      // Copie locale jamais envoyée sur Drive, mais illisible : on le dit (sinon elle serait
      // écrasée sans prévenir par la copie suivante).
      <Notice
        tone="error"
        size="lg"
        className="mb-4"
        action={
          <Button variant="filled" onClick={data.dismissUnreadableCopy}>
            Compris
          </Button>
        }
      >
        {UNREADABLE_TEXT[data.unreadableLocalCopy]}
      </Notice>
    )}
  </>
);

const UNREADABLE_TEXT: Record<'lost' | 'unavailable', string> = {
  lost: "Des modifications faites sur cet appareil, jamais envoyées sur Drive, n'ont pas pu être relues : la clé qui les protégeait sur cet appareil a été effacée (par exemple en vidant les données du navigateur). Elles ne peuvent pas être récupérées. Vos données sur Drive ne sont pas touchées.",
  unavailable:
    "Des modifications faites sur cet appareil, jamais envoyées sur Drive, ne peuvent pas être relues pour l'instant : le stockage protégé du navigateur est indisponible (navigation privée ?). Elles restent sur l'appareil et vous seront proposées dès qu'il le sera.",
};

/**
 * Toasts qui suivent la synchronisation : « Enregistré » après une écriture Drive CONFIRMÉE
 * (`lastSave`, posé seulement après la réponse de Drive : la retombée de « Sauvegarde... »
 * afficherait « Enregistré » même quand l'écriture vient d'échouer), et « mis à jour depuis un
 * autre appareil » quand Drive a été rechargé en silence. Rien quand l'app n'a envoyé que son
 * point du mois : personne n'a rien saisi.
 */
export const useSyncToasts = (lastSave: LastSave | null, remoteUpdatedAt: number | null, addToast: AddToast) => {
  useEffect(() => {
    if (remoteUpdatedAt) addToast({ message: 'Données mises à jour depuis un autre appareil', kind: 'info' });
  }, [remoteUpdatedAt, addToast]);

  // Valeur au montage : aucun enregistrement (null), ou un enregistrement déjà annoncé.
  const announced = useRef(lastSave);
  useEffect(() => {
    if (!lastSave || lastSave === announced.current) return;
    announced.current = lastSave;
    if (!lastSave.quiet) addToast({ message: 'Enregistré', kind: 'success', durationMs: 1500 });
  }, [lastSave, addToast]);
};
