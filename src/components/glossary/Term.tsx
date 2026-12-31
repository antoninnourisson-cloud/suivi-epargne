// Mot de finance dans une phrase : souligné en pointillé, il ouvre son explication. Pas de zone
// de toucher élargie : elle couvrirait le mot voisin.
import React, { useContext } from 'react';
import type { WordId } from '../../lib/glossary';
import { GlossaryContext } from './glossaryContext';

export const Term: React.FC<{ id: WordId; children: React.ReactNode }> = ({ id, children }) => {
  const open = useContext(GlossaryContext);
  if (!open) return <>{children}</>;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => open(id)}
      className="inline text-left font-[inherit] underline decoration-dotted decoration-from-font underline-offset-4 hover:decoration-solid"
    >
      {children}
    </button>
  );
};
