// Pavé du code : points, compte annoncé, délai anti-essais et touches.
import React from 'react';
import { Loader2, Delete } from 'lucide-react';
import { digitsStatus, PIN_MIN_LENGTH } from './lockText';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

const keyClass =
  'h-14 rounded-2xl bg-surface-container-high text-on-surface text-xl font-medium hover:bg-surface-container-highest aria-disabled:opacity-50 aria-disabled:cursor-not-allowed transition-colors';

export const PinPad: React.FC<{
  pin: string;
  /** Chiffres lisibles au lieu des points (code en cours de création seulement). */
  shown?: boolean;
  /** Points dessinés au départ. */
  minDots?: number;
  checkingPin: boolean;
  cooldown: number;
  canValidate: boolean;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onValidate: () => void;
}> = ({
  pin,
  shown = false,
  minDots = PIN_MIN_LENGTH,
  checkingPin,
  cooldown,
  canValidate,
  onDigit: pressDigit,
  onBackspace: pressBackspace,
  onValidate: pressValidate,
}) => (
  <div>
    <p id="lock-pin-label" className="sr-only">
      Code PIN : tapez les chiffres au clavier ou avec les touches ci-dessous, puis validez.
    </p>
    <div className="h-7 flex items-center justify-center gap-2 mb-2" aria-hidden={!shown || undefined}>
      {shown && pin ? (
        <span className="text-xl font-medium tracking-widest tabular-nums text-on-surface">{pin}</span>
      ) : (
        Array.from({ length: Math.max(minDots, pin.length) }).map((_, i) => (
          <div
            key={i}
            className={`w-3 h-3 rounded-full ${i < pin.length ? 'bg-primary' : 'bg-surface-container-highest'}`}
          />
        ))
      )}
    </div>
    <p role="status" className="sr-only">
      {digitsStatus(pin.length)}
    </p>
    <p className="min-h-5 mb-2 text-xs text-on-surface-variant" aria-hidden="true">
      {cooldown > 0 ? `Nouvel essai possible dans ${cooldown} s.` : ''}
    </p>
    <div role="group" aria-labelledby="lock-pin-label" className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
      {DIGITS.map(d => (
        <button
          key={d}
          type="button"
          onClick={() => pressDigit(d)}
          aria-disabled={checkingPin || undefined}
          className={keyClass}
        >
          {d}
        </button>
      ))}
      <button
        type="button"
        onClick={pressBackspace}
        aria-label="Effacer le dernier chiffre"
        aria-disabled={checkingPin || pin.length === 0 || undefined}
        className={`${keyClass} flex items-center justify-center text-on-surface-variant`}
      >
        <Delete className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => pressDigit('0')}
        aria-disabled={checkingPin || undefined}
        className={keyClass}
      >
        0
      </button>
      <button
        type="button"
        onClick={pressValidate}
        aria-disabled={!canValidate || undefined}
        className="h-14 rounded-2xl bg-primary text-on-primary font-medium aria-disabled:opacity-40 aria-disabled:cursor-not-allowed flex items-center justify-center"
      >
        {checkingPin ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            <span className="sr-only">Vérification…</span>
          </>
        ) : (
          'OK'
        )}
      </button>
    </div>
  </div>
);
