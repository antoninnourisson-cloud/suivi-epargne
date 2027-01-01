// Une colonne de montants : des centimes partout, ou nulle part. `DataTable` s'en sert pour chaque colonne qui
// donne `amount` ; une liste alignée à droite (avec ou sans total) s'enveloppe dans `SameDecimals`.
import React, { useContext } from 'react';
import { columnDecimals, type EurDecimals } from '../../lib/format';

const ColumnDecimals = React.createContext<EurDecimals>('auto');

/** Décimales voulues par la colonne où l'on se trouve ('auto' ailleurs). */
export const useColumnDecimals = (): EurDecimals => useContext(ColumnDecimals);

/** `amounts` : tous les montants de la colonne, total compris. Leurs `MoneyText` s'accordent. */
export const SameDecimals: React.FC<{
  amounts: readonly (number | null | undefined)[];
  children: React.ReactNode;
}> = ({ amounts, children }) => <ColumnDecimals value={columnDecimals(amounts)}>{children}</ColumnDecimals>;
