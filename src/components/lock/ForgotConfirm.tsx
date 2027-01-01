// Étape « Retirer le verrou » (délai écoulé), avec le choix pour les modifications pas sur Drive.
import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '../ui';

export const ForgotConfirm: React.FC<{
  titleRef: React.Ref<HTMLHeadingElement>;
  hasUnsyncedChanges: boolean;
  discardUnsynced: boolean;
  onDiscardChange: (discard: boolean) => void;
  forgetting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}> = ({
  titleRef: forgotTitleRef,
  hasUnsyncedChanges,
  discardUnsynced,
  onDiscardChange: setDiscardUnsynced,
  forgetting,
  onCancel: closeForgot,
  onConfirm: confirmForgot,
}) => (
  <section aria-labelledby="lock-forgot-title" className="text-left">
    <h2
      id="lock-forgot-title"
      ref={forgotTitleRef}
      tabIndex={-1}
      className="text-lg font-medium text-on-surface mb-2 outline-none"
    >
      Retirer le verrou
    </h2>
    <p className="text-sm text-on-surface-variant mb-3">Voici ce qui va se passer :</p>
    <ol className="list-decimal pl-5 space-y-1.5 text-sm text-on-surface mb-3">
      <li>Pécule ferme la session de cet appareil et efface ce qu'il y garde (clé Gemini, préférences d'affichage).</li>
      <li>Vous vous reconnectez avec Google : il faudra choisir votre compte et redonner votre accord.</li>
      <li>
        Une fois vos données chargées depuis Drive, le verrou est retiré. Vous pourrez en définir un nouveau dans
        Paramètres.
      </li>
    </ol>
    <p className="text-sm text-on-surface-variant mb-4">Vos données restent intactes sur votre Drive.</p>

    {hasUnsyncedChanges && (
      <div
        role="radiogroup"
        aria-labelledby="lock-unsynced-title"
        className="mb-4 rounded-2xl bg-attention-container text-on-attention-container p-4 text-sm"
      >
        <p id="lock-unsynced-title" className="font-medium mb-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          Des modifications faites sur cet appareil ne sont pas encore sur Drive.
        </p>
        <label className="flex items-start gap-3 mb-2 cursor-pointer">
          <input
            type="radio"
            name="lock-unsynced"
            className="mt-1 accent-current"
            checked={!discardUnsynced}
            onChange={() => setDiscardUnsynced(false)}
          />
          <span>
            <span className="font-medium">Les garder sur cet appareil</span>
            <br />
            Dans une copie chiffrée, proposée après votre reconnexion avec ce compte Google.
          </span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="radio"
            name="lock-unsynced"
            className="mt-1 accent-current"
            checked={discardUnsynced}
            onChange={() => setDiscardUnsynced(true)}
          />
          <span>
            <span className="font-medium">Les effacer</span>
            <br />
            Elles seront perdues.
          </span>
        </label>
      </div>
    )}

    <div className="flex flex-wrap justify-end gap-2">
      <Button
        variant="text"
        onClick={() => {
          if (!forgetting) closeForgot();
        }}
        aria-disabled={forgetting || undefined}
      >
        Annuler
      </Button>
      <Button
        variant="danger"
        onClick={() => {
          void confirmForgot();
        }}
        aria-busy={forgetting || undefined}
      >
        {forgetting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {hasUnsyncedChanges && discardUnsynced ? 'Effacer et me déconnecter' : 'Me déconnecter'}
      </Button>
    </div>
  </section>
);
