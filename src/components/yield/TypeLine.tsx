// Type d'un compte sous son nom, seulement quand le nom ne le dit pas déjà (« Livret A » en « Livret A »).
import React from 'react';
import type { SavingsAccount } from '../../types';
import { typeBesideName } from '../../lib/accountTypeNames';

export const TypeLine: React.FC<{ account: Pick<SavingsAccount, 'name' | 'type'> }> = ({ account }) => {
  const type = typeBesideName(account);
  return type ? <span className="block text-xs font-normal text-on-surface-variant">{type}</span> : null;
};
