// Fenêtre modale accessible, partagée par toutes les fenêtres de l'app : rôle « dialog »,
// intitulé annoncé, focus gardé à l'intérieur, Échap pour fermer, retour du focus à
// l'élément d'origine, défilement de la page bloqué. Sur mobile, le geste Retour ferme la
// fenêtre du dessus (une entrée d'historique par fenêtre, voir app/backHistory.ts) et les
// feuilles du bas remontent au-dessus du clavier.
import React, { useEffect, useRef } from 'react';
import { pushModalEntry, registerModal, releaseModalEntry, settlePoppedEntry } from '../app/backHistory';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Intitulé lu par les lecteurs d'écran (le titre visible est dans `children`). */
  label: string;
  children: React.ReactNode;
  /**
   * 'center' (défaut), 'sheet' (panneau ancré en bas sur mobile) ou 'page' (plein écran sur
   * mobile, boîte centrée ailleurs : parcours en plusieurs étapes, comme le rituel de paie).
   */
  variant?: 'center' | 'sheet' | 'page';
  className?: string;
  /** Élément à focaliser à l'ouverture (sinon le premier champ, puis le titre de la feuille, puis un bouton). */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /**
   * `false` : un clic sur le voile ne ferme pas (formulaire déjà commencé, qu'un toucher
   * maladroit effacerait). Le voile seul : Échap, le bouton Fermer et le geste Retour passent
   * par `onClose`, à protéger avec useCloseGuard quand une saisie serait perdue.
   */
  closeOnScrim?: boolean;
  /** Geste Retour dans une feuille à étapes : l'étape précédente. Absent : Retour = `onClose`. */
  onBack?: () => void;
}

/** Champ où l'on tape : ni fichier, ni case, ni champ masqué. */
const TEXT_FIELD =
  ':is(input:not([type=file], [type=checkbox], [type=radio], [type=hidden], .hidden), select, textarea):not([disabled])';
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Fenêtres ouvertes, de la plus ancienne à la plus haute : seule la dernière réagit à Échap et
// à Tab (une confirmation posée sur une feuille ne referme pas la feuille avec elle).
const stack: symbol[] = [];

// Éléments rendus inertes pendant qu'une fenêtre est ouverte, avec le nombre de fenêtres qui
// les ont demandés : ils ne redeviennent actifs qu'à la fermeture de la dernière.
const inertCounts = new Map<Element, number>();

/**
 * Rend inerte tout ce qui entoure la fenêtre (frères de chacun de ses ancêtres), sauf la zone
 * des toasts (annoncée aux lecteurs d'écran) et le verrou de l'app. Ce qui était déjà inerte
 * (l'app sous le verrou) n'est pas touché. Renvoie la fonction qui annule.
 */
const isolate = (overlay: HTMLElement): (() => void) => {
  const mine: Element[] = [];
  for (let node: HTMLElement | null = overlay; node && node !== document.body; node = node.parentElement) {
    const parent: HTMLElement | null = node.parentElement;
    if (!parent) break;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node || sibling.matches('script, style, [role="status"], [data-app-lock]')) continue;
      const count = inertCounts.get(sibling);
      if (count === undefined) {
        if (sibling.hasAttribute('inert')) continue;
        sibling.setAttribute('inert', '');
      }
      inertCounts.set(sibling, (count ?? 0) + 1);
      mine.push(sibling);
    }
  }
  return () => {
    for (const el of mine) {
      const count = (inertCounts.get(el) ?? 1) - 1;
      if (count > 0) {
        inertCounts.set(el, count);
        continue;
      }
      inertCounts.delete(el);
      // Verrou posé entre-temps : l'app y reste inerte (App.tsx la rouvre au déverrouillage).
      if (!document.querySelector('[data-app-lock]')) el.removeAttribute('inert');
    }
  };
};

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  label,
  children,
  variant = 'center',
  className = '',
  initialFocusRef,
  closeOnScrim = true,
  onBack,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const sheetVariant = variant === 'sheet';

  // Geste Retour : la fenêtre pose une entrée d'historique à l'ouverture. Retour sur cette
  // entrée = étape précédente s'il y en a une, sinon fermeture (ou la question d'une saisie
  // commencée) : tant que la fenêtre reste, son entrée est remise. Fermée autrement (bouton,
  // Échap), elle la retire elle-même.
  useEffect(() => {
    if (!open) return;
    pushModalEntry();
    let popped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unregister = registerModal(() => {
      clearTimeout(timer);
      if (popped) settlePoppedEntry();
      popped = true;
      // Sous le verrou (fenêtre inerte) : on reste, l'entrée revient.
      if (panelRef.current?.closest('[inert]')) {
        popped = false;
        pushModalEntry();
        return;
      }
      // Étape précédente : la fenêtre reste, son entrée revient aussitôt. Remise plus tard, un second
      // Retour immédiat partirait de l'écran d'avant.
      if (onBackRef.current) {
        popped = false;
        pushModalEntry();
        onBackRef.current();
        return;
      }
      onCloseRef.current();
      // La fenêtre est toujours là (question d'abandon) : l'entrée revient.
      timer = setTimeout(() => {
        if (popped) {
          popped = false;
          pushModalEntry();
        }
      }, 60);
    });
    return () => {
      clearTimeout(timer);
      unregister();
      releaseModalEntry(popped);
    };
  }, [open]);

  // Clavier à l'écran (Chrome Android le superpose sans réduire la page) : hauteur cachée du
  // bas de la page, en variable CSS sur le voile ; la feuille du bas remonte d'autant.
  useEffect(() => {
    const overlay = overlayRef.current;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!open || !sheetVariant || !overlay || !vv) return;
    const update = () => {
      const hidden = Math.round(window.innerHeight - vv.height - vv.offsetTop);
      // Sous 80 px : barre d'adresse ou rebond, pas un clavier ; pincement : pas un clavier.
      const kb = vv.scale > 1.01 || hidden < 80 ? 0 : hidden;
      overlay.style.setProperty('--kb-inset', `${kb}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      overlay.style.removeProperty('--kb-inset');
    };
  }, [open, sheetVariant]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    // Le titre d'abord : il dit où l'on est, et le clavier du téléphone ne cache pas la feuille à peine
    // ouverte. Un formulaire court qui veut son champ le demande par `initialFocusRef` (AUDIT-A11Y-02).
    const first =
      initialFocusRef?.current ??
      panel?.querySelector<HTMLElement>('[data-sheet-title]') ??
      panel?.querySelector<HTMLElement>(TEXT_FIELD) ??
      panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const id = Symbol('modal');
    stack.push(id);
    const release = overlayRef.current ? isolate(overlayRef.current) : undefined;

    const onKey = (e: KeyboardEvent) => {
      // Fenêtre empilée sous une autre : seule la plus haute répond.
      if (stack[stack.length - 1] !== id) return;
      // Verrou posé par-dessus l'app (App.tsx) : la fenêtre, restée ouverte derrière, ne
      // réagit pas aux touches (Échap ou Tab tapés sur l'écran de verrouillage).
      if (panel?.closest('[inert]')) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
      const firstEl = items[0],
        lastEl = items.at(-1);
      if (!firstEl || !lastEl) {
        e.preventDefault();
        return;
      }
      // Rien avant : premier élément, ou titre de la feuille, qui a le focus sans être dans l'ordre de tabulation.
      const active = document.activeElement;
      const nothingBefore = !items.some(
        el => !!active && !!(active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING),
      );
      if (e.shiftKey && nothingBefore) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      release?.();
      const at = stack.indexOf(id);
      if (at !== -1) stack.splice(at, 1);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;
  const sheet = variant === 'sheet';
  const page = variant === 'page';
  return (
    <div
      ref={overlayRef}
      className={`fixed inset-0 m-0! z-70 flex ${sheet || page ? 'items-end sm:items-center' : 'items-center p-4'} justify-center bg-scrim/40 animate-fade-in ${sheet ? 'pb-[var(--kb-inset,0px)]' : ''}`}
      onClick={closeOnScrim ? onClose : undefined}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
        // Material 3 : boîte de dialogue (coins de 28 px, surface « container high ») ou
        // feuille du bas, avec sa poignée. Bas : 24 px plus la barre de gestes, sinon le dernier
        // bouton touche le bord de l'écran.
        className={`bg-surface-container-high text-on-surface shadow-xl w-full outline-hidden rounded-3xl max-h-[90vh] overflow-y-auto ${sheet ? 'max-sm:rounded-b-none max-sm:max-h-[min(85vh,calc(100dvh-var(--kb-inset,0px)-1rem))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]' : ''} ${page ? 'max-sm:rounded-none max-sm:h-dvh max-sm:max-h-dvh pb-[calc(1.5rem+env(safe-area-inset-bottom))]' : ''} ${className}`}
      >
        {/* Poignée remontée dans le rembourrage du haut, puis 8 px fixes avant le contenu,
            quel que soit le rembourrage passé (p-4 ou p-6) : elle ne touche jamais le titre. */}
        {sheet && (
          <div data-sheet-handle className="sm:hidden flex justify-center -mt-2 mb-2" aria-hidden="true">
            <span className="h-1 w-8 rounded-full bg-on-surface-variant/40" />
          </div>
        )}
        {children}
      </div>
    </div>
  );
};
