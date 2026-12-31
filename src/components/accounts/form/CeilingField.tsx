// Fiche d'un compte : le plafond personnel, jamais au-dessus du plafond légal.
import { AccountType } from '../../../types';
import { NumberInput } from '../../NumberInput';
import { formatNumber, legalEUR } from '../../../lib/format';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const CeilingField = ({ draft }: { draft: AccountDraft }) => {
  const { type, ceiling, setCeiling, legal, ceilingAboveLaw, setFieldUnreadable, touch } = draft;
  return (
    <TextField
      label={legal > 0 ? 'Plafond personnel (facultatif)' : 'Plafond (facultatif)'}
      error={
        ceilingAboveLaw
          ? `La loi s'arrête à ${legalEUR(legal)}. Si ce plafond a changé, corrigez-le dans Paramètres.`
          : undefined
      }
      supporting={
        legal > 0
          ? `Vide : plafond légal, ${legalEUR(legal)}, suivi tout seul s'il change.${type === AccountType.PEL || type === AccountType.CEL ? ` Il porte sur les versements ; les intérêts peuvent le dépasser.${type === AccountType.PEL ? ' Pécule ne compte pas ceux que vous avez notés.' : ''}` : ''}`
          : undefined
      }
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={ceiling ?? NaN}
          emptyBehavior="none"
          placeholder={legal > 0 ? formatNumber(legal) : undefined}
          onUnreadableChange={bad => setFieldUnreadable('ceiling', bad)}
          onChange={v => {
            setCeiling(Number.isNaN(v) ? null : v);
            touch('ceiling');
          }}
          min={0}
          suffix="€"
          className={`${p.className} tabular-nums`}
        />
      )}
    />
  );
};
