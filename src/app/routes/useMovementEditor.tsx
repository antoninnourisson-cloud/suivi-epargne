// « Corriger » un mouvement, depuis Mouvements comme depuis la fiche d'un compte : la même feuille.
import { useState } from 'react';
import { EditMovementSheet } from '../../components/journal/EditMovementSheet';
import type { RouteContext } from './context';

export const useMovementEditor = ({ data, actions }: Pick<RouteContext, 'data' | 'actions'>) => {
  const [target, setTarget] = useState<{ accountId: string; movementId: string } | null>(null);
  const account = data.doc.accounts.find(a => a.id === target?.accountId);
  const movement = account?.movements.find(m => m.id === target?.movementId);
  return {
    openEditor: (accountId: string, movementId: string) => setTarget({ accountId, movementId }),
    editor: account && movement && (
      <EditMovementSheet
        key={movement.id}
        state={data.doc}
        account={account}
        movement={movement}
        onClose={() => setTarget(null)}
        onSave={actions.editMovement}
      />
    ),
  };
};
