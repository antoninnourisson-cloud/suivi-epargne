// Fiche d'un compte : les dates selon le type, et « Argent bloqué ».
import { AccountType } from '../../../types';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

const checkboxRow = 'flex items-start gap-3 min-h-12 py-2 text-sm text-on-surface cursor-pointer';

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
        <label className={checkboxRow}>
          <input
            type="checkbox"
            className="mt-0.5 w-5 h-5 shrink-0 accent-primary"
            checked={blocked}
            onChange={e => {
              setBlocked(e.target.checked);
              touch('blocked');
            }}
          />
          <span>
            <span className="font-medium">Argent bloqué</span> : il ne peut pas être retiré pour l'instant (compté à
            part dans « Bloqué » sur l'Accueil).
          </span>
        </label>
      )}
    </>
  );
};
