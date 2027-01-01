// Quitter une saisie commencée : la même question, que l'on passe par la croix, « Annuler », Échap ou
// le geste Retour. Sans saisie, on ferme tout de suite. Le voile, lui, ne ferme jamais une saisie
// commencée (`closeOnScrim` de Modal) : un toucher à côté n'est pas une intention.
import React, { useState } from 'react';
import { Dialog } from './Dialog';

interface CloseGuardOptions {
  /** Une saisie ou une lecture serait perdue. */
  dirty: boolean;
  onClose: () => void;
  title?: string;
  /** Ce qui sera perdu, et ce que le refaire demande. */
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface CloseGuard {
  /** Ferme, ou demande d'abord si une saisie est commencée. */
  close: () => void;
  /** Autre départ (étape précédente, autre fichier) : même question, puis `then`. */
  leave: (then: () => void) => void;
  /** La question, à rendre à côté de la fenêtre. */
  question: React.ReactElement;
}

export const useCloseGuard = ({
  dirty,
  onClose,
  title = 'Abandonner cette saisie ?',
  message = "Ce que vous avez saisi ici n'est pas enregistré et sera perdu.",
  confirmLabel = 'Abandonner',
  cancelLabel = 'Continuer la saisie',
}: CloseGuardOptions): CloseGuard => {
  const [pending, setPending] = useState<{ then: () => void } | null>(null);
  const leave = (then: () => void) => {
    if (dirty) setPending({ then });
    else then();
  };
  return {
    close: () => leave(onClose),
    leave,
    question: (
      <Dialog
        state={{
          open: pending !== null,
          kind: 'confirm',
          title,
          message,
          confirmLabel,
          cancelLabel,
          danger: true,
          onConfirm: () => pending?.then(),
        }}
        onClose={() => setPending(null)}
      />
    ),
  };
};

/**
 * La saisie a changé depuis l'ouverture (ou depuis que `from` a changé : un nouveau départ).
 * `value` : tout ce qui se saisit, comparé par son contenu.
 */
export const useChanged = (value: unknown, from = 0): boolean => {
  const now = JSON.stringify(value);
  const [start, setStart] = useState({ from, value: now });
  if (start.from !== from) {
    setStart({ from, value: now });
    return false;
  }
  return start.value !== now;
};
