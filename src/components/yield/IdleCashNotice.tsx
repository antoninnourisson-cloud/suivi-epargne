// Argent qui dort sur le compte courant : solde à confirmer, ou manque à gagner chiffré.
import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { SavingsAccount } from '../../types';
import { describeIdleDestinations, type computeIdleCash } from '../../lib/idleCash';
import { describeCheckAge } from '../../lib/freshness';
import { elideDe, formatEUR, formatRate } from '../../lib/format';
import { Button } from '../ui';
import { fmt } from './yieldText';
import type { StaleCurrent } from './cashModel';

interface Props {
  staleCurrent: StaleCurrent | undefined;
  hasCash: boolean;
  idle: ReturnType<typeof computeIdleCash>;
  onConfirmBalance?: (account: SavingsAccount) => void;
}

export const IdleCashNotice: React.FC<Props> = ({ staleCurrent, hasCash, idle, onConfirmBalance }) => {
  if (staleCurrent)
    return hasCash ? (
      <div className="text-sm text-on-surface-variant flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-start gap-2 flex-1 min-w-[16rem]">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Solde de « {staleCurrent.a.name} » {describeCheckAge(staleCurrent.f.days)} : s'il est toujours de{' '}
            {fmt(staleCurrent.a.totalAmount)}, confirmez-le pour chiffrer l'argent qui dort sur le compte courant ;
            sinon, corrigez-le avec « Actualiser ».
          </span>
        </p>
        {onConfirmBalance && (
          <Button
            type="button"
            variant="tonal"
            className="max-sm:h-12"
            onClick={() => onConfirmBalance(staleCurrent.a)}
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Confirmer le solde
            <span className="sr-only"> {elideDe(staleCurrent.a.name)} : il est à jour aujourd'hui</span>
          </Button>
        )}
      </div>
    ) : null;
  return idle ? (
    <div
      role="note"
      className="bg-tertiary-container text-on-tertiary-container rounded-2xl p-5 flex items-start gap-3"
    >
      <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="text-sm">
        <p className="font-medium mb-1">Manque à gagner</p>
        <p>
          Vous avez <b className="font-medium">{formatEUR(idle.cash, 0)}</b> sur compte courant. Pécule y garde{' '}
          {formatEUR(idle.buffer, 0)} pour les dépenses du quotidien (un mois et demi de dépenses). En plaçant{' '}
          <b className="font-medium">{formatEUR(idle.placed, 0)}</b> sur {describeIdleDestinations(idle)} (jusqu'à{' '}
          {formatRate(idle.bestRate)}), vous gagneriez environ{' '}
          <b className="font-medium">{formatEUR(idle.gain, 0)}/an</b> d'intérêts en plus.
        </p>
      </div>
    </div>
  ) : null;
};
