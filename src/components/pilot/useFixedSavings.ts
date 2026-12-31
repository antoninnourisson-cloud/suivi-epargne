// Montant fixe d'épargne par paie : le choix « calculée ou fixe » et la saisie du montant.
import { useEffect, useRef, useState } from 'react';
import { wholeEuros } from './pilotModel';

export const useFixedSavings = (
  paydayAmount: number | undefined,
  setPaydayAmount: (paydayAmount: number | undefined) => void,
  computedTarget: number,
) => {
  // Montant fixe d'épargne : NumberInput (vide = retour au calcul, illisible = valeur précédente conservée et signalée).
  const [paydayLocal, setPaydayLocal] = useState<number | undefined>(paydayAmount);
  const [paydayUnreadable, setPaydayUnreadable] = useState<string | undefined>();
  const paydayBeforeFocusRef = useRef<number | undefined>(paydayAmount);
  const paydayFocusedRef = useRef(false);
  useEffect(() => {
    setPaydayLocal(paydayAmount);
    if (!paydayFocusedRef.current) {
      paydayBeforeFocusRef.current = paydayAmount;
      setPaydayUnreadable(undefined);
    }
  }, [paydayAmount]);

  // Épargne visée par paie : calculée, ou montant fixe (ex-« Montant » du rappel de paie).
  const [fixedMode, setFixedMode] = useState(paydayAmount !== undefined);
  useEffect(() => {
    if (paydayAmount !== undefined) setFixedMode(true);
  }, [paydayAmount]);
  const chooseSavingsMode = (mode: 'computed' | 'fixed') => {
    if (mode === 'computed') {
      setFixedMode(false);
      setPaydayLocal(undefined);
      setPaydayAmount(undefined);
      setPaydayUnreadable(undefined);
      return;
    }
    setFixedMode(true);
    if (paydayLocal === undefined) {
      // Le montant fixe part du calcul, arrondi à l'euro.
      const start = wholeEuros(computedTarget);
      setPaydayLocal(start);
      setPaydayAmount(start);
      setPaydayUnreadable(undefined);
    }
  };
  return {
    paydayLocal,
    setPaydayLocal,
    paydayUnreadable,
    setPaydayUnreadable,
    paydayBeforeFocusRef,
    paydayFocusedRef,
    fixedMode,
    chooseSavingsMode,
  };
};
