// Bouton Material 3 : pilule de 48 px sur téléphone, 40 px dès « sm », cinq variantes fondées sur les rôles de couleur.
// - filled : action principale ;
// - tonal : action secondaire mise en avant ;
// - outlined, text : actions discrètes ;
// - danger : action destructrice (rôle « error »).
// Taille « sm » : 48 px de haut sur téléphone, 32 px dès « sm » (bouton secondaire dans une ligne de liste ou sous un champ) ;
// sur écran tactile, la zone sensible reste de 48 px (index.css).
// Taille « lg » : 56 px, à côté d'un champ de formulaire ou seule action d'un écran.
// Ces hauteurs sont des minimums : un long libellé, ou un texte agrandi, passe à la ligne et le bouton grandit
// au lieu d'être coupé (`h-fit` l'empêche de s'étirer à côté d'un voisin plus haut). Marges intérieures
// Material : 24 px, 12 px pour un bouton texte (un `-ml-3` aligne alors son texte au bord).
// Une classe passée en `className` ne remplace pas toujours celle du kit (h-8 contre h-10 :
// Tailwind les range dans son ordre à lui) : utiliser `size`, ou suffixer `!`.
//
// Désactivé : état Material 3 (fond on-surface à 12 %, contenu à 38 %), bien distinct d'un
// bouton tonal actif. Dire POURQUOI à côté du bouton : `reason` de SheetFooter, ou WhyDisabled
// ailleurs, par exemple « Ajoutez une clé Gemini dans les Paramètres ». Le bouton s'y relie seul.
import React from 'react';
import { useReasonId } from './ui/WhyDisabled';

type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  // Mot affiché pendant l'attente (« Lecture… », « Vérification… », « Envoi… »).
  loadingLabel?: string;
  // React 19 : la ref est une prop ordinaire, transmise au <button> (focus initial d'une boîte).
  ref?: React.Ref<HTMLButtonElement>;
}

// Survol : calque d'état de 8 % de la couleur du contenu (Material 3), seulement s'il est actif.
const CONTAINED_DISABLED = 'disabled:bg-on-surface/12 disabled:text-on-surface/38 disabled:shadow-none';
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  filled: `bg-primary text-on-primary enabled:hover:shadow-sm enabled:hover:bg-[color-mix(in_srgb,var(--color-primary)_92%,var(--color-on-primary))] ${CONTAINED_DISABLED}`,
  tonal: `bg-secondary-container text-on-secondary-container enabled:hover:shadow-sm enabled:hover:bg-[color-mix(in_srgb,var(--color-secondary-container)_92%,var(--color-on-secondary-container))] ${CONTAINED_DISABLED}`,
  outlined:
    'border border-outline text-primary enabled:hover:bg-primary/8 disabled:border-on-surface/12 disabled:text-on-surface/38',
  text: 'text-primary enabled:hover:bg-primary/8 disabled:text-on-surface/38',
  danger: `bg-error text-on-error enabled:hover:shadow-sm enabled:hover:bg-[color-mix(in_srgb,var(--color-error)_92%,var(--color-on-error))] ${CONTAINED_DISABLED}`,
};

const HEIGHTS: Record<ButtonSize, string> = {
  sm: 'min-h-12 sm:min-h-8',
  md: 'min-h-12 sm:min-h-10',
  lg: 'min-h-14',
};
const sizeClass = (variant: ButtonVariant, size: ButtonSize) =>
  `h-fit ${HEIGHTS[size]} py-1 ${variant === 'text' ? 'text-left' : ''} ${size === 'sm' ? 'px-3 gap-1.5' : `gap-2 ${variant === 'text' ? 'px-3' : 'px-6'}`}`;

/** Classes d'un bouton du kit, pour un lien (<a>) qui doit avoir l'air d'un bouton. */
export const buttonClass = (variant: ButtonVariant = 'filled', className = '', size: ButtonSize = 'md') =>
  `${sizeClass(variant, size)} rounded-full text-sm font-medium inline-flex items-center justify-center transition-all disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${className}`;

/** `type="button"` par défaut : dans un formulaire, « Annuler » n'envoie pas ; seul `type="submit"` le fait. */
export const Button: React.FC<ButtonProps> = ({
  type = 'button',
  children,
  variant = 'filled',
  size = 'md',
  isLoading,
  loadingLabel = 'Enregistrement…',
  className = '',
  disabled,
  'aria-describedby': describedBy,
  ...props
}) => {
  const reasonId = useReasonId();
  return (
    <button
      type={type}
      className={buttonClass(variant, className, size)}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      aria-describedby={describedBy ?? (disabled && !isLoading ? reasonId : undefined)}
      {...props}
    >
      {isLoading ? (
        <>
          <svg
            className="animate-spin -ml-1 h-4 w-4 text-current"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
};
