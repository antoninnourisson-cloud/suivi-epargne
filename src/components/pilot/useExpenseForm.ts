// Saisie des charges fixes : ajouter, modifier, supprimer (avec « Annuler »).
import React, { useState, useId, useRef } from 'react';
import type { Expense } from '../../types';
import { useUndoableRemove } from '../Toast';
import { focusAfterRemoval } from '../focusAfterRemoval';
import { expenseProblem, withSavedExpense } from './pilotModel';

export type ExpenseFormState = ReturnType<typeof useExpenseForm>;

export const useExpenseForm = (
  expenses: Expense[],
  onUpdateExpenses: React.Dispatch<React.SetStateAction<Expense[]>>,
) => {
  const removeWithUndo = useUndoableRemove();
  // Après la suppression d'une charge, le focus va sur la charge voisine (sinon sur le titre).
  const expenseListRef = useRef<HTMLUListElement>(null);
  const expensesTitleId = useId();
  const removeExpense = (e: Expense, index: number) => {
    removeWithUndo(expenses, e, onUpdateExpenses, `Charge « ${e.name} » supprimée`);
    focusAfterRemoval(
      () => expenseListRef.current,
      index,
      () => document.getElementById(expensesTitleId),
    );
  };

  // UX State pour ajout ou modification d'une charge fixe
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [newExpenseName, setNewExpenseName] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState<number | null>(null);
  const [expenseUnreadable, setExpenseUnreadable] = useState<string | undefined>();
  const [expenseError, setExpenseError] = useState<string | null>(null);

  const resetExpenseForm = () => {
    setNewExpenseName('');
    setNewExpenseAmount(null);
    setExpenseUnreadable(undefined);
    setExpenseError(null);
    setEditingExpenseId(null);
    setIsAddingExpense(false);
  };

  const startEditExpense = (e: Expense) => {
    setEditingExpenseId(e.id);
    setNewExpenseName(e.name);
    setNewExpenseAmount(e.amount);
    setExpenseUnreadable(undefined);
    setExpenseError(null);
    setIsAddingExpense(true);
  };

  const handleSaveExpense = () => {
    const problem = expenseProblem(newExpenseName, newExpenseAmount, expenseUnreadable);
    if (problem) {
      if (problem.message) setExpenseError(problem.message);
      return;
    }
    if (newExpenseAmount === null) return;
    onUpdateExpenses(
      withSavedExpense(expenses, editingExpenseId, newExpenseName, newExpenseAmount, () => crypto.randomUUID()),
    );
    resetExpenseForm();
  };

  return {
    expenseListRef,
    expensesTitleId,
    removeExpense,
    isAddingExpense,
    setIsAddingExpense,
    editingExpenseId,
    newExpenseName,
    setNewExpenseName,
    newExpenseAmount,
    setNewExpenseAmount,
    expenseUnreadable,
    setExpenseUnreadable,
    expenseError,
    setExpenseError,
    resetExpenseForm,
    startEditExpense,
    handleSaveExpense,
  };
};
