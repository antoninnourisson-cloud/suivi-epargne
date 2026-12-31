// Ouverture du groupe « Paie habituelle », demandée depuis les Paramètres ou à la main.
import { useEffect, useState } from 'react';
import { OPEN_PAY_SETTINGS_EVENT, takePaySettingsRequest } from './paySettingsRequest';

export const usePaySettingsOpen = () => {
  // « Modifier : Pilotage › Paie habituelle » (Paramètres › Notifications) : le groupe Paie habituelle
  // s'ouvre, que le Pilotage vienne d'être monté ou soit déjà affiché.
  // La demande n'est retirée qu'une fois l'écran en place : React peut recommencer un affichage.
  const [incomeOpen, setIncomeOpen] = useState(false);
  useEffect(() => {
    const open = () => {
      if (takePaySettingsRequest()) setIncomeOpen(true);
    };
    open();
    window.addEventListener(OPEN_PAY_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_PAY_SETTINGS_EVENT, open);
  }, []);

  return [incomeOpen, setIncomeOpen] as const;
};
