// Réglages de la paie › Virements fixes : charges saisies, abonnements, prêt et total.
import type React from 'react';
import { Receipt, Info, Plus } from 'lucide-react';
import type { Expense } from '../../types';
import { formatEUR } from '../../lib/format';
import { Button, MoneyText } from '../ui';
import { Disclosure } from './Disclosure';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseList } from './ExpenseList';
import { useExpenseForm } from './useExpenseForm';

export const FixedTransfersCard = ({
  expenses,
  onUpdateExpenses,
  subscriptionCharges,
  duplicateNames,
  totalFixed,
  subscriptionsFixed,
  loanCharge,
  onOpenSubscriptions,
}: {
  expenses: Expense[];
  onUpdateExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  subscriptionCharges: Expense[];
  duplicateNames: Set<string>;
  totalFixed: number;
  subscriptionsFixed: number;
  loanCharge?: number;
  onOpenSubscriptions: () => void;
}) => {
  const form = useExpenseForm(expenses, onUpdateExpenses);
  const { expensesTitleId, isAddingExpense, setIsAddingExpense, resetExpenseForm } = form;

  return (
    <Disclosure
      appearance="plain"
      headingLevel={4}
      title="Virements fixes"
      icon={Receipt}
      summary={`${formatEUR(totalFixed, 0)} par mois`}
    >
      <p className="text-sm text-on-surface-variant mb-3">
        Ajoutez une charge fixe par virement sortant (ex. « Revolut commun »), sans détailler ce qu'elle paie. Les
        virements fixes ne sont jamais réduits.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h5 id={expensesTitleId} tabIndex={-1} className="text-sm font-medium text-on-surface outline-none">
          Charges saisies
        </h5>
        {!isAddingExpense && (
          <Button
            variant="tonal"
            onClick={() => {
              resetExpenseForm();
              setIsAddingExpense(true);
            }}
            className="h-9 px-4"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> Ajouter une charge fixe
          </Button>
        )}
      </div>

      {isAddingExpense && <ExpenseForm form={form} />}

      <ExpenseList expenses={expenses} form={form} />
      {expenses.some(e => duplicateNames.has(e.id)) && (
        <p className="mt-2 text-sm bg-attention-container text-on-attention-container rounded-xl p-3 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />{' '}
          {expenses
            .filter(e => duplicateNames.has(e.id))
            .map(e => e.name)
            .join(', ')}{' '}
          : aussi dans vos abonnements, donc compté deux fois. Supprimez la charge saisie.
        </p>
      )}

      {/* Abonnements : le total seulement, la liste vit dans l'onglet Abonnements. */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-on-surface">
          {subscriptionCharges.length > 0 ? (
            <>
              <MoneyText value={subscriptionsFixed} /> d'abonnements mensuels
            </>
          ) : (
            'Aucun abonnement actif.'
          )}
        </p>
        <Button variant="text" size="sm" onClick={onOpenSubscriptions} aria-label="Gérer les abonnements">
          Gérer
        </Button>
      </div>
      <p className="text-xs text-on-surface-variant mt-1">
        Seuls les abonnements mensuels (et hebdomadaires) comptent ici. Les annuels, semestriels et trimestriels ne font
        que déclencher un rappel avant le prélèvement.
      </p>

      {!!loanCharge && (
        <p className="mt-3 text-sm text-on-surface">
          <MoneyText value={loanCharge} /> de prêt étudiant ce mois-ci, prélevés sur le compte courant
        </p>
      )}

      <div className="mt-4 pt-3 border-t border-outline-variant flex justify-between gap-3 text-sm font-medium text-on-surface">
        <span>Total des virements fixes</span>
        <MoneyText value={totalFixed} className="pr-3" />
      </div>
    </Disclosure>
  );
};
