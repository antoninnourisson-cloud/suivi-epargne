// Versions mises de côté (Paramètres, Sauvegardes) : ce qui a été remplacé par un choix
// entre deux versions, une restauration ou un import, gardé 30 jours sur cet appareil.
import React, { useState } from 'react';
import { AlertTriangle, Download, History, Loader2, Trash2 } from 'lucide-react';
import { Button, LoadFailure } from '../ui';
import { CardSubheading, Hint, Notice } from '../settings/SettingsCard';
import { useLoaded } from '../../hooks/useLoaded';
import { summarizeVersion } from '../../lib/versionDiff';
import { formatISODay } from '../../lib/dates';
import { formatEUR } from '../../lib/format';
import { downloadJSON } from '../../services/fileDownload';
import { useToast } from '../Toast';
import { SetAsideUnreadable, type SetAsideVersion } from '../../services/setAsideVersions';

const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export const SetAsideVersionsPanel: React.FC<{
  list: () => Promise<SetAsideVersion[]>;
  recover: (id: string) => Promise<boolean>;
  /** Efface des versions devenues illisibles (sinon plus rien ne peut être mis de côté). */
  clear: () => Promise<void>;
  confirm: (
    title: string,
    message: string,
    onOk: () => void | Promise<void>,
    danger?: boolean,
    confirmLabel?: string,
  ) => void;
}> = ({ list, recover, clear, confirm }) => {
  const toast = useToast();
  const { result: items, reload, retry } = useLoaded(list);
  const [busy, setBusy] = useState(false);
  const lost = items.state === 'failed' && items.error instanceof SetAsideUnreadable && items.error.lost;
  const clearLost = () =>
    confirm(
      'Supprimer ces versions illisibles ?',
      'Elles ne peuvent déjà plus être récupérées. Une fois supprimées, Pécule pourra de nouveau mettre vos données de côté avant une restauration ou un import. Vos données actuelles ne changent pas.',
      async () => {
        try {
          await clear();
          toast?.({ message: 'Versions illisibles supprimées', kind: 'success' });
        } catch (err) {
          console.warn('Versions mises de côté non supprimées', err);
          toast?.({
            message: "Suppression impossible pour l'instant : le stockage du navigateur est bloqué.",
            kind: 'error',
          });
        }
        await retry();
      },
      true,
      'Supprimer ces versions',
    );

  return (
    <div className="pt-5 mt-5 border-t border-outline-variant">
      <CardSubheading icon={History}>Versions mises de côté</CardSubheading>
      <Hint className="mt-1">
        Quand vous choisissez entre deux versions, revenez à une copie ou importez un fichier, les données remplacées
        sont gardées ici 30 jours, sur cet appareil seulement. « Se déconnecter » les efface.
      </Hint>
      {items.state === 'loading' ? (
        <Loader2 className="w-4 h-4 animate-spin mt-3 text-on-surface-variant" aria-label="Chargement" />
      ) : lost ? (
        <Notice tone="warning" icon={AlertTriangle} className="mt-3">
          <p role="status">
            Des versions existent, mais elles ne peuvent plus être lues sur cet appareil (la clé qui les protégeait a
            été effacée). Tant qu'elles sont là, Pécule refuse de restaurer ou de remplacer vos données, faute de
            pouvoir les mettre de côté.
          </p>
          <Button variant="tonal" className="mt-2" onClick={clearLost}>
            <Trash2 className="w-4 h-4" aria-hidden="true" /> Les supprimer
          </Button>
        </Notice>
      ) : items.state === 'failed' ? (
        <LoadFailure onRetry={retry}>
          Des versions existent, mais elles ne peuvent pas être lues pour l'instant : le stockage protégé du navigateur
          est indisponible (navigation privée ?).
        </LoadFailure>
      ) : items.value.length === 0 ? (
        <p className="text-sm text-on-surface-variant mt-3">Aucune version mise de côté.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.value.map(e => {
            const s = summarizeVersion(e.data);
            return (
              <li
                key={e.id}
                className="rounded-xl bg-surface-container p-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm text-on-surface font-medium">{e.label}</p>
                  <p className="text-xs text-on-surface-variant">
                    Mise de côté le {when(e.setAsideAt)} · épargne {formatEUR(s.totalSavings)} · {s.accountCount} compte
                    {s.accountCount > 1 ? 's' : ''}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => downloadJSON(`pecule-version-${formatISODay(new Date(e.setAsideAt))}.json`, e.data)}
                    aria-label={`Exporter : ${e.label}`}
                  >
                    <Download className="w-4 h-4" aria-hidden="true" /> Exporter
                  </Button>
                  <Button
                    variant="outlined"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      confirm(
                        'Récupérer cette version ?',
                        "Vos données actuelles seront remplacées par cette version, puis enregistrées sur Drive. Elles sont d'abord mises de côté à leur tour : vous pourrez y revenir ici.",
                        async () => {
                          setBusy(true);
                          try {
                            const ok = await recover(e.id);
                            toast?.({
                              message: ok
                                ? 'Version récupérée'
                                : "Version illisible ou données actuelles impossibles à mettre de côté : rien n'a été remplacé.",
                              kind: ok ? 'success' : 'error',
                            });
                          } finally {
                            setBusy(false);
                            await reload();
                          }
                        },
                        true,
                        'Récupérer cette version',
                      )
                    }
                  >
                    Récupérer
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
