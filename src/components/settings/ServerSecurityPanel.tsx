// Panneau de Paramètres : notifications discrètes, appareils notifiés, sessions et données du serveur.
import React from 'react';
import { Smartphone, Trash2, LogOut, Activity } from 'lucide-react';
import { Button, IconButton, StateView } from '../ui';
import {
  isBackendEnabled,
  listPushDevices,
  removePushDevice,
  logoutAllDevices,
  deleteServerAccount,
  getServerHealth,
  PushDevice,
} from '../../services/backendService';
import { useToast } from '../Toast';
import { CardSubheading, Hint, useCardSummary } from './SettingsCard';
import { SwitchRow } from './fields';
import { ServerSessionsList } from './ServerSessionsList';
import { useLoaded } from '../../hooks/useLoaded';
import { slashDay } from '../../lib/format';
import { deviceName, notifiedSummary, reminderCheckLine } from './serverPanelText';

/** Appareils qui reçoivent les notifications, dernière vérification du serveur, déconnexions. */
export const ServerSecurityPanel: React.FC<{
  discreet: boolean;
  onToggleDiscreet: (v: boolean) => void;
  confirm: (
    title: string,
    message: string,
    onOk: () => void | Promise<void>,
    danger?: boolean,
    confirmLabel?: string,
  ) => void;
  onSignedOutEverywhere: () => void;
}> = ({ discreet, onToggleDiscreet, confirm, onSignedOutEverywhere }) => {
  const toast = useToast();
  const backend = isBackendEnabled();
  const { result: devices, reload: reloadDevices, retry: retryDevices } = useLoaded(listPushDevices, backend);
  const { result: health, retry: retryHealth } = useLoaded(getServerHealth, backend);
  const remove = async (d: PushDevice) => {
    try {
      await removePushDevice(d.id);
      toast?.({ message: `${deviceName(d.host)} ne recevra plus de notifications`, kind: 'success' });
    } catch (err) {
      console.warn('Appareil notifié non retiré', err);
      toast?.({ message: "Serveur injoignable : l'appareil n'a pas été retiré. Réessayez.", kind: 'error' });
    }
    await reloadDevices();
  };
  useCardSummary('devices', devices.state === 'ready' ? notifiedSummary(devices.value.length) : null);
  useCardSummary('discreet', discreet ? 'Notifications discrètes' : 'Notifications avec montants');

  return (
    <div>
      <SwitchRow
        label="Notifications discrètes"
        hint="Aucun montant dans les notifications (salaire, restitution…) : rien de lisible sur l'écran verrouillé."
        checked={discreet}
        onChange={onToggleDiscreet}
      />

      {backend && (
        <>
          <div className="pt-5 mt-5 border-t border-outline-variant">
            <CardSubheading icon={Smartphone}>Appareils qui reçoivent les notifications</CardSubheading>
            <StateView
              of={devices}
              onRetry={() => {
                void retryDevices();
                void retryHealth();
              }}
              failed="La liste des appareils n'a pas pu être lue : serveur injoignable pour l'instant."
              empty="Aucun appareil."
            >
              {list => (
                <ul className="mt-2 divide-y divide-outline-variant">
                  {list.map(d => (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-1.5 text-sm text-on-surface">
                      <span>
                        {deviceName(d.host)}
                        {d.current && <span className="ml-1 font-medium text-primary">(cet appareil)</span>}
                        {d.createdAt && (
                          <span className="text-on-surface-variant"> · depuis le {slashDay(d.createdAt)}</span>
                        )}
                      </span>
                      {!d.current && (
                        <IconButton
                          label={`Retirer l'appareil ${deviceName(d.host)}`}
                          icon={Trash2}
                          tone="danger"
                          className="-my-2"
                          onClick={() =>
                            confirm(
                              `Ne plus notifier ${deviceName(d.host)} ?`,
                              'Cet appareil ne recevra plus vos rappels. Pour les retrouver, il faudra les réactiver depuis cet appareil. Vos données et votre session ne changent pas.',
                              () => remove(d),
                              true,
                              "Retirer l'appareil",
                            )
                          }
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </StateView>

            {health.state === 'ready' && (
              <p className="mt-3 text-xs text-on-surface-variant flex items-center gap-2">
                <Activity className="w-4 h-4" aria-hidden="true" />
                {reminderCheckLine(health.value)}
              </p>
            )}
          </div>

          <ServerSessionsList confirm={confirm} onSignedOut={onSignedOutEverywhere} />

          <div className="pt-5 mt-5 border-t border-outline-variant">
            <CardSubheading>Sessions et données du serveur</CardSubheading>
            <Hint className="mt-1">
              Vos données financières restent sur votre Drive : le serveur ne garde que vos sessions, vos appareils,
              l'accès qui sert aux rappels et, si vous l'avez activée, la sauvegarde de secours chiffrée.
            </Hint>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="outlined"
                onClick={() =>
                  confirm(
                    'Déconnecter tous les appareils ?',
                    'Toutes les sessions Pécule (téléphone, ordinateur…) seront fermées et plus aucune notification ne sera envoyée. Il faudra vous reconnecter partout.',
                    async () => {
                      try {
                        await logoutAllDevices();
                        onSignedOutEverywhere();
                      } catch {
                        toast?.({ message: 'Serveur injoignable, réessayez.', kind: 'error' });
                      }
                    },
                    true,
                  )
                }
              >
                <LogOut className="w-4 h-4" aria-hidden="true" /> Déconnecter tous les appareils
              </Button>
              <Button
                variant="text"
                className="text-error! hover:bg-error/8!"
                onClick={() =>
                  confirm(
                    'Supprimer mes données serveur ?',
                    "Le serveur efface tout de suite vos sessions, vos appareils et l'accès Google qu'il garde, puis révoque cet accès. Les notifications s'arrêtent. Vos copies de secours chiffrées, s'il y en a, sont effacées 7 jours plus tard : en vous reconnectant d'ici là, vous pourrez annuler. Vos données financières restent sur votre Drive.",
                    async () => {
                      try {
                        await deleteServerAccount();
                        onSignedOutEverywhere();
                      } catch {
                        toast?.({ message: 'Serveur injoignable, réessayez.', kind: 'error' });
                      }
                    },
                    true,
                  )
                }
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer mes données serveur
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
