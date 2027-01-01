// « L'essentiel en dix secondes » : une phrase en tête de l'Accueil, à la première ouverture du
// jour seulement. Se ferme d'un toucher, se coupe dans Paramètres › Affichage.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { lsGet, lsSet } from '../../lib/storage';
import { storageKey } from '../../lib/storageKeys';
import { IconButton, Notice } from '../ui';

const SHOWN_KEY = storageKey('dailyBriefShown');
const OFF_KEY = storageKey('dailyBriefOff');
export const dailyBriefOn = (): boolean => lsGet(OFF_KEY) !== '1';
export const setDailyBrief = (on: boolean): void => lsSet(OFF_KEY, on ? '0' : '1');

export const DailyBrief: React.FC<{ today: string; text: string }> = ({ today, text }) => {
  const [open, setOpen] = useState(() => dailyBriefOn() && lsGet(SHOWN_KEY) !== today);
  useEffect(() => {
    if (open) lsSet(SHOWN_KEY, today);
  }, [open, today]);
  if (!open) return null;
  return (
    <Notice
      tone="good"
      size="lg"
      icon={null}
      action={
        <IconButton
          icon={X}
          label="Fermer l'essentiel du jour"
          onClick={() => setOpen(false)}
          className="-my-3 -mr-3"
        />
      }
    >
      {text}
    </Notice>
  );
};
