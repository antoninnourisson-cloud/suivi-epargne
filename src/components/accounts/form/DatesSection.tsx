// Fiche d'un compte : les dates selon le type, et « Argent bloqué ».
import { AccountType } from '../../../types';
import { CheckboxRow, TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const DatesSection = ({ draft }: { draft: AccountDraft }) => {
  const {
    type,
    toRecover,
    openingDate,
    setOpeningDate,
    openingAhead,
    contractEndDate,
    setContractEndDate,
    blocked,
    setBlocked,
    touch,
  } = draft;
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {toRecover && (
          <TextField
            label="À réclamer le (facultatif)"
            type="date"
            value={contractEndDate}
            onChange={e => {
              setContractEndDate(e.target.value);
              touch('contractEndDate');
            }}
            supporting="Pécule vous le rappelle deux semaines avant, puis ce jour-là."
          />
        )}
        <TextField
          label={toRecover ? 'Versé le' : "Date d'ouverture"}
          type="date"
          value={openingDate}
          onChange={e => {
            setOpeningDate(e.target.value);
            touch('openingDate');
          }}
          error={openingAhead ? "Cette date n'est pas encore passée." : undefined}
        />
        {type === AccountType.PEE && (
          <TextField
            label="Fin du contrat"
            type="date"
            value={contractEndDate}
            onChange={e => {
              setContractEndDate(e.target.value);
              touch('contractEndDate');
            }}
          />
        )}
        {type === AccountType.COMPTE_A_TERME && (
          <TextField
            label="Échéance"
            type="date"
            value={contractEndDate}
            onChange={e => {
              setContractEndDate(e.target.value);
              touch('contractEndDate');
            }}
            supporting="Jusqu'à cette date, l'argent est compté comme bloqué."
          />
        )}
      </div>

      {type === AccountType.AUTRE && (
        <CheckboxRow
          checked={blocked}
          onChange={on => {
            setBlocked(on);
            touch('blocked');
          }}
        >
          <span className="font-medium">Argent bloqué</span> : il ne peut pas être retiré pour l'instant (compté à part
          dans « Bloqué » sur l'Accueil).
        </CheckboxRow>
      )}
    </>
  );
};
