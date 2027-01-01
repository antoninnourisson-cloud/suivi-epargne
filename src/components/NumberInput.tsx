import React, { useEffect, useId, useRef, useState } from 'react';
import { ambiguousThousandsMessage, isAmbiguousThousands, parseFrenchNumber } from '../lib/numbers';
import { isRoundEuros, roundTo } from '../lib/money';
import { formatNumber } from '../lib/format';

interface NumberInputProps {
  /** `NaN` : aucune valeur, le champ est vide. Un vrai 0 s'affiche « 0 », même proposé. */
  value: number;
  onChange: (value: number) => void;
  /**
   * Champ prérempli avec une proposition (`value`), à ne jamais enregistrer à la place de ce qui
   * a été tapé :
   * - vidé, il ne contient AUCUNE saisie (`onEmpty`) et la proposition revient (sinon, un champ
   *   vidé vaut 0) ;
   * - illisible, sous `min` ou au-dessus de `max`, le texte est rendu tel quel (`onUnreadable`) ;
   *   l'appelant le garde et le repasse dans `unreadable` : il reste affiché, avec son message,
   *   et l'appelant refuse d'enregistrer ;
   * - `typed` : `value` vient de l'utilisateur. Un 0 tapé reste écrit quand on revient dans le champ
   *   (on peut donc l'effacer), alors qu'un 0 proposé laisse le champ vide.
   */
  proposal?: { typed?: boolean; unreadable?: string; onEmpty: () => void; onUnreadable: (text: string) => void };
  /** Comportement hors `proposal` quand le champ est vidé : `zero` (défaut), `keep` (garde la valeur précédente) ou `none` (aucune valeur, `NaN` : un vrai 0 a un autre sens). */
  emptyBehavior?: 'zero' | 'keep' | 'none';
  /**
   * Hors `proposal` : prévenu dès que la saisie courante est illisible ou hors bornes, puis dès qu'elle ne
   * l'est plus (corrigée, vidée, remplacée par une autre valeur, champ retiré de l'écran). Un formulaire
   * avec un bouton d'envoi doit s'en servir : le texte fautif reste affiché, la valeur est celle d'avant.
   */
  onUnreadableChange?: (unreadable: boolean) => void;
  /** À droite du champ, à sa hauteur même quand un message d'erreur s'affiche dessous (« C'est juste »). */
  aside?: React.ReactNode;
  className?: string;
  placeholder?: string;
  suffix?: string; // ex: '€'
  min?: number; // borne basse appliquée à la validation (ex: 0 pour un montant)
  minMessage?: string;
  max?: number; // borne haute appliquée à la validation (ex: 20 pour un taux)
  maxMessage?: string;
  /** Exemple affiché dans l'erreur `proposal` quand le texte est illisible (ex: « 2,5 »). */
  unreadableExample?: string;
  /** Message complet affiché quand le texte est illisible (remplace « Montant non reconnu… »). */
  unreadableMessage?: string;
  /** Raison personnalisée quand un texte pourtant numérique est refusé (ex: « Saisissez un montant supérieur à 0. »). */
  customError?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  id?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  describedBy?: string;
  invalid?: boolean;
  /**
   * Champ étroit dans une rangée (`flex flex-wrap`) : le message d'erreur prend toute la largeur, sous la
   * rangée, au lieu de s'empiler dans la largeur du champ.
   */
  inRow?: boolean;
  /** Décimales affichées et retenues (2 par défaut ; 4 pour un taux comme 18,6 % ou 22,32 %). */
  decimals?: number;
}

/** Des euros ont deux décimales dès qu'il y a des centimes : « 90,80 », jamais « 90,8 ». */
const fmt = (n: number, decimals: number, suffix?: string) =>
  isNaN(n) ? '' : formatNumber(n, decimals, suffix === '€' && !isRoundEuros(n) ? 2 : 0);
/** Valeur brute à la française pour la saisie : « 0,186 », jamais « 0.186 ». */
const rawFrench = (n: number | undefined | null): string =>
  n === undefined || n === null || isNaN(n) ? '' : String(n).replace('.', ',');
const UNREADABLE_KEPT = 'Montant non reconnu : la valeur précédente est conservée.';
const UNREADABLE_PENDING = 'Montant non reconnu : corrigez-le, ou videz le champ.';
const NEGATIVE = "Un montant négatif n'est pas possible ici.";

/**
 * Champ numérique au format français : séparateurs de milliers hors saisie, valeur brute
 * pendant la saisie. Reste en `type="text"` : c'est `parseFrenchNumber` qui interprète la
 * saisie (la virgule décimale enregistrait 0 avec un champ « number »).
 *
 * La valeur est transmise à chaque frappe reconnue (arrondie à `decimals`). Si la suite de la
 * frappe rend le texte illisible (« 1,234.56 », « 12..5 », « 12.500 »), la valeur à l'entrée
 * dans le champ (`valueAtFocus`) est immédiatement rétablie et la touche Entrée est bloquée. Le texte
 * fautif reste à l'écran avec son message : on voit ce qu'on a tapé, et on le corrige.
 */
export const NumberInput: React.FC<NumberInputProps> = ({
  value,
  onChange,
  proposal,
  emptyBehavior = 'zero',
  onUnreadableChange,
  aside,
  className,
  placeholder,
  suffix,
  min,
  minMessage,
  max,
  maxMessage,
  unreadableExample,
  unreadableMessage,
  customError,
  onKeyDown,
  id,
  inputRef,
  describedBy,
  invalid,
  inRow,
  decimals = 2,
}) => {
  const [focused, setFocused] = useState(false);
  /** Ce que vaut un champ vidé. */
  const emptyValue = emptyBehavior === 'none' ? Number.NaN : 0;
  const [raw, setRaw] = useState(rawFrench(value));
  /** Message d'erreur affiché sous le champ (`null` : saisie reconnue). */
  const [badInput, setBadInput] = useState<string | null>(null);
  const [showProposalErrorNow, setShowProposalErrorNow] = useState(false);
  // Valeur à l'entrée dans le champ : rendue dès que la saisie devient illisible ou ambiguë.
  const valueAtFocus = useRef(value);
  const emittedSinceFocus = useRef(false);
  /** Proposition : valeur connue du champ (`null` : une frappe vient d'être transmise, celle qui revient est la sienne). */
  const known = useRef<string | null>(null);
  const errorId = useId();
  const reported = useRef(false);
  const notify = useRef(onUnreadableChange);
  useEffect(() => {
    notify.current = onUnreadableChange;
  });
  const reportUnreadable = (bad: boolean) => {
    reported.current = bad;
    notify.current?.(bad);
  };
  // Champ retiré de l'écran (type de compte changé) : son erreur ne bloque plus rien.
  useEffect(
    () => () => {
      if (!reported.current) return;
      reported.current = false;
      notify.current?.(false);
    },
    [],
  );

  const outOfBoundsMsg = (n: number): string | null => {
    if (min !== undefined && n < min) return minMessage ?? NEGATIVE;
    if (max !== undefined && n > max)
      return maxMessage ?? `Maximum : ${fmt(max, decimals, suffix)}${suffix ? ` ${suffix}` : ''}.`;
    return null;
  };

  /** Pourquoi un texte est refusé dans un champ prérempli (`null` : il se lit). */
  const refusal = (text: string): string | null => {
    const n = parseFrenchNumber(text);
    if (n !== null) return outOfBoundsMsg(n);
    if (isAmbiguousThousands(text)) return ambiguousThousandsMessage(text);
    if (unreadableMessage) return unreadableMessage;
    return unreadableExample ? `Montant non reconnu : écrivez par exemple ${unreadableExample}.` : UNREADABLE_PENDING;
  };

  const pending = proposal?.unreadable;
  const pendingError = pending === undefined ? null : refusal(pending);
  const proposalError = focused && !showProposalErrorNow && pendingError === UNREADABLE_PENDING ? null : pendingError;
  const error = (proposal ? proposalError : badInput) ?? customError ?? null;

  useEffect(() => {
    if (focused) return;
    // Texte fautif gardé à l'écran, tant que la valeur ne change pas d'ailleurs (puce, autre champ).
    if (badInput !== null) {
      if (Object.is(value, valueAtFocus.current)) return;
      setBadInput(null);
      reportUnreadable(false);
    }
    setRaw(rawFrench(value));
    valueAtFocus.current = value;
  }, [value, focused, badInput]);

  const shown = `${value}|${pending ?? ''}`;
  useEffect(() => {
    if (!focused || !proposal) return;
    const before = known.current;
    known.current = shown;
    if (before !== null && before !== shown) setRaw(pending ?? (value || proposal.typed ? rawFrench(value) : ''));
  }, [focused, proposal, shown, pending, value, raw]);

  const clamp = (n: number) => {
    let out = n;
    if (min !== undefined && out < min) out = min;
    if (max !== undefined && out > max) out = max;
    return roundTo(out, decimals);
  };

  /** Champ prérempli : transmet ce qui vient d'être tapé (voir `proposal`). */
  const takeProposal = (text: string) => {
    if (!proposal) return;
    known.current = null;
    const parsed = parseFrenchNumber(text);
    if (text.trim() === '') {
      setShowProposalErrorNow(false);
      proposal.onEmpty();
    } else if (parsed === null || refusal(text)) {
      proposal.onUnreadable(text);
    } else {
      setShowProposalErrorNow(false);
      onChange(roundTo(parsed, decimals));
    }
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
        value={focused || badInput !== null ? raw : (pending ?? fmt(value, decimals, suffix))}
        placeholder={placeholder}
        onFocus={() => {
          setFocused(true);
          setShowProposalErrorNow(false);
          valueAtFocus.current = value;
          emittedSinceFocus.current = false;
          known.current = shown;
          if (badInput === null)
            setRaw(pending ?? (value || emptyBehavior === 'none' || proposal?.typed ? rawFrench(value) : ''));
        }}
        // Coller le montant déjà proposé ne change pas le texte (React ne le signale pas) : c'est une saisie.
        onInput={e => {
          if (e.currentTarget.value === raw) takeProposal(raw);
        }}
        onChange={e => {
          const next = e.target.value;
          setRaw(next);
          if (proposal) {
            takeProposal(next);
            return;
          }
          const parsed = parseFrenchNumber(next);
          const boundsErr = parsed !== null ? outOfBoundsMsg(parsed) : null;
          if (parsed !== null && !boundsErr) {
            setBadInput(null);
            reportUnreadable(false);
            emittedSinceFocus.current = true;
            onChange(clamp(parsed));
          } else if (next.trim() === '') {
            setBadInput(null);
            reportUnreadable(false);
            if (emptyBehavior === 'keep') {
              if (emittedSinceFocus.current) {
                onChange(valueAtFocus.current);
                emittedSinceFocus.current = false;
              }
            } else {
              emittedSinceFocus.current = true;
              onChange(emptyValue);
            }
          } else {
            reportUnreadable(true);
            if (boundsErr) setBadInput(boundsErr);
            else if (isAmbiguousThousands(next)) setBadInput(ambiguousThousandsMessage(next));
            // Si un préfixe lisible (« 1,23 » avant « 1,234.56 », « 12 » avant « 12..5 ») avait déjà
            // été transmis, on rétablit aussitôt la valeur d'avant la saisie.
            if (emittedSinceFocus.current || isAmbiguousThousands(next) || boundsErr) {
              onChange(valueAtFocus.current);
              emittedSinceFocus.current = false;
            }
          }
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' && raw.trim() !== '') {
            const parsed = parseFrenchNumber(raw);
            const err =
              parsed === null
                ? isAmbiguousThousands(raw)
                  ? ambiguousThousandsMessage(raw)
                  : (unreadableMessage ?? UNREADABLE_KEPT)
                : outOfBoundsMsg(parsed);
            if (err) {
              e.preventDefault();
              e.stopPropagation();
              if (proposal) {
                setShowProposalErrorNow(true);
                takeProposal(raw);
              } else {
                setBadInput(err);
                reportUnreadable(true);
                onChange(valueAtFocus.current);
                emittedSinceFocus.current = false;
              }
              return;
            }
          }
          onKeyDown?.(e);
        }}
        onBlur={() => {
          setFocused(false);
          setShowProposalErrorNow(false);
          // Proposition : chaque frappe a déjà été transmise, sortir du champ n'est pas une saisie.
          if (proposal) return;
          // Passer sur un champ sans rien modifier n'enregistre rien et n'ajoute pas d'erreur.
          if (!emittedSinceFocus.current && raw === rawFrench(valueAtFocus.current)) return;
          if (raw.trim() === '') {
            setBadInput(null);
            reportUnreadable(false);
            if (emptyBehavior === 'keep') {
              if (emittedSinceFocus.current) {
                onChange(valueAtFocus.current);
                emittedSinceFocus.current = false;
              }
              setRaw(rawFrench(valueAtFocus.current));
            } else if (emittedSinceFocus.current || valueAtFocus.current !== 0) {
              onChange(emptyValue);
            }
            return;
          }
          const parsed = parseFrenchNumber(raw);
          const boundsErr = parsed !== null ? outOfBoundsMsg(parsed) : null;
          if (parsed === null || boundsErr) {
            setBadInput(
              boundsErr ??
                (isAmbiguousThousands(raw) ? ambiguousThousandsMessage(raw) : (unreadableMessage ?? UNREADABLE_KEPT)),
            );
            reportUnreadable(true);
            onChange(valueAtFocus.current);
            emittedSinceFocus.current = false;
            return;
          }
          setBadInput(null);
          reportUnreadable(false);
          const clean = clamp(parsed);
          if (clean !== roundTo(valueAtFocus.current, decimals)) onChange(clean);
        }}
        className={`${className ?? ''} ${suffix ? 'pr-8' : ''}`}
      />
      {suffix ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-on-surface-variant text-sm font-medium"
        >
          {suffix}
        </span>
      ) : null}
    </div>
  );
  return (
    <div className={inRow ? 'contents' : undefined}>
      {/* Même structure avec ou sans `aside` : le champ n'est jamais recréé (il perdrait la frappe en cours). */}
      <div className={aside ? 'flex items-center gap-3' : undefined}>
        {field}
        {aside}
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className={`text-xs font-medium text-error ${inRow ? 'order-last basis-full' : 'mt-1'}`}
        >
          {error}
        </p>
      )}
    </div>
  );
};
