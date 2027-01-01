// Les charges fixes saisies, avec « Modifier » et « Supprimer ».
import { Pencil, Trash2 } from 'lucide-react';
import type { Expense } from '../../types';
import { IconButton, MoneyText, SameDecimals } from '../ui';
import type { ExpenseFormState } from './useExpenseForm';

export const ExpenseList = ({ expenses, form }: { expenses: Expense[]; form: ExpenseFormState }) => {
  const { expenseListRef, startEditExpense, removeExpense } = form;
  return expenses.length > 0 ? (
    <SameDecimals amounts={expenses.map(e => e.amount)}>
      <ul ref={expenseListRef} className="divide-y divide-outline-variant max-h-72 overflow-y-auto">
        {expenses.map((e, index) => (
          <li key={e.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="flex-1 min-w-0 break-words text-on-surface">
              {e.name}
              {e.paymentMethod && <span className="ml-2 text-xs text-on-surface-variant">{e.paymentMethod}</span>}
            </span>
            <MoneyText value={e.amount} className="text-on-surface" />
            <IconButton
              label={`Modifier la charge ${e.name}`}
              icon={Pencil}
              onClick={() => startEditExpense(e)}
              className="-my-1"
            />
            <IconButton
              label={`Supprimer la charge ${e.name}`}
              icon={Trash2}
              tone="danger"
              onClick={() => removeExpense(e, index)}
              data-focus-after-removal
              className="-my-1"
            />
          </li>
        ))}
      </ul>
    </SameDecimals>
  ) : (
    <p className="text-sm text-on-surface-variant py-2">Aucune charge saisie.</p>
  );
};
