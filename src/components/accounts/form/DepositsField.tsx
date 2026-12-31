// Fiche d'un placement : les versements cumulés, la plus-value et la place restante.
import { AccountType, type FiscalConfig } from '../../../types';
import { NumberInput } from '../../NumberInput';
import { depositRoom } from '../../../lib/finance';
import { formatEUR } from '../../../lib/format';
import { latentGain } from '../../../lib/accountDraft';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const DepositsField = ({ draft, fiscalConfig }: { draft: AccountDraft; fiscalConfig: FiscalConfig }) => {
  const { type, totalAmount, totalDepositsVal, setTotalDepositsVal, depositsUnreadable, setDepositsUnreadable, touch } =
    draft;
  return (
    <TextField
      className="md:col-span-2"
      label="Versements cumulés"
      supporting={
        depositsUnreadable === undefined && totalDepositsVal !== null && totalAmount > 0 ? (
          <>
            Plus-value latente :{' '}
            <b className="font-medium">{formatEUR(latentGain(totalAmount, totalDepositsVal), 0)}</b>
            {type === AccountType.PEA && (
              <>
                {' '}
                · reste {formatEUR(
                  depositRoom({ type, totalAmount, totalDeposits: totalDepositsVal }, fiscalConfig),
                )}{' '}
                de versements possibles
              </>
            )}
          </>
        ) : (
          "Ce que vous avez versé, hors gains (voir votre relevé). Sert au calcul exact de l'impôt en cas de retrait et du gain."
        )
      }
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={totalDepositsVal ?? Number.NaN}
          min={0}
          unreadableExample="4 000"
          suffix="€"
          placeholder="Inconnu"
          onChange={v => {
            setDepositsUnreadable(undefined);
            setTotalDepositsVal(v);
            touch('totalDeposits');
          }}
          proposal={{
            typed: totalDepositsVal !== null,
            unreadable: depositsUnreadable,
            onEmpty: () => {
              setDepositsUnreadable(undefined);
              setTotalDepositsVal(null);
              touch('totalDeposits');
            },
            onUnreadable: text => {
              setDepositsUnreadable(text);
              touch('totalDeposits');
            },
          }}
          className={`${p.className} tabular-nums`}
        />
      )}
    />
  );
};
