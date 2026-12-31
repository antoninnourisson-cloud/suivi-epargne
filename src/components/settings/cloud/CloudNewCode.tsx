// Mode « nouveau code » : le code de secours, montré une seule fois.
import React from 'react';
import { Copy } from 'lucide-react';
import { Button } from '../../ui';
import { Notice } from '../SettingsCard';
import { DownloadCodeButton } from '../RecoveryCodeCheck';

export const CloudNewCode: React.FC<{
  code: string;
  hasCopies: boolean;
  copied: boolean;
  busy: boolean;
  onCopy: () => void;
  onSaved: () => void;
  onCancel: () => void;
}> = ({ code: newCode, hasCopies, copied, busy, onCopy: copyCode, onSaved, onCancel: reset }) => (
  <Notice tone="warning" className="mt-3 p-4!">
    <p className="text-sm font-medium">Votre code de secours</p>
    <p
      className="mt-2 font-code text-base sm:text-lg font-medium tracking-wider text-on-surface break-all select-all"
      data-testid="recovery-code"
    >
      {newCode}
    </p>
    <p className="mt-2">
      Notez-le ou rangez-le dans un gestionnaire de mots de passe,{' '}
      <strong className="font-medium">hors de cet appareil</strong>. Il ne sera{' '}
      <strong className="font-medium">plus jamais affiché</strong> et n'est enregistré nulle part : sans lui, les copies
      de secours sont illisibles, pour vous comme pour le serveur.
      {hasCopies && ' Les copies déjà sur le serveur restent lisibles avec votre ancien code seulement.'}
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant="outlined" onClick={copyCode}>
        <Copy className="w-4 h-4" aria-hidden="true" /> {copied ? 'Copié' : 'Copier'}
      </Button>
      <DownloadCodeButton code={newCode} />
      <Button onClick={onSaved} disabled={busy}>
        Je l'ai mis en lieu sûr
      </Button>
      <Button variant="text" onClick={reset} disabled={busy}>
        Annuler
      </Button>
    </div>
  </Notice>
);
