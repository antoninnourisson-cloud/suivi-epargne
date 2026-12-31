// Fiche d'un compte : les étiquettes libres.
import { Tag, X } from 'lucide-react';
import { Button, TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const TagsSection = ({ draft }: { draft: AccountDraft }) => {
  const { tags, tagInput, setTagInput, addTag, removeTag } = draft;
  return (
    <div>
      <p className="text-sm font-medium text-on-surface-variant mb-2 flex items-center gap-1.5">
        <Tag className="w-4 h-4" aria-hidden="true" /> Étiquettes (libres)
      </p>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-2" aria-label="Étiquettes du compte">
          {tags.map(t => (
            <li
              key={t}
              className="inline-flex items-center gap-1 h-8 max-sm:h-12 pl-3 pr-1 rounded-sm border border-outline text-sm font-medium text-on-surface-variant"
            >
              {t}
              <button
                type="button"
                onClick={() => removeTag(t)}
                aria-label={`Retirer l'étiquette ${t}`}
                className="w-8 h-8 max-sm:w-11 max-sm:h-11 inline-flex items-center justify-center rounded-full hover:bg-on-surface/8"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <TextField
          className="flex-1"
          label="Nouvelle étiquette"
          value={tagInput}
          onChange={e => setTagInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag();
            }
          }}
          placeholder="Ex : Précaution, Voyage, Apport…"
          aria-describedby="acc-tags-help"
        />
        <Button type="button" variant="tonal" onClick={addTag} className="h-14">
          Ajouter
        </Button>
      </div>
      <p id="acc-tags-help" className="mt-1 px-4 text-xs text-on-surface-variant">
        Une étiquette par projet (voyage, apport…) : « Mes comptes » affiche le total mis de côté pour chacune.
      </p>
    </div>
  );
};
