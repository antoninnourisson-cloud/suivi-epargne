// Saisie d'une charge fixe : nom et montant mensuel.
import { NumberInput } from '../NumberInput';
import { Button, TextField } from '../ui';
import type { ExpenseFormState } from './useExpenseForm';

export const ExpenseForm = ({ form }: { form: ExpenseFormState }) => {
  const {
    newExpenseName,
    setNewExpenseName,
    newExpenseAmount,
    setNewExpenseAmount,
    expenseUnreadable,
    setExpenseUnreadable,
    expenseError,
    setExpenseError,
    editingExpenseId,
    resetExpenseForm,
    handleSaveExpense,
  } = form;
  return (
    <div className="rounded-xl bg-surface-container p-4 mb-3 grid grid-cols-1 sm:grid-cols-[1fr_10rem] gap-3">
      <TextField
        label="Nom de la charge"
        placeholder="Loyer"
        value={newExpenseName}
        onChange={e => {
          setNewExpenseName(e.target.value);
          setExpenseError(null);
        }}
        autoFocus
      />
      <TextField
        label="Montant mensuel"
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            invalid={p.invalid}
            value={newExpenseAmount ?? Number.NaN}
            min={0}
            suffix="€"
            placeholder="750"
            unreadableExample="750"
            onChange={v => {
              setExpenseUnreadable(undefined);
              setExpenseError(null);
              setNewExpenseAmount(v);
            }}
            proposal={{
              typed: newExpenseAmount !== null,
              unreadable: expenseUnreadable,
              onEmpty: () => {
                setExpenseUnreadable(undefined);
                setExpenseError(null);
                setNewExpenseAmount(null);
              },
              onUnreadable: text => {
                setExpenseError(null);
                setExpenseUnreadable(text);
              },
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveExpense();
              }
            }}
            className={`${p.className} tabular-nums`}
          />
        )}
      />
      {expenseError && (
        <p role="alert" className="sm:col-span-2 text-xs font-medium text-error">
          {expenseError}
        </p>
      )}
      <div className="sm:col-span-2 flex justify-end gap-2">
        <Button variant="text" onClick={resetExpenseForm}>
          Annuler
        </Button>
        <Button onClick={handleSaveExpense}>{editingExpenseId ? 'Enregistrer la charge' : 'Ajouter la charge'}</Button>
      </div>
    </div>
  );
};
