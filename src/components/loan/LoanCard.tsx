// « Prêt étudiant » (Pilotage) : ce qui reste à prélever, qui paie, et ce que couvre la somme réservée.
// Sans prêt noté, un seul bouton. Aucun solde ne change ici (lib/loan).
import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Pencil } from 'lucide-react';
import type { StudentLoan } from '../../types';
import { loanFromToday, loanStatus, payOrReserveText, relayText, reserveText } from '../../lib/loan';
import { longDay } from '../../lib/format';
import { useToday } from '../../hooks/useToday';
import { useToast } from '../Toast';
import { Button, Card, MoneyText, StatTile } from '../ui';
import { LoanSheet } from './LoanSheet';
import { clearLoanSheetRequest, isLoanSheetRequested } from './loanSheetRequest';

interface LoanCardProps {
  loan?: StudentLoan;
  /** Somme proposée à la réserve d'un nouveau prêt : l'argent des parents que vous gardez. */
  suggestedReserve?: number;
  /** Votre épargne, tous comptes : on ne réserve pas plus. */
  owned: number;
  onUpdate: (loan: StudentLoan | undefined) => void;
}

export const LoanCard: React.FC<LoanCardProps> = ({ loan, suggestedReserve, owned, onUpdate }) => {
  const today = useToday();
  const addToast = useToast();
  const [editing, setEditing] = useState(isLoanSheetRequested);
  useEffect(clearLoanSheetRequest, []);
  const status = useMemo(() => loan && loanStatus(loan, today), [loan, today]);

  const change = (next: StudentLoan | undefined, message: string) => {
    onUpdate(next);
    setEditing(false);
    addToast?.({ message, kind: 'success', action: { label: 'Annuler', onClick: () => onUpdate(loan) } });
  };
  const next = status?.ahead[0];
  const relay = status && relayText(status);
  const cover = status && reserveText(status);
  const advice = status && payOrReserveText(status);

  return (
    <>
      {!status ? (
        <Button variant="text" className="-ml-3 max-sm:h-12" onClick={() => setEditing(true)}><GraduationCap className="w-4 h-4" aria-hidden="true" /> Suivre un prêt étudiant</Button>
      ) : (
        <Card title="Prêt étudiant" icon={GraduationCap} data-testid="loan">
          {!next ? (
            <p className="text-sm text-on-surface">Dernière mensualité le {longDay(status.endsOn)} : il ne reste rien à prélever.</p>
          ) : (
            <div className="space-y-4">
              <StatTile label="Reste à prélever" value={<MoneyText value={status.toPay} />}
                hint={`${status.ahead.length > 1 ? `${status.ahead.length} mensualités, la dernière` : 'Une seule mensualité,'} le ${longDay(status.endsOn)}`} />
              <p className="text-sm text-on-surface">
                {next.date === today ? 'Aujourd\'hui' : `Le ${longDay(next.date)}`} : <MoneyText value={next.amount} className="font-medium" />, {next.by === 'parents' ? 'payés par vos parents' : 'à votre charge'}.
              </p>
              {relay && <p className="text-sm text-on-surface-variant">{relay}</p>}
              {cover && (
                <div className="border-t border-outline-variant pt-4 space-y-2">
                  <h4 className="text-sm font-medium text-on-surface">Réservé au prêt : <MoneyText value={status.reserved} /></h4>
                  <p className="text-sm text-on-surface-variant">{cover}</p>
                  {advice && <p className="text-sm text-on-surface-variant">{advice}</p>}
                </div>
              )}
            </div>
          )}
          <Button variant="tonal" className="mt-4 max-sm:h-12" onClick={() => setEditing(true)}><Pencil className="w-4 h-4" aria-hidden="true" /> Modifier</Button>
        </Card>
      )}
      {editing && (
        <LoanSheet
          loan={loan && loanFromToday(loan, today)} suggestedReserve={suggestedReserve} owned={owned} today={today}
          onSave={saved => change(saved, loan ? 'Prêt modifié' : 'Prêt ajouté')}
          onRemove={loan && (() => change(undefined, 'Prêt retiré'))}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
};
