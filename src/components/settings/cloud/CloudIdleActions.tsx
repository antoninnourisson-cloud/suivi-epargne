// Boutons proposés au repos, selon que la sauvegarde est activée ou non sur cet appareil.
import React from 'react';
import { Trash2, ShieldCheck, CloudUpload, CloudDownload, KeyRound } from 'lucide-react';
import { Button } from '../../ui';

export const CloudIdleActions: React.FC<{
  enrolled: boolean;
  maybeCopies: boolean;
  busy: boolean;
  onSendNow: () => void;
  onCheck: () => void;
  onRestore: () => void;
  onDisable: () => void;
  onEnable: () => void;
  onJoin: () => void;
}> = ({
  enrolled,
  maybeCopies,
  busy,
  onSendNow: sendNow,
  onCheck,
  onRestore: startRestore,
  onDisable: disable,
  onEnable: startEnable,
  onJoin,
}) => (
  <div className="mt-3 flex flex-wrap gap-2">
    {enrolled ? (
      <>
        <Button variant="tonal" onClick={sendNow} disabled={busy}>
          <CloudUpload className="w-4 h-4" aria-hidden="true" /> Envoyer maintenant
        </Button>
        <Button variant="outlined" onClick={onCheck} disabled={busy}>
          <KeyRound className="w-4 h-4" aria-hidden="true" /> Essayer la sauvegarde
        </Button>
        {maybeCopies && (
          <Button variant="outlined" onClick={startRestore} disabled={busy}>
            <CloudDownload className="w-4 h-4" aria-hidden="true" /> Restaurer
          </Button>
        )}
        <Button variant="text" onClick={disable} disabled={busy}>
          <Trash2 className="w-4 h-4" aria-hidden="true" /> Désactiver
        </Button>
      </>
    ) : (
      <>
        <Button variant="tonal" onClick={startEnable} disabled={busy}>
          <ShieldCheck className="w-4 h-4" aria-hidden="true" /> Activer
        </Button>
        {maybeCopies && (
          <Button variant="outlined" onClick={onJoin} disabled={busy}>
            <KeyRound className="w-4 h-4" aria-hidden="true" /> J'ai déjà un code de secours
          </Button>
        )}
        {maybeCopies && (
          <Button variant="outlined" onClick={startRestore} disabled={busy}>
            <CloudDownload className="w-4 h-4" aria-hidden="true" /> Restaurer
          </Button>
        )}
      </>
    )}
  </div>
);
