// « Prêt étudiant » (Pilotage) : ce qui reste à prélever, qui paie, et ce que couvre la somme réservée.
// Sans prêt noté, un seul bouton. Aucun solde ne change ici (lib/loan).
import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Pencil } from 'lucide-react';
import type { GlobalAppData, StudentLoan } from '../../types';
import {
  loanAlreadyCounted,
  loanFromToday,
  loanStatus,
  payOrReserveText,
  relayText,
  reserveGapText,
  reserveText,
  undoLoanChange,
  withLoanPayer,
} from '../../lib/loan';
import { loanAdvice, loanMonthLabel, reserveTransferText } from '../../lib/loanAdvice';
import { longDay } from '../../lib/format';
import { useToday } from '../../hooks/useToday';
import { useToast } from '../Toast';
import { Button, Card, MoneyText, SegmentedButton, StatTile } from '../ui';
import { LoanSheet } from './LoanSheet';
import { revealElementById } from '../revealElement';
import { clearLoanSheetRequest, isLoanSheetRequested } from './loanSheetRequest';

interface LoanCardProps {
  loan?: StudentLoan;
  /** Somme proposée à la réserve d'un nouveau prêt : l'argent des parents que vous gardez. */
  suggestedReserve?: number;
  /** Votre épargne qu'on peut réserver (lib/loan, reservableOf) : on ne réserve pas plus. */
  owned: number;
  onUpdate: (loan: StudentLoan | undefined) => void;
  /** Le prêt au moment du geste : « Annuler » se touche plus tard, parfois après un autre changement. */
  current: () => StudentLoan | undefined;
  /** Le document : paie, charges et abonnements, pour le conseil du mois. */
  data?: GlobalAppData;
  /** Lecture du tableau d'amortissement. */
  geminiApiKey?: string;
  onOpenKeys?: () => void;
}

const CARD_ID = 'student-loan';

export const LoanCard: React.FC<LoanCardProps> = ({
  loan,
  suggestedReserve,
  owned,
  onUpdate,
  current,
  data,
  geminiApiKey,
  onOpenKeys,
}) => {
  const today = useToday();
  const addToast = useToast();
  const [editing, setEditing] = useState(isLoanSheetRequested);
  useEffect(clearLoanSheetRequest, []);
  const status = useMemo(() => loan && loanStatus(loan, today, owned), [loan, today, owned]);

  const change = (next: StudentLoan | undefined, message: string) => {
    onUpdate(next);
    setEditing(false);
    // Sans prêt, la carte est en bas du Pilotage ; avec un prêt, plus haut : on suit son déplacement.
    if (!loan || !next) revealElementById(CARD_ID);
    addToast?.({
      message,
      kind: 'success',
      action: {
        label: 'Annuler',
        onClick: () => {
          const undone = undoLoanChange(current(), loan, next);
          if (undone.ok) onUpdate(undone.loan);
          else addToast({ message: undone.error, kind: 'error' });
        },
      },
    });
  };
  const next = status?.ahead[0];
  const relay = status && relayText(status);
  const cover = status && reserveText(status);
  const gap = status && reserveGapText(status);
  const month = useMemo(() => (data && loan ? loanAdvice({ ...data, loan }, today) : null), [data, loan, today]);
  // Le conseil du mois remplace la règle générale dès que la mensualité est à votre charge.
  const advice = status && !month && payOrReserveText(status);
  const counted = loan && data && loanAlreadyCounted(loan, [...(data.expenses ?? []), ...(data.subscriptions ?? [])]);

  return (
    <>
      {!status ? (
        <Button id={CARD_ID} variant="text" className="-ml-3 max-sm:h-12" onClick={() => setEditing(true)}>
          <GraduationCap className="w-4 h-4" aria-hidden="true" /> Suivre un prêt étudiant
        </Button>
      ) : (
        <Card id={CARD_ID} title="Prêt étudiant" icon={GraduationCap} data-testid="loan">
          {!next ? (
            <p className="text-sm text-on-surface">
              Dernière mensualité le {longDay(status.endsOn)} : il ne reste rien à prélever.
            </p>
          ) : (
            <div className="space-y-4">
              <StatTile
                label="Reste à prélever"
                value={<MoneyText value={status.toPay} />}
                hint={`${status.ahead.length > 1 ? `${status.ahead.length} mensualités, la dernière` : 'Une seule mensualité,'} le ${longDay(status.endsOn)}`}
              />
              <p className="text-sm text-on-surface">
                {next.date === today ? "Aujourd'hui" : `Le ${longDay(next.date)}`} :{' '}
                <MoneyText value={next.amount} className="font-medium" />,{' '}
                {next.by === 'parents' ? 'payés par vos parents' : 'prélevés sur votre compte courant'}.
              </p>
              {month && loan && (
                <div className="space-y-2">
                  {(month.canReserve || month.payment.by === 'reserve') && (
                    <SegmentedButton
                      label={`Payer la mensualité ${loanMonthLabel(month.month, today)}`}
                      value={month.payment.by === 'reserve' ? 'reserve' : 'pay'}
                      options={[
                        { value: 'pay', label: 'Avec ma paie' },
                        { value: 'reserve', label: 'Avec la réserve' },
                      ]}
                      onChange={by => onUpdate(withLoanPayer(loan, month.month, by))}
                    />
                  )}
                  {month.payment.by === 'reserve' && (
                    <p className="text-sm text-on-surface">{reserveTransferText(month.payment)}</p>
                  )}
                  {month.text && <p className="text-sm text-on-surface-variant">{month.text}</p>}
                </div>
              )}
              {counted && (
                <p className="rounded-xl bg-attention-container p-3 text-sm text-on-attention-container">
                  « {counted} » a le même montant dans vos charges ou vos abonnements. Si c'est ce prêt, retirez-la : il
                  serait compté deux fois.
                </p>
              )}
              {relay && <p className="text-sm text-on-surface-variant">{relay}</p>}
              {gap && (
                <p className="rounded-xl bg-attention-container p-3 text-sm text-on-attention-container">{gap}</p>
              )}
              {cover && (
                <div className="border-t border-outline-variant pt-4 space-y-2">
                  <h4 className="text-sm font-medium text-on-surface">
                    Réservé au prêt : <MoneyText value={status.reserved} />
                  </h4>
                  <p className="text-sm text-on-surface-variant">{cover}</p>
                  {advice && <p className="text-sm text-on-surface-variant">{advice}</p>}
                </div>
              )}
            </div>
          )}
          <Button variant="tonal" className="mt-4 max-sm:h-12" onClick={() => setEditing(true)}>
            <Pencil className="w-4 h-4" aria-hidden="true" /> Modifier
          </Button>
        </Card>
      )}
      {editing && (
        <LoanSheet
          loan={loan && loanFromToday(loan, today)}
          suggestedReserve={suggestedReserve}
          owned={owned}
          today={today}
          geminiApiKey={geminiApiKey}
          onOpenKeys={onOpenKeys}
          onSave={saved => change(saved, loan ? 'Prêt modifié' : 'Prêt ajouté')}
          onRemove={loan && (() => change(undefined, 'Prêt retiré'))}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
};
