// « Lire le relevé » d'un compte, et ce que la dernière lecture en a dit.
import React from 'react';
import { Loader2, ScanText } from 'lucide-react';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';
import { Button } from '../../ui';
import { stillFilled } from '../closingDrafts';
import type { StatementReader } from './useStatementReading';
import type { ClosingForm } from './useYearClosingForm';

/** Ce que la lecture d'un relevé a dit de ce compte. */
const ReadNoteView: React.FC<{ form: ClosingForm; accountId: string }> = ({ form, accountId }) => {
  const { entry } = form;
  const note = entry.notes[accountId];
  return note ? (
    <div aria-live="polite" data-read-note={accountId} className="space-y-1">
      {note.summary && <p className="text-sm text-on-surface">{note.summary}</p>}
      {note.warnings.map(w => (
        <p key={w} role="alert" className="text-sm font-medium text-error">
          {w}
        </p>
      ))}
      {note.error && (
        <p role="alert" className="text-sm font-medium text-error">
          {note.error}
          {stillFilled(entry, accountId) && ' Les montants déjà lus restent en place.'}
        </p>
      )}
    </div>
  ) : null;
};

export const StatementReading: React.FC<{ form: ClosingForm; line: ClosingValueLine; reader: StatementReader }> = ({
  form,
  line: l,
  reader,
}) => (
  <>
    {reader.apiKey && (
      <div>
        <Button
          variant="text"
          className="-ml-3 max-sm:h-12"
          disabled={reader.reading !== null}
          aria-label={`Lire le relevé, ${l.name}`}
          onClick={() => {
            reader.pick(l);
          }}
        >
          {reader.reading === l.accountId ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <ScanText className="w-4 h-4" aria-hidden="true" />
          )}
          {reader.reading === l.accountId ? 'Lecture du relevé…' : 'Lire le relevé'}
        </Button>
      </div>
    )}
    <ReadNoteView form={form} accountId={l.accountId} />
  </>
);
