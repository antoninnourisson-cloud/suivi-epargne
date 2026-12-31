// Étape « Renforcez votre code », proposée après un ancien code court.
import React from 'react';
import { PIN_MIN_DIGITS } from '../../services/appLockService';
import { PIN_MAX_LENGTH } from './lockText';
import { Button } from '../ui';

export const StrengthenPin: React.FC<{
  titleRef: React.Ref<HTMLHeadingElement>;
  newPin: string;
  onChange: (value: string) => void;
  saving: boolean;
  onSubmit: () => Promise<void>;
  onLater: () => void;
}> = ({
  titleRef: forgotTitleRef,
  newPin,
  onChange: setNewPin,
  saving: savingPin,
  onSubmit: submitStrongerPin,
  onLater: onUnlock,
}) => (
  <section aria-labelledby="lock-strengthen-title" className="text-left">
    <h2
      id="lock-strengthen-title"
      ref={forgotTitleRef}
      tabIndex={-1}
      className="text-lg font-medium text-on-surface mb-2 outline-none"
    >
      Renforcez votre code : {PIN_MIN_DIGITS} chiffres au moins
    </h2>
    <p className="text-sm text-on-surface-variant mb-3">
      Votre code actuel est court : il se devine vite si quelqu'un copie les données de ce téléphone. Choisissez-en un
      de {PIN_MIN_DIGITS} à {PIN_MAX_LENGTH} chiffres ; l'ancien est alors effacé. Vous pouvez aussi le faire plus tard
      dans les Paramètres.
    </p>
    <form
      onSubmit={e => {
        e.preventDefault();
        void submitStrongerPin();
      }}
    >
      <label htmlFor="lock-new-pin" className="block text-sm font-medium text-on-surface-variant mb-1.5">
        Nouveau code ({PIN_MIN_DIGITS} à {PIN_MAX_LENGTH} chiffres)
      </label>
      <input
        id="lock-new-pin"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={PIN_MAX_LENGTH}
        autoComplete="new-password"
        value={newPin}
        onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))}
        className="w-full h-12 px-4 rounded-xs bg-transparent border border-outline text-base text-on-surface tracking-widest"
      />
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="text" onClick={() => onUnlock()}>
          Plus tard
        </Button>
        <Button type="submit" isLoading={savingPin} disabled={newPin.length < PIN_MIN_DIGITS}>
          Changer le code
        </Button>
      </div>
    </form>
  </section>
);
