// Geste « Retour » (Android) : Pécule ajoute des entrées à l'historique du navigateur pour que
// Retour ferme la fenêtre du dessus, puis revienne à l'écran précédent, au lieu de quitter l'app.
// - une fenêtre ouverte (Modal) pose une entrée `{ pecModal }` et la retire à sa fermeture ;
// - un changement d'écran pose une entrée `{ pecNav: profondeur }` (useViewState).
// L'adresse ne change jamais (pushState sans adresse) : ?partage=, ?demo=1 et les alias
// d'anciennes adresses restent intacts. Un seul écouteur `popstate` dispatche les gestes.

import { ignore } from '../lib/ignore';

interface PecState {
  pecNav?: number;
  pecModal?: boolean;
  /** Combien d'entrées de fenêtres au-dessus de l'écran, celle-ci comprise. */
  pecLayers?: number;
}

const readState = (): PecState => {
  const s: unknown = window.history.state;
  return s && typeof s === 'object' ? (s as PecState) : {};
};

/** Entrées de fenêtres à retirer pour retrouver l'écran : lu dans l'entrée elle-même, jamais compté de mémoire. */
const layers = (): number => {
  const s = readState();
  return s.pecModal ? (s.pecLayers ?? 1) : 0;
};

/** Profondeur de navigation courante (0 = entrée de départ). */
let navDepth = 0;
export const getNavDepth = () => navDepth;
export const setNavDepth = (d: number) => {
  navDepth = d;
};

/** Retours qu'on a demandés nous-mêmes (retrait d'une entrée) : leur `popstate` est ignoré. */
let expected = 0;

/**
 * Un retour demandé n'est pas immédiat : jusqu'à son `popstate`, le sommet de l'historique est encore
 * l'entrée à retirer. Ce qui écrit dans l'historique entre-temps attend, sinon un écran ouvert dès la
 * fermeture d'une feuille perdrait son entrée, et Retour quitterait l'app.
 */
const waiting: (() => void)[] = [];
let overdue: ReturnType<typeof setTimeout> | undefined;
/** Un navigateur qui ne répondrait pas ne bloque pas les écrans suivants. */
const POP_TIMEOUT_MS = 2000;
const flush = () => {
  clearTimeout(overdue);
  overdue = undefined;
  while (expected === 0) {
    const next = waiting.shift();
    if (!next) return;
    next();
  }
};
const whenSettled = (write: () => void) => {
  if (expected === 0) write();
  else waiting.push(write);
};

type PopHandler = () => void;
const modalHandlers: PopHandler[] = [];
let navHandler: ((state: PecState) => void) | null = null;
let listening = false;

const onPop = () => {
  if (expected > 0) {
    expected--;
    flush();
    return;
  }
  const top = modalHandlers[modalHandlers.length - 1];
  if (top) {
    top();
    return;
  }
  navHandler?.(readState());
};

const listen = () => {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPop);
};

/** Pose l'entrée d'une fenêtre (à son ouverture ou quand un Retour refusé la remet). */
export const pushModalEntry = () =>
  whenSettled(() => {
    try {
      window.history.pushState({ pecModal: true, pecLayers: layers() + 1, pecNav: navDepth } satisfies PecState, '');
    } catch (e) {
      ignore("historique indisponible : le bouton retour quitte l'app")(e);
    }
  });

/** Enregistre la fenêtre la plus haute ; renvoie le retrait de l'écouteur. */
export const registerModal = (handler: PopHandler): (() => void) => {
  listen();
  modalHandlers.push(handler);
  return () => {
    const at = modalHandlers.indexOf(handler);
    if (at !== -1) modalHandlers.splice(at, 1);
  };
};

/** Retire de l'historique les entrées de fenêtres qui le coiffent. */
const dropLayers = () => {
  const n = layers();
  if (n === 0) return;
  expected++;
  try {
    window.history.go(-n);
    overdue = setTimeout(() => {
      expected = 0;
      flush();
    }, POP_TIMEOUT_MS);
  } catch {
    expected--;
  }
};

/**
 * Une fenêtre s'est fermée. Les entrées partent ensemble, dès que plus aucune fenêtre n'est ouverte :
 * celle d'une fenêtre fermée au-dessus d'une autre attend donc la dernière.
 */
export const releaseModalEntry = () =>
  whenSettled(() => {
    if (modalHandlers.length === 0) dropLayers();
  });

/** Écoute les retours vers un écran précédent (une seule fois, par useViewState). */
export const registerNav = (handler: (state: PecState) => void): (() => void) => {
  listen();
  navHandler = handler;
  return () => {
    if (navHandler === handler) navHandler = null;
  };
};

/**
 * Nouvelle entrée pour un changement d'écran. Les entrées de fenêtres du sommet (lien d'une feuille vers
 * un écran) partent d'abord : Retour revient ainsi à l'écran d'avant, jamais à une fenêtre disparue.
 */
export const pushNavEntry = (): number => {
  const depth = navDepth + 1;
  whenSettled(dropLayers);
  whenSettled(() => {
    try {
      window.history.pushState({ pecNav: depth } satisfies PecState, '');
    } catch (e) {
      ignore("historique indisponible : le bouton retour quitte l'app")(e);
    }
  });
  navDepth = depth;
  return depth;
};

/** Marque l'entrée courante (rechargement d'une page ouverte sur une entrée d'écran). */
export const initNavDepth = () => {
  const d = readState().pecNav;
  navDepth = typeof d === 'number' && d >= 0 ? d : 0;
};
