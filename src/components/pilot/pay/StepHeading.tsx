// Titre d'une étape du rituel « J'ai reçu ma paie » : « Étape 1 sur 2 », titre et fermeture.
import React from 'react';
import { X } from 'lucide-react';
import { IconButton } from '../../ui';

export const StepHeading: React.FC<{
  text: string;
  stepIndex: number;
  stepCount: number;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}> = ({ text, stepIndex, stepCount, headingRef, onClose }) => (
  <div className="flex items-start justify-between gap-3 mb-4">
    <div className="min-w-0">
      <p className="text-xs font-medium text-on-surface-variant">
        Étape {stepIndex} sur {stepCount}
      </p>
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-normal text-on-surface outline-none">
        {text}
      </h2>
    </div>
    <IconButton icon={X} label="Fermer sans enregistrer" onClick={onClose} className="-mr-2 -mt-1" />
  </div>
);
