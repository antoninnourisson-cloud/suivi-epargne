// Fiche d'un compte, à la création : les raccourcis de type.
import { Chip } from '../../ui';
import { ACCOUNT_PRESETS } from '../../../lib/accountDraft';
import type { AccountDraft } from './useAccountDraft';

export const TypePresets = ({ draft }: { draft: AccountDraft }) => {
  const { type, applyPreset } = draft;
  return (
    <div>
      <p className="text-sm font-medium text-on-surface-variant mb-2">Type de compte</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Raccourcis de type de compte">
        {ACCOUNT_PRESETS.map(p => (
          <Chip
            key={p.type}
            selected={type === p.type}
            onClick={() => applyPreset(p.type, p.label)}
            className="max-sm:h-12"
          >
            {p.label}
          </Chip>
        ))}
      </div>
    </div>
  );
};
