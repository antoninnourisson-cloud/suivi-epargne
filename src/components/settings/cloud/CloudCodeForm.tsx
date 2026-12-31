// Cadre commun des modes où l'on retape le code de secours : champ, message, bouton et « Annuler ».
import React from 'react';
import { Button, TextField } from '../../ui';

export interface CodeFormProps {
  codeInput: string;
  onCodeChange: (value: string) => void;
  error: string | null;
  busy: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

export const CloudCodeForm: React.FC<
  Pick<CodeFormProps, 'codeInput' | 'onCodeChange' | 'error' | 'busy' | 'onCancel'> & {
    supporting: string;
    /** Bouton principal du mode. */
    action: React.ReactNode;
    children?: React.ReactNode;
  }
> = ({ codeInput, onCodeChange, error, busy, onCancel: reset, supporting, action, children }) => (
  <div className="mt-3 rounded-xl border border-outline-variant p-4 space-y-3">
    {children}
    <TextField
      label="Code de secours"
      value={codeInput}
      onChange={e => onCodeChange(e.target.value)}
      autoComplete="off"
      spellCheck={false}
      placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
      className="font-code"
      error={error ?? undefined}
      supporting={supporting}
    />
    <div className="flex flex-wrap gap-2">
      {action}
      <Button variant="text" onClick={reset} disabled={busy}>
        Annuler
      </Button>
    </div>
  </div>
);
