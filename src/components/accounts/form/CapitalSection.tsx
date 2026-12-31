// Fiche d'un compte : le solde et, hors mode solo, sa répartition avec la part des parents.
import { Users } from 'lucide-react';
import type { SavingsAccount } from '../../../types';
import { NumberInput } from '../../NumberInput';
import { TextField } from '../../ui';
import { sectionClass } from './sectionClass';
import type { AccountDraft } from './useAccountDraft';

export const CapitalSection = ({
  draft,
  initialData,
  showParental,
}: {
  draft: AccountDraft;
  initialData?: SavingsAccount;
  showParental: boolean;
}) => {
  const {
    totalAmount,
    setTotalAmount,
    parentalCapital,
    setParentalCapital,
    ownedAmount,
    ownedNegative,
    handleOwnedChange,
    setFieldUnreadable,
    touch,
  } = draft;
  return (
    <fieldset className={sectionClass}>
      <legend className="px-1 text-sm font-medium text-on-surface flex items-center gap-2">
        <Users className="w-4 h-4 text-primary" aria-hidden="true" />{' '}
        {showParental ? 'Répartition du capital' : 'Montant'}
      </legend>
      <div className={`grid grid-cols-1 ${showParental ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
        <TextField
          label={showParental ? 'Solde total' : 'Solde'}
          render={p => (
            <NumberInput
              id={p.id}
              describedBy={p.describedBy}
              value={totalAmount}
              emptyBehavior="keep"
              onUnreadableChange={bad => setFieldUnreadable('total', bad)}
              onChange={v => {
                setTotalAmount(v);
                touch(showParental ? 'total' : 'owned');
              }}
              min={0}
              suffix="€"
              className={`${p.className} tabular-nums`}
            />
          )}
        />
        {/* En solo, tout est à vous : un seul champ. */}
        {showParental && (
          <>
            <TextField
              label="Part des parents"
              render={p => (
                <NumberInput
                  id={p.id}
                  describedBy={p.describedBy}
                  value={parentalCapital}
                  emptyBehavior="keep"
                  onUnreadableChange={bad => setFieldUnreadable('parental', bad)}
                  onChange={v => {
                    setParentalCapital(v);
                    touch('parental');
                  }}
                  min={0}
                  suffix="€"
                  className={`${p.className} tabular-nums text-parents`}
                />
              )}
            />
            <TextField
              label="Votre part"
              render={p => (
                <NumberInput
                  id={p.id}
                  describedBy={p.describedBy}
                  invalid={ownedNegative}
                  value={ownedAmount}
                  emptyBehavior="keep"
                  onUnreadableChange={bad => setFieldUnreadable('owned', bad)}
                  onChange={handleOwnedChange}
                  min={0}
                  suffix="€"
                  className={`${p.className} tabular-nums`}
                />
              )}
            />
          </>
        )}
      </div>
      {ownedNegative && (
        <p role="alert" className="text-sm font-medium text-error">
          Le solde total est inférieur à la part des parents : votre part serait négative. Corrigez le total ou la part
          des parents.
        </p>
      )}
      {initialData && (
        <p className="text-xs text-on-surface-variant">
          Un écart de solde saisi ici est enregistré comme une correction, qui ne compte pas comme épargne. Pour un
          versement ou des intérêts, passez plutôt par « Actualiser ».
        </p>
      )}
    </fieldset>
  );
};
