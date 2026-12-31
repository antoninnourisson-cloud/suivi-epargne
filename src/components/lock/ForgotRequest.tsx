// Étape « Code oublié » : explication, puis demande de retrait différé.
import React from 'react';
import { Button } from '../ui';

export const ForgotRequest: React.FC<{
  titleRef: React.Ref<HTMLHeadingElement>;
  onCancel: () => void;
  onRequest: () => void;
}> = ({ titleRef: forgotTitleRef, onCancel: closeForgot, onRequest: submitRequest }) => (
  <section aria-labelledby="lock-forgot-title" className="text-left">
    <h2
      id="lock-forgot-title"
      ref={forgotTitleRef}
      tabIndex={-1}
      className="text-lg font-medium text-on-surface mb-2 outline-none"
    >
      Code oublié ou biométrie indisponible
    </h2>
    <p className="text-sm text-on-surface-variant mb-3">
      Pour protéger vos données, le verrou n'est jamais retiré sur place. Voici comment faire :
    </p>
    <ol className="list-decimal pl-5 space-y-1.5 text-sm text-on-surface mb-3">
      <li>
        Vous demandez le retrait. Il sera possible dans 24 heures, et pendant 7 jours. Vos autres appareils qui
        reçoivent les notifications de Pécule en sont prévenus. Si quelqu'un d'autre le demande à votre place, il suffit
        de déverrouiller Pécule pour l'annuler.
      </li>
      <li>
        Le moment venu, avec une connexion Internet (vos autres appareils doivent avoir été prévenus), Pécule ferme la
        session de cet appareil et efface ce qu'il y garde (clé Gemini, préférences d'affichage).
      </li>
      <li>Vous vous reconnectez avec Google : il faudra choisir votre compte et redonner votre accord.</li>
      <li>
        Une fois vos données chargées depuis Drive, le verrou est retiré. Vous pourrez en définir un nouveau dans
        Paramètres.
      </li>
    </ol>
    <p className="text-sm text-on-surface-variant mb-4">Vos données restent intactes sur votre Drive.</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="text" onClick={closeForgot}>
        Annuler
      </Button>
      <Button variant="filled" onClick={submitRequest}>
        Demander le retrait
      </Button>
    </div>
  </section>
);
