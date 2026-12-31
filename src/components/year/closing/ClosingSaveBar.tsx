// Barre du bas : message, ce qu'il reste à enregistrer et « Enregistrer mes saisies ».
import React from 'react';
import { Check } from 'lucide-react';
import { Button } from '../../ui';
import { saveHint, toTickNote } from './closingSave';
import type { ClosingForm } from './useYearClosingForm';

export const ClosingSaveBar: React.FC<{ form: ClosingForm }> = ({ form }) => {
  const { error, savedNote, restored, toTick } = form;
  const { somethingToSave } = form.pending;
  return (
    <div className="sticky bottom-0 px-4 sm:px-6 py-3 border-t border-outline-variant bg-surface-container-high">
      {error && (
        <p role="alert" className="mb-3 bg-error-container text-on-error-container p-3 rounded-xl text-sm font-medium">
          {error}
        </p>
      )}
      {/* Écran étroit : la phrase passe au-dessus du bouton plutôt que de s'écraser à côté. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          id="closing-save-note"
          className="flex-1 basis-32 text-xs text-on-surface-variant"
          aria-live="polite"
          data-saved-note={savedNote ? '' : undefined}
        >
          {savedNote ?? saveHint(somethingToSave, restored)}
          {!savedNote && toTick.length > 0 && toTickNote(toTick)}
        </p>
        <Button
          onClick={() => form.save()}
          disabled={!somethingToSave}
          aria-describedby="closing-save-note"
          className="max-sm:h-12 shrink-0"
        >
          <Check className="w-4 h-4" aria-hidden="true" /> Enregistrer mes saisies
        </Button>
      </div>
    </div>
  );
};
