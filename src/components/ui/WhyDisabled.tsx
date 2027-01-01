// Pourquoi un bouton est inactif (AUDIT-UX-07) : la raison, écrite juste avant lui et lue avec lui. Tout
// bouton du kit inactif placé dedans s'y relie tout seul (aria-describedby). SEULE façon de le dire.
import React, { createContext, useContext, useId } from 'react';

const ReasonId = createContext<string | undefined>(undefined);
/** La raison écrite autour de ce bouton, s'il y en a une. */
export const useReasonId = (): string | undefined => useContext(ReasonId);

interface WhyDisabledProps {
  /** Ce qu'il faut faire : « Choisissez une date pour continuer. » Rien : tous les boutons marchent. */
  reason: string | null | undefined | false;
  children: React.ReactNode;
  className?: string;
}

export const WhyDisabled: React.FC<WhyDisabledProps> = ({
  reason,
  children,
  className = 'mb-2 text-sm text-on-surface-variant',
}) => {
  const id = useId();
  return (
    <ReasonId value={reason ? id : undefined}>
      {reason && (
        <p id={id} className={className}>
          {reason}
        </p>
      )}
      {children}
    </ReasonId>
  );
};
