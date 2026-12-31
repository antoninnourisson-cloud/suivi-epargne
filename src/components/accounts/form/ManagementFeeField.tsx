// Fiche d'un compte : les frais de gestion annuels d'un placement.
import { NumberInput } from '../../NumberInput';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const ManagementFeeField = ({ draft }: { draft: AccountDraft }) => {
  const { managementFeeVal, setManagementFeeVal, feeUnreadable, setFeeUnreadable, touch } = draft;
  return (
    <TextField
      label="Frais de gestion annuels"
      supporting="Facultatif. Le taux servi d'un fonds euros est déjà net de frais : laissez vide. Pour des unités de compte, indiquez les frais du contrat (souvent 0,5 à 0,85 %)."
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={managementFeeVal ?? Number.NaN}
          min={0}
          max={10}
          maxMessage="Les frais de gestion doivent être compris entre 0 et 10 %."
          unreadableExample="0,6"
          decimals={4}
          suffix="%"
          placeholder="0"
          onChange={v => {
            setFeeUnreadable(undefined);
            setManagementFeeVal(v);
            touch('managementFee');
          }}
          proposal={{
            typed: managementFeeVal !== null,
            unreadable: feeUnreadable,
            onEmpty: () => {
              setFeeUnreadable(undefined);
              setManagementFeeVal(null);
              touch('managementFee');
            },
            onUnreadable: text => {
              setFeeUnreadable(text);
              touch('managementFee');
            },
          }}
          className={`${p.className} tabular-nums`}
        />
      )}
    />
  );
};
