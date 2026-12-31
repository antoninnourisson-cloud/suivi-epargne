// Étape 2 : l'épargne par compte, les conseils et « + Autre compte ».
import React from 'react';
import { Info, Plus, X } from 'lucide-react';
import type { ExtraNature } from '../../../types';
import { clockMs } from '../../../lib/clock';
import { parseAmount } from '../../../lib/payDraft';
import { newAddedRow, type AddedRow } from '../../../lib/payDraftPlan';
import { Button, IconButton } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';
import { PayGroupHeading } from './PayGroupHeading';
import { PayLineItem } from './PayLineItem';

export const SavingsSection: React.FC<{
  plan: PayForm['plan'];
  ids: string;
  kind: 'extra' | undefined;
  nature: ExtraNature | undefined;
}> = ({ plan, ids, kind, nature }) => {
  const { savingSum, modified, frozen, savingsNote, savingLines, suggestions, added, setAdded } = plan;
  const { savingAccounts, lines } = plan;
  const [firstSaving] = savingAccounts;
  return (
    <section aria-labelledby={`${ids}-g-savings`}>
      <PayGroupHeading
        ids={ids}
        part="savings"
        label="Épargne"
        amount={savingSum}
        note={modified || frozen ? undefined : savingsNote}
      />
      {savingLines.length > 0 && (
        <ul className="divide-y divide-outline-variant">
          {savingLines.map(l => (
            <PayLineItem key={l.key} line={l} plan={plan} ids={ids} />
          ))}
        </ul>
      )}
      {suggestions.map(st => (
        <p
          key={st.accountName}
          className="mt-2 text-sm text-on-tertiary-container bg-tertiary-container rounded-xl p-3 flex items-start gap-2"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          {st.hint}
        </p>
      ))}
      {savingLines.length === 0 && suggestions.length === 0 && added.length === 0 && (
        <p className="mt-3 text-sm text-on-surface-variant">
          {nature === 'refund'
            ? "Rien à placer : un remboursement rend de l'argent déjà dépensé. Pour en placer une partie, « Autre compte »."
            : kind === 'extra'
              ? 'Rien à placer sur ce versement.'
              : 'Rien à placer sur cette paie.'}
        </p>
      )}
      {added.length > 0 && (
        <ul aria-label="Autres comptes" className="divide-y divide-outline-variant">
          {added.map(a => (
            <AddedAccountItem key={a.id} row={a} plan={plan} />
          ))}
        </ul>
      )}
      {firstSaving && (
        <Button
          variant="text"
          size="sm"
          className="mt-1 -ml-3"
          onClick={() =>
            setAdded(list => [
              ...list,
              newAddedRow({ list, savingAccounts, first: firstSaving, lines, stamp: clockMs() }),
            ])
          }
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Autre compte
        </Button>
      )}
    </section>
  );
};

/** Un versement vers un autre compte, ajouté à la main. */
const AddedAccountItem: React.FC<{ row: AddedRow; plan: PayForm['plan'] }> = ({ row: a, plan }) => {
  const { setAdded, savingAccounts } = plan;
  const invalid = parseAmount(a.amount) === null;
  const patch = (p: Partial<AddedRow>) => setAdded(list => list.map(x => (x.id === a.id ? { ...x, ...p } : x)));
  return (
    <li className="py-2 flex flex-wrap items-center gap-3">
      <input
        type="checkbox"
        checked={a.checked}
        onChange={e => patch({ checked: e.target.checked })}
        aria-label="Versement fait sur l'autre compte"
        className="w-5 h-5 accent-primary"
      />
      <select
        value={a.accountId}
        onChange={e => patch({ accountId: e.target.value })}
        aria-label="Autre compte crédité"
        className="h-12 sm:h-10 px-2 rounded-xs bg-transparent border border-outline text-sm text-on-surface flex-1 min-w-0"
      >
        {savingAccounts.map(x => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1">
        <span className="sr-only">Montant versé sur l'autre compte</span>
        <input
          type="text"
          inputMode="decimal"
          value={a.amount}
          onChange={e => patch({ amount: e.target.value })}
          aria-invalid={invalid || undefined}
          className="w-24 h-12 sm:h-10 px-2 text-right text-sm tabular-nums rounded-xs bg-transparent border border-outline text-on-surface aria-[invalid=true]:border-error aria-[invalid=true]:border-2"
        />
        <span className="text-sm text-on-surface-variant" aria-hidden="true">
          €
        </span>
      </label>
      <IconButton
        icon={X}
        label="Retirer cet autre compte"
        onClick={() => setAdded(list => list.filter(x => x.id !== a.id))}
      />
    </li>
  );
};
