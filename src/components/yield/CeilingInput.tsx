// Saisie du plafond épargne retraite, pour la carte PER.
import React, { useState } from 'react';
import { NumberInput } from '../NumberInput';
import { Button, TextField } from '../ui';

/** Saisie du plafond épargne retraite lu sur l'avis d'impôt. */
export const CeilingInput: React.FC<{
  year: number;
  current?: number;
  onSave: (amount: number | undefined) => void;
}> = ({ year, current, onSave }) => {
  const [value, setValue] = useState<number>(current ?? Number.NaN);
  const [unreadable, setUnreadable] = useState(false);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <TextField
        className="w-64 max-w-full"
        label={`Plafond épargne retraite ${year} (avis d'impôt)`}
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            value={value}
            onChange={setValue}
            onUnreadableChange={setUnreadable}
            min={0}
            suffix="€"
            className={`${p.className} tabular-nums`}
          />
        )}
      />
      <Button
        type="button"
        variant="tonal"
        className="h-14"
        disabled={unreadable}
        aria-describedby={unreadable ? 'ceiling-why' : undefined}
        onClick={() => onSave(value > 0 ? value : undefined)}
      >
        Enregistrer
      </Button>
      {unreadable && (
        <p id="ceiling-why" className="basis-full text-sm text-on-surface-variant">
          Corrigez ce montant pour l'enregistrer.
        </p>
      )}
    </div>
  );
};
