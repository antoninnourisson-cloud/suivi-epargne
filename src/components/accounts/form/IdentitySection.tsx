// Fiche d'un compte : nom, type, banque et fiscalité du type.
import { Info } from 'lucide-react';
import { AccountType } from '../../../types';
import { ACCOUNT_TYPE_LABELS } from '../../../lib/accountTypes';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const IdentitySection = ({ draft }: { draft: AccountDraft }) => {
  const { type, setType, name, setName, institution, setInstitution, toRecover, taxText, touch } = draft;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <TextField
        id="acc-name"
        className="md:col-span-2"
        label="Nom du compte"
        value={name}
        onChange={e => {
          setName(e.target.value);
          touch('name');
        }}
        placeholder={`${ACCOUNT_TYPE_LABELS[type]}${institution ? ` - ${institution}` : ''}`}
      />
      <TextField
        id="acc-type"
        label="Type"
        render={p => (
          <select
            id={p.id}
            aria-describedby="acc-type-tax"
            value={type}
            onChange={e => {
              setType(e.target.value as AccountType);
              touch('type');
            }}
            className={p.className}
          >
            {Object.values(AccountType).map(t => (
              <option key={t} value={t}>
                {ACCOUNT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        )}
      />
      <TextField
        id="acc-bank"
        label={toRecover ? "Qui garde l'argent *" : 'Banque *'}
        placeholder={toRecover ? 'Propriétaire, agence…' : undefined}
        value={institution}
        onChange={e => {
          setInstitution(e.target.value);
          touch('institution');
        }}
        required
        autoComplete="off"
      />
      <p id="acc-type-tax" className="md:col-span-2 text-xs text-on-surface-variant flex items-start gap-1.5 -mt-1">
        <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
        <span>{taxText}</span>
      </p>
    </div>
  );
};
