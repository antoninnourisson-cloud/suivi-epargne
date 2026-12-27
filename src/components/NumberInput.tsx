import React, { useEffect, useId, useRef, useState } from 'react';
import { isAmbiguousThousands, parseFrenchNumber } from '../lib/numbers';

interface NumberInputProps {
  value: number;
  onChange: (value: number) => void;
  /**
   * Champ prérempli avec une proposition (`value`), à ne jamais enregistrer à la place de ce qui
   * a été tapé :
   * - vidé, il ne contient AUCUNE saisie (`onEmpty`) et la proposition revient (sinon, un champ
   *   vidé vaut 0) ;
   * - illisible, ou sous `min`, le texte est rendu tel quel (`onUnreadable`) ; l'appelant le garde
   *   et le repasse dans `unreadable` : il reste affiché, avec son message, et l'appelant refuse
   *   d'enregistrer ;
   * - `typed` : `value` vient de l'utilisateur. Un 0 tapé reste écrit quand on revient dans le champ
   *   (on peut donc l'effacer), alors qu'un 0 proposé laisse le champ vide.
   */
  proposal?: { typed?: boolean; unreadable?: string; onEmpty: () => void; onUnreadable: (text: string) => void };
  /** À droite du champ, à sa hauteur même quand un message d'erreur s'affiche dessous (« C'est juste »). */
  aside?: React.ReactNode;
  className?: string;
  placeholder?: string;
  suffix?: string; // ex: '€'
  min?: number;    // borne basse appliquée à la validation (ex: 0 pour un montant)
  id?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  describedBy?: string;
  invalid?: boolean;
  /** Décimales affichées hors saisie (2 par défaut ; 4 pour un taux comme 18,6 % ou 22,32 %). */
  decimals?: number;
}

const fmt = (n: number, decimals: number) => (isNaN(n) ? '' : n.toLocaleString('fr-FR', { maximumFractionDigits: decimals }));
/** Valeur brute à la française pour la saisie : « 0,186 », jamais « 0.186 ». */
const rawFrench = (n: number | undefined | null): string => (n === undefined || n === null || isNaN(n) ? '' : String(n).replace('.', ','));
const UNREADABLE_KEPT = 'Montant non reconnu : la valeur précédente est conservée.';
const UNREADABLE_PENDING = 'Montant non reconnu : corrigez-le, ou videz le champ.';
const NEGATIVE = 'Un montant négatif n\'est pas possible ici.';
/** « 12.500 » : milliers ou décimales ? Les deux lectures sont proposées, aucune n'est devinée. */
const ambiguousMessage = (text: string) => {
  const t = text.replace(/\s/g, '').replace(/€/g, '');
  return `« ${t} » est ambigu : écrivez ${t.replace('.', ' ')} ou ${String(Number(t)).replace('.', ',')}.`;
};

/**
 * Champ numérique au format français : séparateurs de milliers hors saisie, valeur brute
 * pendant la saisie. Reste en `type="text"` : c'est `parseFrenchNumber` qui interprète la
 * saisie (la virgule décimale enregistrait 0 avec un champ « number »).
 *
 * La valeur est transmise à chaque frappe reconnue (« Entrée » valide donc tout de suite).
 * Une saisie non reconnue est signalée sous le champ, et la valeur précédente est gardée (ou,
 * pour une proposition, voir `proposal`).
 */
export const NumberInput: React.FC<NumberInputProps> = ({ value, onChange, proposal, aside, className, placeholder, suffix, min, id, inputRef, describedBy, invalid, decimals = 2 }) => {
  const [focused, setFocused] = useState(false);
  const [raw, setRaw] = useState(rawFrench(value));
  /** Message d'erreur affiché sous le champ (`null` : saisie reconnue). */
  const [badInput, setBadInput] = useState<string | null>(null);
  // Valeur à l'entrée dans le champ : rendue si la saisie devient ambiguë (« 12.50 » avait
  // déjà transmis 12,5 avant que le dernier « 0 » ne rende « 12.500 » ambigu).
  const valueAtFocus = useRef(value);
  /** Proposition : valeur connue du champ (`null` : une frappe vient d'être transmise, celle qui revient est la sienne). */
  const known = useRef<string | null>(null);
  const errorId = useId();
  /** Pourquoi un texte est refusé dans un champ prérempli (`null` : il se lit). */
  const refusal = (text: string): string | null => {
    const n = parseFrenchNumber(text);
    if (n !== null) return min !== undefined && n < min ? NEGATIVE : null;
    return isAmbiguousThousands(text) ? ambiguousMessage(text) : UNREADABLE_PENDING;
  };
  // Proposition : l'erreur vient du texte gardé par l'appelant (elle disparaît avec lui, par
  // exemple quand un relevé remplit le champ). Pendant la frappe, « 12, » n'est pas une erreur.
  const pending = proposal?.unreadable;
  const pendingError = pending === undefined ? null : refusal(pending);
  const error = proposal ? (focused && pendingError === UNREADABLE_PENDING ? null : pendingError) : badInput;

  useEffect(() => {
    if (!focused) setRaw(rawFrench(value));
  }, [value, focused]);

  // Proposition : une valeur venue d'ailleurs (relevé lu, synchronisation) pendant que le champ a le
  // focus remplace le texte, sinon on verrait un montant et un autre serait enregistré. Ce qui est tapé
  // n'est jamais réécrit.
  const shown = `${value}|${pending ?? ''}`;
  useEffect(() => {
    if (!focused || !proposal) return;
    const before = known.current;
    known.current = shown;
    if (before !== null && before !== shown) setRaw(pending ?? (value || proposal.typed ? rawFrench(value) : ''));
  }, [focused, proposal, shown, pending, value, raw]);

  const clamp = (n: number) => (min !== undefined && n < min ? min : n);

  /** Champ prérempli : transmet ce qui vient d'être tapé (voir `proposal`). */
  const takeProposal = (text: string) => {
    if (!proposal) return;
    known.current = null;
    const parsed = parseFrenchNumber(text);
    if (text.trim() === '') proposal.onEmpty();
    else if (parsed === null || refusal(text)) proposal.onUnreadable(text);
    else onChange(parsed);
  };

  const field = (
    <div className={aside ? 'relative flex-1 min-w-0' : 'relative'}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        aria-invalid={invalid || !!error || undefined}
        aria-describedby={[describedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined}
        value={focused ? raw : pending ?? (value || value === 0 ? fmt(value, decimals) : '')}
        placeholder={placeholder}
        onFocus={() => { setFocused(true); valueAtFocus.current = value; known.current = shown; setRaw(pending ?? (value || proposal?.typed ? rawFrench(value) : '')); }}
        // Coller le montant déjà proposé ne change pas le texte (React ne le signale pas) : c'est une saisie.
        onInput={e => { if (e.currentTarget.value === raw) takeProposal(raw); }}
        onChange={e => {
          const next = e.target.value;
          setRaw(next);
          if (proposal) { takeProposal(next); return; }
          const parsed = parseFrenchNumber(next);
          if (parsed !== null) { setBadInput(null); onChange(clamp(parsed)); }
          else if (next.trim() === '') { setBadInput(null); onChange(0); }
          // « 12.500 » : dit tout de suite, sans attendre la sortie du champ, et rien n'est retenu.
          else if (isAmbiguousThousands(next)) { setBadInput(ambiguousMessage(next)); onChange(valueAtFocus.current); }
        }}
        onBlur={() => {
          setFocused(false);
          // Proposition : chaque frappe a déjà été transmise, sortir du champ n'est pas une saisie.
          if (proposal) return;
          const parsed = parseFrenchNumber(raw);
          if (parsed === null) {
            // Champ vidé => 0 ; saisie non interprétable => la valeur précédente est gardée
            // (écraser un solde réel par 0 à cause d'une faute de frappe serait pire).
            setBadInput(raw.trim() === '' ? null : isAmbiguousThousands(raw) ? ambiguousMessage(raw) : UNREADABLE_KEPT);
            onChange(raw.trim() === '' ? 0 : value);
            return;
          }
          setBadInput(null);
          if (raw !== rawFrench(valueAtFocus.current)) onChange(clamp(parsed));
        }}
        className={`${className ?? ''} ${suffix ? 'pr-8' : ''}`}
      />
      {suffix ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-on-surface-variant text-sm font-medium">{suffix}</span>
      ) : null}
    </div>
  );
  return (
    <div>
      {/* Même structure avec ou sans `aside` : le champ n'est jamais recréé (il perdrait la frappe en cours). */}
      <div className={aside ? 'flex items-center gap-3' : undefined}>{field}{aside}</div>
      {error && <p id={errorId} role="alert" className="text-xs font-medium text-error mt-1">{error}</p>}
    </div>
  );
};
