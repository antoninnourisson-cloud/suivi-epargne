// Fiche d'un compte : détenu à l'étranger ou non (déclaration 3916).
import { AccountType } from '../../../types';
import { SegmentedButton } from '../../ui';
import { sectionClass } from './sectionClass';
import type { AccountDraft } from './useAccountDraft';

export const AbroadSection = ({ draft }: { draft: AccountDraft }) => {
  const { type, heldAbroadValue, setHeldAbroad, abroadToCheck, touch } = draft;
  return (
    <div className={sectionClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-on-surface">Compte détenu à l'étranger ?</p>
        <SegmentedButton<'yes' | 'no' | 'unset'>
          label="Compte détenu à l'étranger"
          options={[
            { value: 'yes', label: 'Oui' },
            { value: 'no', label: 'Non' },
          ]}
          value={heldAbroadValue === undefined ? 'unset' : heldAbroadValue ? 'yes' : 'no'}
          onChange={v => {
            setHeldAbroad(v === 'yes');
            touch('heldAbroad');
          }}
        />
      </div>
      <p className="text-xs text-on-surface-variant">
        {type === AccountType.CRYPTO
          ? "Plateforme établie hors de France (Binance, Coinbase, Kraken… : vérifiez le pays dans leurs conditions). Le compte se déclare chaque année avec vos revenus (formulaire 3916-bis), même sans vente. Un portefeuille que vous gardez vous-même n'est pas concerné."
          : "Banque en ligne, néobanque ou courtier établi hors de France : si l'IBAN ne commence pas par FR, le compte est sûrement à l'étranger. Il se déclare chaque année avec vos revenus (formulaire 3916), même sans opération."}
      </p>
      {abroadToCheck && (
        <p className="text-xs font-medium text-on-surface">
          Pas encore précisé : l'aide à la déclaration vous demandera de vérifier ce compte.
        </p>
      )}
    </div>
  );
};
