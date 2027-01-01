// Choisir un code (AUDIT-UX-19) : le taper, le retaper, sur le même clavier que l'écran de verrouillage. Deux
// codes différents ne sont jamais enregistrés. Seul endroit où un code se crée : Paramètres et « Renforcez ».
import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { enablePin, PIN_MIN_DIGITS } from '../../services/appLockService';
import { ignore } from '../../lib/ignore';
import { Button } from '../ui';
import { PIN_MAX_LENGTH } from './lockText';
import { PinPad } from './PinPad';
import { handlePinKey } from './pinKeys';

export const CreatePin: React.FC<{
  /** Le code est enregistré. */
  onDone: () => void;
  onCancel: () => void;
  cancelLabel?: string;
  /** Ce qui précède le clavier ; la frappe au clavier physique y répond aussi. */
  intro?: React.ReactNode;
}> = ({ onDone, onCancel, cancelLabel = 'Annuler', intro }) => {
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const again = first !== null;
  const section = useRef<HTMLElement>(null);
  // Chaque étape commence par son titre : un lecteur d'écran l'annonce, et le clavier physique y répond.
  // Le clavier entier vient à l'écran : au téléphone, ses dernières touches passaient sous la barre du bas.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: 'start' });
  }, [again]);

  const canValidate = pin.length >= PIN_MIN_DIGITS && !saving;
  const validate = async () => {
    if (saving) return;
    if (pin.length < PIN_MIN_DIGITS) {
      setError(`Le code doit faire entre ${PIN_MIN_DIGITS} et ${PIN_MAX_LENGTH} chiffres.`);
      return;
    }
    setError('');
    setPin('');
    if (first === null) {
      setFirst(pin);
      return;
    }
    if (pin !== first) {
      setFirst(null);
      setError('Les deux codes sont différents : rien n’est enregistré. Choisissez votre code de nouveau.');
      return;
    }
    setSaving(true);
    const saved = await enablePin(pin).then(
      () => true,
      ignore('code refusé par le stockage : le dire, et garder le verrou comme il était', false),
    );
    if (saved) {
      onDone();
      return;
    }
    setSaving(false);
    setFirst(null);
    setError("Le code n'a pas pu être enregistré sur cet appareil. Réessayez.");
  };
  const actions = {
    digit: (d: string) => {
      if (!saving) setPin(p => (p.length >= PIN_MAX_LENGTH ? p : p + d));
    },
    backspace: () => {
      if (!saving) setPin(p => p.slice(0, -1));
    },
    validate: () => void validate(),
  };

  return (
    <section
      ref={section}
      aria-labelledby="create-pin-title"
      className="scroll-mt-20"
      onKeyDown={e => handlePinKey(e.nativeEvent, actions)}
    >
      {intro}
      <h3
        id="create-pin-title"
        ref={title}
        tabIndex={-1}
        className="text-base font-medium text-on-surface text-center outline-none"
      >
        {again ? 'Retapez le même code' : `Choisissez un code de ${PIN_MIN_DIGITS} à ${PIN_MAX_LENGTH} chiffres`}
      </h3>
      {/* Toujours présente : un lecteur d'écran annonce chaque nouveau message. */}
      <p role="alert" className="min-h-5 my-2 text-sm font-medium text-error text-center">
        {error}
      </p>
      <PinPad
        pin={pin}
        shown={shown}
        minDots={first?.length ?? PIN_MIN_DIGITS}
        checkingPin={saving}
        cooldown={0}
        canValidate={canValidate}
        onDigit={actions.digit}
        onBackspace={actions.backspace}
        onValidate={actions.validate}
      />
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button variant="text" aria-pressed={shown} onClick={() => setShown(s => !s)}>
          {shown ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}{' '}
          Afficher le code
        </Button>
        <Button variant="text" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </section>
  );
};
