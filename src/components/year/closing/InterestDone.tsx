// Intérêts déjà réglés : montant tapé mis de côté, et « Corriger » quand rien n'a été crédité.
import React from 'react';
import { noInterestCheck, setClosingCheck } from '../../../lib/yearClosing';
import { setAsideCredited, type ClosingInterestLine } from '../../../lib/yearClosingSheet';
import type { GlobalAppData } from '../../../types';
import { Button } from '../../ui';
import type { ClosingForm } from './useYearClosingForm';

export const InterestDone: React.FC<{
  form: ClosingForm;
  line: ClosingInterestLine;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
}> = ({ form, line: l, onPatchConfig }) => {
  const { drafts, edit, touch, closings, year } = form;
  const aside = setAsideCredited(l, drafts);
  return (
    <>
      {aside !== undefined && (
        <div className="flex flex-wrap items-center gap-x-3 pl-6" data-set-aside={l.accountId}>
          <p className="text-sm text-on-surface">
            Montant tapé ({aside}) : il ne sera pas enregistré, à cause de cette coche.
          </p>
          <Button
            variant="text"
            className="-ml-3 max-sm:h-12"
            aria-label={`Effacer le montant tapé, ${l.name}`}
            onClick={() => edit('credited', l.accountId, null)}
          >
            Effacer
          </Button>
        </div>
      )}
      {l.none && (
        <Button
          variant="text"
          className="ml-3 max-sm:h-12"
          aria-label={`Corriger les intérêts, ${l.name}`}
          onClick={() => {
            touch('interest');
            onPatchConfig({
              yearClosings: setClosingCheck(closings, year, noInterestCheck(l.accountId), false),
            });
          }}
        >
          Corriger
        </Button>
      )}
    </>
  );
};
