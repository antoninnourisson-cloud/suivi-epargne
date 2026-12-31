// Fiche d'un placement : versements cumulés changés, correction du chiffre ou argent vraiment déplacé.
import { formatEUR } from '../../../lib/format';
import { SegmentedButton } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const DepositsChangeChoice = ({ draft }: { draft: AccountDraft }) => {
  const { depositsChange, setDepositsChange } = draft;
  const { depositsMoved, cash, valueMove, valueMoveSize } = draft.deposits;
  const cashText = formatEUR(cash, 2);
  return (
    <div className="md:col-span-2 space-y-2">
      <SegmentedButton
        label="Ce changement"
        value={depositsChange}
        onChange={setDepositsChange}
        options={[
          { value: 'correction', label: 'Correction du chiffre' },
          { value: 'cash', label: depositsMoved > 0 ? 'Vrai versement' : 'Vrai retrait' },
        ]}
      />
      <p role="status" className="text-sm text-on-surface-variant">
        {depositsChange === 'correction'
          ? "Ce chiffre est seulement corrigé : rien n'est ajouté à votre épargne, ni retiré."
          : depositsMoved > 0
            ? `Un versement de ${cashText} sera noté aujourd'hui et compté dans votre épargne.`
            : `Un retrait de ${cashText} sera noté aujourd'hui et déduit de votre épargne : il emporte aussi sa part de gains.`}
        {depositsChange === 'cash' &&
          valueMove !== 0 &&
          ` Avec le solde écrit plus haut, le placement aura ${valueMove > 0 ? 'gagné' : 'perdu'} ${formatEUR(valueMoveSize, 2)}.`}
      </p>
    </div>
  );
};
