// Fiche d'un compte : « Enregistrer » (et pourquoi il est inactif), « Annuler ».
import { Button, WhyDisabled } from '../../ui';

export const FormActions = ({ whyDisabled, onCancel }: { whyDisabled: string | null; onCancel?: () => void }) => {
  return (
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:static flex justify-end items-center gap-3 bg-surface-container-lowest/95 dark:bg-surface-container-low/95 py-3 -mx-2 px-2 rounded-xl">
      <WhyDisabled reason={whyDisabled} className="flex-1 min-w-0 text-sm text-on-surface-variant">
        {onCancel && (
          <Button type="button" variant="text" onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button type="submit" className="px-10" disabled={whyDisabled !== null}>
          Enregistrer
        </Button>
      </WhyDisabled>
    </div>
  );
};
