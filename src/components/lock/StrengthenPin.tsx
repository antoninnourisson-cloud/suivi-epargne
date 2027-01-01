// Étape « Renforcez votre code », proposée après un ancien code court.
import React from 'react';
import { PIN_MIN_DIGITS } from '../../services/appLockService';
import { CreatePin } from './CreatePin';

export const StrengthenPin: React.FC<{
  titleRef: React.Ref<HTMLHeadingElement>;
  onDone: () => void;
  onLater: () => void;
}> = ({ titleRef, onDone, onLater }) => (
  <CreatePin
    onDone={onDone}
    onCancel={onLater}
    cancelLabel="Plus tard"
    intro={
      <>
        <h2 ref={titleRef} tabIndex={-1} className="text-lg font-medium text-on-surface mb-2 outline-none">
          Renforcez votre code : {PIN_MIN_DIGITS} chiffres au moins
        </h2>
        <p className="text-sm text-on-surface-variant mb-4">
          Votre code actuel est court : il se devine vite si quelqu'un copie les données de ce téléphone. Le nouveau le
          remplace. Vous pouvez aussi le faire plus tard dans les Paramètres.
        </p>
      </>
    }
  />
);
