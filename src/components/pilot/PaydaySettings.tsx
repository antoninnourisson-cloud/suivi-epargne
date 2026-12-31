// Paie habituelle : jour de paie, compte où elle arrive et rappel par notification.
import { useId } from 'react';
import { BellRing } from 'lucide-react';
import { AccountType, type SavingsAccount } from '../../types';
import { isBackendEnabled } from '../../services/backendService';
import { Button, fieldClass } from '../ui';
import type { PilotConfig, PatchPilotConfig } from './pilotConfig';

const selectClass = `${fieldClass} dark:bg-surface-container-low`;

export const PaydaySettings = ({
  accounts,
  config,
  onPatchConfig,
  onOpenNotifications,
}: {
  accounts: SavingsAccount[];
  config: PilotConfig;
  onPatchConfig: PatchPilotConfig;
  onOpenNotifications?: () => void;
}) => {
  const { paydayDay, payAccountId } = config;
  const setPaydayDay = (paydayDay: number | undefined) => onPatchConfig({ paydayDay });
  const setPayAccountId = (payAccountId: string | undefined) => onPatchConfig({ payAccountId });
  const currentAccounts = accounts.filter(a => a.type === AccountType.COMPTE_COURANT);
  const payAccount = currentAccounts.find(a => a.id === payAccountId) ?? currentAccounts[0];
  const paydaySelectId = useId();
  const payAccountSelectId = useId();
  const backend = isBackendEnabled();

  return (
    <>
      {/* Jour de paie : il ouvre chaque mois d'épargne (calendrier de la paie) et fixe le rappel. */}
      <div className="mt-5 pt-4 border-t border-outline-variant grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
        <div>
          <label htmlFor={paydaySelectId} className="block text-sm font-medium text-on-surface-variant mb-1.5">
            Jour de paie
          </label>
          <select
            id={paydaySelectId}
            aria-describedby={`${paydaySelectId}-help`}
            value={paydayDay ?? ''}
            onChange={e => setPaydayDay(e.target.value ? Number(e.target.value) : undefined)}
            className={selectClass}
          >
            <option value="">Pas de jour fixe</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
              <option key={d} value={d}>
                Le {d} du mois
              </option>
            ))}
          </select>
          <p id={`${paydaySelectId}-help`} className="mt-1 text-xs text-on-surface-variant">
            Si ce jour tombe un week-end, à Noël ou un autre jour sans virement, Pécule l'attend le jour ouvré d'avant.
          </p>
        </div>
        {/* Plusieurs comptes courants : celui où arrive la paie (son solde est prérempli dans le rituel). */}
        {currentAccounts.length > 1 && (
          <div>
            <label htmlFor={payAccountSelectId} className="block text-sm font-medium text-on-surface-variant mb-1.5">
              Compte où arrive la paie
            </label>
            <select
              id={payAccountSelectId}
              value={payAccount?.id ?? ''}
              onChange={e => setPayAccountId(e.target.value || undefined)}
              className={selectClass}
            >
              {currentAccounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <p className="mt-2 text-sm text-on-surface-variant max-w-xl">
        Le jour de paie ouvre chaque mois d'épargne.
        {backend &&
          " Ce jour-là, une notification rappelle la répartition, recalculée sur vos soldes du moment (notifications activées sur l'appareil)."}
      </p>
      {backend && onOpenNotifications && (
        <Button variant="text" onClick={onOpenNotifications} className="mt-1 -ml-3 max-sm:h-12">
          <BellRing className="w-4 h-4" aria-hidden="true" /> Rappel par notification : Paramètres › Notifications
        </Button>
      )}
    </>
  );
};
