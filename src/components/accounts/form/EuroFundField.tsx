// Fiche d'une assurance vie : la part placée en fonds euros.
import { NumberInput } from '../../NumberInput';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const EuroFundField = ({ draft }: { draft: AccountDraft }) => {
  const { euroFundPctVal, setEuroFundPctVal, euroFundUnreadable, setEuroFundUnreadable, touch } = draft;
  return (
    <TextField
      id="acc-eurofund"
      label="Part en fonds euros"
      supporting="Facultatif. Sur le fonds euros, les prélèvements sociaux sont déjà retenus chaque année : un retrait ne les redoit pas. 100 si tout est en fonds euros."
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={euroFundPctVal ?? Number.NaN}
          min={0}
          max={100}
          maxMessage="La part en fonds euros doit être comprise entre 0 et 100 %."
          unreadableExample="100"
          suffix="%"
          placeholder="100"
          onChange={v => {
            setEuroFundUnreadable(undefined);
            setEuroFundPctVal(v);
            touch('euroFundPct');
          }}
          proposal={{
            typed: euroFundPctVal !== null,
            unreadable: euroFundUnreadable,
            onEmpty: () => {
              setEuroFundUnreadable(undefined);
              setEuroFundPctVal(null);
              touch('euroFundPct');
            },
            onUnreadable: text => {
              setEuroFundUnreadable(text);
              touch('euroFundPct');
            },
          }}
          className={`${p.className} tabular-nums`}
        />
      )}
    />
  );
};
