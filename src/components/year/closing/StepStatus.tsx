// Pastille « Fait » ou « À faire » d'une étape ou d'une ligne de la clôture.
import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';

export const StepStatus: React.FC<{ done: boolean; small?: boolean }> = ({ done, small }) => {
  const size = small ? 'w-4 h-4' : 'w-6 h-6';
  return done ? (
    <>
      <CheckCircle2 className={`${size} shrink-0 text-primary`} aria-hidden="true" />
      <span className="sr-only">Fait : </span>
    </>
  ) : (
    <>
      <Circle className={`${size} shrink-0 text-outline`} aria-hidden="true" />
      <span className="sr-only">À faire : </span>
    </>
  );
};
