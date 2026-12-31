// Cases qui confirment un montant affiché : « Inchangé », « C'est juste ».
import React from 'react';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';
import type { ClosingForm } from './useYearClosingForm';

/** Case qui confirme le montant affiché à côté d'elle. */
export const ConfirmBox: React.FC<{
  label: string;
  name: string;
  checked: boolean;
  onToggle: (on: boolean) => void;
}> = ({ label, name, checked, onToggle }) => (
  <label className="flex items-center gap-2 h-14 text-sm text-on-surface cursor-pointer shrink-0">
    <input
      type="checkbox"
      className="w-5 h-5 accent-primary"
      checked={checked}
      onChange={e => onToggle(e.target.checked)}
      aria-label={`${label}, ${name}`}
    />
    {label}
  </label>
);

export const UnchangedBox: React.FC<{ form: ClosingForm; line: ClosingValueLine }> = ({ form, line: l }) => (
  <ConfirmBox
    label="Inchangé"
    name={l.name}
    checked={form.drafts.unchanged.includes(l.accountId)}
    onToggle={on => form.toggleUnchanged(l.accountId, on)}
  />
);
