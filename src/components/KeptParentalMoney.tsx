// Vos parents vous laissent leur capital : la proposition (avant), puis le relevé (après), qui
// s'annule. Rien ne bouge à la banque ; la règle est dans lib/commands/restitution (keepParentalMoney).
import React, { useState } from 'react';
import { CheckCircle2, Gift, GraduationCap, RotateCcw } from 'lucide-react';
import type { ParentalRestitution, SavingsAccount } from '../types';
import { formatEUR, longDay } from '../lib/format';
import { sumEuros } from '../lib/money';
import { Dialog } from './Dialog';
import { Button, Card, MoneyText } from './ui';

/** Proposition : tant qu'une part de vos parents est sur vos comptes. */
export const KeepParentalCard: React.FC<{ accounts: SavingsAccount[]; onKeep: () => void }> = ({
  accounts,
  onKeep,
}) => {
  const [confirming, setConfirming] = useState(false);
  const total = sumEuros(accounts.map(a => a.parentalCapital));
  if (total <= 0) return null;
  return (
    <Card title="Vos parents vous le laissent ?" icon={Gift}>
      <p className="text-sm text-on-surface-variant -mt-2">
        Leur part devient la vôtre, compte par compte, et les rappels de restitution s'arrêtent. Rien ne bouge à la
        banque.
      </p>
      <Button variant="tonal" className="mt-4 w-full sm:w-auto max-sm:h-12" onClick={() => setConfirming(true)}>
        Garder cet argent
      </Button>
      <Dialog
        state={{
          open: confirming,
          kind: 'confirm',
          title: `Garder les ${formatEUR(total)} de vos parents ?`,
          message:
            "Votre épargne monte d'autant, le total de chaque compte et ses intérêts ne changent pas. Cette somme n'est comptée ni comme épargnée ce mois-ci, ni comme un gain. Vous pourrez l'annuler ici.",
          confirmLabel: 'Garder cet argent',
          cancelLabel: 'Pas maintenant',
          onConfirm: onKeep,
        }}
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
};

/** Relevé : ce qui est devenu à vous, compte par compte. */
export const KeptParentalMoney: React.FC<{
  done: NonNullable<ParentalRestitution['done']>;
  onUndo: () => void;
  onOpenLoan?: () => void;
}> = ({ done, onUndo, onOpenLoan }) => {
  const [confirming, setConfirming] = useState(false);
  const total = sumEuros(done.accounts.map(a => a.amount));
  const interests = done.interestsOffered.filter(i => i.amount >= 0.005);
  return (
    <Card title={`À vous depuis le ${longDay(done.date)}`} icon={CheckCircle2}>
      <div className="space-y-3">
        <p className="text-sm text-on-surface">
          <MoneyText value={total} className="font-medium" /> de vos parents, qu'ils vous laissent. Le total de vos
          comptes n'a pas bougé.
        </p>
        <ul className="text-sm divide-y divide-outline-variant border-y border-outline-variant">
          {done.accounts.map(a => (
            <li key={a.accountId} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words text-on-surface">{a.name}</span>
              <MoneyText value={a.amount} className="font-medium text-on-surface" />
            </li>
          ))}
        </ul>
        {interests.length > 0 && (
          <p className="text-xs text-on-surface-variant">
            Intérêts déjà produits par cet argent, à vous aussi :{' '}
            {interests.map(i => `${i.year} : ${formatEUR(i.amount)}`).join(' · ')}.
          </p>
        )}
        {onOpenLoan && (
          <Button variant="tonal" className="w-full sm:w-auto max-sm:h-12" onClick={onOpenLoan}>
            <GraduationCap className="w-4 h-4" aria-hidden="true" /> Le réserver à mon prêt étudiant
          </Button>
        )}
        <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-on-surface-variant">Fait par erreur ?</p>
          <Button variant="text" className="max-sm:h-12" onClick={() => setConfirming(true)}>
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> Remettre la part de vos parents
          </Button>
        </div>
      </div>
      <Dialog
        state={{
          open: confirming,
          kind: 'confirm',
          title: 'Remettre la part de vos parents ?',
          message: `${formatEUR(total)} redeviennent leur capital, et votre épargne baisse d'autant. Le total de vos comptes ne change pas.`,
          confirmLabel: 'Remettre leur part',
          cancelLabel: 'Garder cet argent',
          onConfirm: onUndo,
        }}
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
};
