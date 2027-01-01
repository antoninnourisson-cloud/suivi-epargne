// Mode « restaurer » : choisir la copie, retaper le code, déchiffrer.
import React from 'react';
import { Button, WhyDisabled } from '../../ui';
import { longDay } from '../../../lib/format';
import { CloudCodeForm, type CodeFormProps } from './CloudCodeForm';

export const CloudRestoreForm: React.FC<
  CodeFormProps & { dates: string[] | null; restoreDate: string; onDateChange: (date: string) => void }
> = ({ dates, restoreDate, onDateChange, onSubmit, ...form }) => (
  <CloudCodeForm
    {...form}
    supporting="Le déchiffrement a lieu sur cet appareil ; le code n'est pas envoyé."
    action={
      <WhyDisabled
        reason={
          !form.busy &&
          (!restoreDate
            ? 'Choisissez la copie à restaurer.'
            : !form.codeInput.trim() && 'Retapez votre code pour ouvrir la copie.')
        }
      >
        <Button onClick={onSubmit} disabled={form.busy || !form.codeInput.trim() || !restoreDate}>
          {form.busy ? 'Déchiffrement…' : 'Déchiffrer et restaurer'}
        </Button>
      </WhyDisabled>
    }
  >
    {dates && (
      <div>
        <label htmlFor="cloud-restore-date" className="block text-sm font-medium text-on-surface-variant mb-1.5">
          Copie à restaurer
        </label>
        <select
          id="cloud-restore-date"
          value={restoreDate}
          onChange={e => onDateChange(e.target.value)}
          className="w-full h-14 px-4 rounded-xs bg-transparent border border-outline text-base text-on-surface"
        >
          {dates.map(d => (
            <option key={d} value={d}>
              {longDay(d)}
            </option>
          ))}
        </select>
      </div>
    )}
  </CloudCodeForm>
);
