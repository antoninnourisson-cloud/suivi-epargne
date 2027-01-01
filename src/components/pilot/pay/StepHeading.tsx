// Titre d'une étape du rituel « J'ai reçu ma paie » : « Étape 1 sur 2 », titre et fermeture.
import React from 'react';
import { SheetHeader } from '../../ui';

export const StepHeading: React.FC<{
  text: string;
  stepIndex: number;
  stepCount: number;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}> = ({ text, stepIndex, stepCount, headingRef, onClose }) => (
  <SheetHeader
    overline={`Étape ${stepIndex} sur ${stepCount}`}
    title={text}
    titleRef={headingRef}
    onClose={onClose}
    closeLabel="Fermer sans enregistrer"
  />
);
