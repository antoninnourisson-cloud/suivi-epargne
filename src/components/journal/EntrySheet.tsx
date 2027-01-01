// Détail d'une ligne du journal, ouvert en la touchant : ce qu'elle est, ce qu'elle compte, et ses actions
// (corriger, compter ou non comme épargne, supprimer, annuler un taux). Rien ne s'y saisit.
import React from 'react';
import { PencilLine, PiggyBank, Trash2, Undo2 } from 'lucide-react';
import { asksIfInterest } from '../../lib/finance';
import { isRestitutionMovement } from '../../lib/accountOps';
import type { MovementNature } from '../../lib/commands';
import { parseISODate } from '../../lib/dates';
import { frenchDay } from '../../lib/format';
import { Modal } from '../Modal';
import { Button, MoneyText, SheetHeader } from '../ui';
import { InterestQuestion } from './InterestQuestion';
import { NATURE } from './natures';
import type { JournalEntry } from './journalEntries';

interface EntrySheetProps {
  entry: JournalEntry;
  onClose: () => void;
  onDelete: (accountId: string, movementId: string) => void;
  onEdit: (accountId: string, movementId: string) => void;
  onSetNature: (accountId: string, movementId: string, nature: MovementNature) => void;
  onRevertRate: (accountId: string, entryDate: string) => void;
}

const Line: React.FC<{ term: string; children: React.ReactNode }> = ({ term, children }) => (
  <div className="py-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
    <dt className="text-on-surface-variant">{term}</dt>
    <dd className="min-w-0 break-words text-on-surface">{children}</dd>
  </div>
);

export const EntrySheet: React.FC<EntrySheetProps> = ({
  entry,
  onClose,
  onDelete,
  onEdit,
  onSetNature,
  onRevertRate,
}) => {
  const { account, movement, kind } = entry;
  // La restitution s'annule depuis la part des parents : sinon son relevé resterait affiché alors que le
  // capital serait rétabli.
  const own = account && movement && !isRestitutionMovement(movement) ? { account, movement } : null;
  const asks = !!movement && asksIfInterest(movement);
  const canCount = kind === 'own' || kind === 'adjustment' || kind === 'interest';
  const setNature = (nature: MovementNature) => {
    if (!own) return;
    onSetNature(own.account.id, own.movement.id, nature);
    onClose();
  };
  return (
    <Modal open onClose={onClose} label={entry.title} variant="sheet" className="max-w-lg p-4 sm:p-6">
      <SheetHeader title={entry.title} onClose={onClose} />
      <dl className="divide-y divide-outline-variant">
        {entry.amount !== undefined && (
          <Line term="Montant">
            <MoneyText value={entry.amount} signed tone={entry.tone} className="font-medium" />
          </Line>
        )}
        <Line term="Date">
          <time dateTime={entry.date}>
            {frenchDay(parseISODate(entry.date))} {entry.date.slice(0, 4)}
          </time>
        </Line>
        {account && (
          <Line term="Compte">
            {account.name}
            {account.institution && ` · ${account.institution}`}
          </Line>
        )}
        <Line term="Nature">{NATURE[kind].detail}</Line>
      </dl>
      {asks && <InterestQuestion className="mt-4" onAnswer={setNature} />}
      <div className="mt-4 flex flex-col items-stretch gap-2">
        {own && canCount && !asks && (
          <Button variant="tonal" onClick={() => setNature(kind === 'own' ? 'aside' : 'savings')}>
            <PiggyBank className="w-4 h-4" aria-hidden="true" />
            {kind === 'own' ? "Pas de l'épargne" : 'Compter comme épargne'}
          </Button>
        )}
        {own && (
          <>
            <Button
              variant="outlined"
              onClick={() => {
                // La correction prend la place du détail : son « Annuler » reste à portée.
                onClose();
                onEdit(own.account.id, own.movement.id);
              }}
            >
              <PencilLine className="w-4 h-4" aria-hidden="true" /> Corriger
            </Button>
            <Button variant="text" className="text-error!" onClick={() => onDelete(own.account.id, own.movement.id)}>
              <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
            </Button>
          </>
        )}
        {account && entry.rateEntryDate && entry.canRevertRate && (
          <Button
            variant="outlined"
            onClick={() => {
              onRevertRate(account.id, entry.rateEntryDate ?? entry.date);
              onClose();
            }}
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" /> Revenir au taux précédent
          </Button>
        )}
      </div>
    </Modal>
  );
};
