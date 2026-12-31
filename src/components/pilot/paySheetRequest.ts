// Ouvrir le rituel « J'ai reçu ma paie » depuis ailleurs (lien `?view=pilot&action=pay` d'une
// notification ou du raccourci de l'icône, routine de l'Accueil, paie vue dans un relevé) : la
// demande attend que le Pilotage (chargé à la demande) soit monté, ou lui parvient tout de suite
// s'il est affiché.
export const OPEN_PAY_SHEET_EVENT = 'pecule:open-pay-sheet';

/** Paie lue dans un relevé : montant et date déjà remplis. */
export interface PayPrefill {
  amount: number;
  receivedOn: string;
}

let pending = false;
let prefill: PayPrefill | undefined;

/** Demande l'ouverture du rituel (puis afficher le Pilotage). */
export const requestPaySheet = (from?: PayPrefill) => {
  pending = true;
  prefill = from;
  window.dispatchEvent(new CustomEvent(OPEN_PAY_SHEET_EVENT));
};

/** Une demande attend-elle ? Elle est consommée (une seule ouverture par demande). */
export const takePaySheetRequest = (): boolean => {
  const was = pending;
  pending = false;
  return was;
};

/** Montant et date de la dernière demande, à lire juste après `takePaySheetRequest`. */
export const takePayPrefill = (): PayPrefill | undefined => {
  const was = prefill;
  prefill = undefined;
  return was;
};
